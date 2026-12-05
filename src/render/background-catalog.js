const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const {
  chmod,
  lstat,
  mkdir,
  readFile,
  realpath,
  rename,
  stat,
  unlink,
  writeFile,
} = require('node:fs/promises');
const path = require('node:path');

const MAX_CUSTOM_BACKGROUND_COUNT = 20;
const MAX_CUSTOM_BACKGROUND_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_WIDTH = 7680;
const MAX_IMAGE_HEIGHT = 4320;
const MAX_IMAGE_PIXELS = 16_777_216;
const MAX_MANIFEST_BYTES = 64 * 1024;
const PROBE_TIMEOUT_MS = 15_000;
const BACKGROUND_ID_PATTERN = /^user-[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const LABEL_PATTERN = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} _()-]{0,39}$/u;
const IMAGE_TYPES = new Map([
  ['image/jpeg', {
    extension: 'jpg',
    codec: 'mjpeg',
    matches: (buffer) => buffer.length >= 3
      && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
  }],
  ['image/png', {
    extension: 'png',
    codec: 'png',
    matches: (buffer) => buffer.length >= 8
      && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  }],
  ['image/webp', {
    extension: 'webp',
    codec: 'webp',
    matches: (buffer) => buffer.length >= 12
      && buffer.toString('ascii', 0, 4) === 'RIFF'
      && buffer.toString('ascii', 8, 12) === 'WEBP',
  }],
]);

function requestError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function isCustomBackgroundId(id) {
  return typeof id === 'string' && BACKGROUND_ID_PATTERN.test(id);
}

function normalizeLabel(value) {
  if (typeof value !== 'string') {
    throw requestError(400, 'A background name is required');
  }
  const label = value.normalize('NFC').trim();
  if (!LABEL_PATTERN.test(label)) {
    throw requestError(
      400,
      'Background names must be 1 to 40 letters, numbers, spaces, parentheses, or hyphens',
    );
  }
  return label;
}

function validateImageBuffer(buffer, contentType) {
  const imageType = IMAGE_TYPES.get(contentType);
  if (!imageType) {
    throw requestError(415, 'Use a JPEG, PNG, or WebP image');
  }
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw requestError(400, 'The uploaded image is empty');
  }
  if (buffer.length > MAX_CUSTOM_BACKGROUND_BYTES) {
    throw requestError(413, 'The image exceeds the 10 MB limit');
  }
  if (!imageType.matches(buffer)) {
    throw requestError(415, 'The image content does not match its file type');
  }
  return imageType;
}

function probeImage(buffer, imageType, ffprobePath) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffprobePath, [
      '-v', 'error',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=codec_name,width,height',
      '-of', 'json',
      '-i', 'pipe:0',
    ], {
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let settled = false;
    const timeout = setTimeout(() => {
      child.kill('SIGKILL');
      finish(requestError(408, 'Image validation timed out'));
    }, PROBE_TIMEOUT_MS);
    timeout.unref();

    function finish(error, result) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (error) reject(error);
      else resolve(result);
    }

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      if (stdout.length > 64 * 1024) {
        child.kill('SIGKILL');
        finish(new Error('ffprobe returned excessive image metadata'));
      }
    });
    child.once('error', (error) => finish(error));
    child.stdin.once('error', (error) => {
      if (error.code !== 'EPIPE') finish(error);
    });
    child.once('close', (code) => {
      if (settled) return;
      if (code !== 0) {
        finish(requestError(415, 'FFprobe could not read this image'));
        return;
      }

      try {
        const metadata = JSON.parse(stdout);
        const stream = metadata.streams?.[0];
        if (stream?.codec_name !== imageType.codec) {
          throw requestError(415, 'The uploaded file is not a supported image');
        }
        const { width, height } = stream;
        if (!Number.isInteger(width) || !Number.isInteger(height)
          || width < 64 || height < 64
          || width > MAX_IMAGE_WIDTH || height > MAX_IMAGE_HEIGHT
          || width * height > MAX_IMAGE_PIXELS) {
          throw requestError(
            400,
            `Image dimensions must be at least 64×64 and no larger than ${MAX_IMAGE_WIDTH}×${MAX_IMAGE_HEIGHT} or 16 megapixels`,
          );
        }
        finish(null, { width, height });
      } catch (error) {
        finish(error);
      }
    });
    child.stdin.end(buffer);
  });
}

function isWithinDirectory(directory, candidate) {
  const relativePath = path.relative(directory, candidate);
  return relativePath !== ''
    && relativePath !== '..'
    && !relativePath.startsWith(`..${path.sep}`)
    && !path.isAbsolute(relativePath);
}

class CustomBackgroundCatalog {
  constructor(directory, ffprobePath = 'ffprobe') {
    this.directory = path.resolve(directory);
    this.manifestPath = path.join(this.directory, 'catalog.json');
    this.ffprobePath = ffprobePath;
    this.backgrounds = new Map();
    this.writeQueue = Promise.resolve();
    this.loaded = false;
  }

  async load() {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const directoryStat = await lstat(this.directory);
    if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink()) {
      throw new Error('Custom background directory must not be a symbolic link');
    }
    await chmod(this.directory, 0o700);
    const directoryRealPath = await realpath(this.directory);
    let entries = [];
    try {
      const manifestStat = await lstat(this.manifestPath);
      if (!manifestStat.isFile() || manifestStat.isSymbolicLink()) {
        throw new Error('Custom background catalog must be a regular file');
      }
      if (manifestStat.size > MAX_MANIFEST_BYTES) {
        throw new Error('Custom background catalog is too large');
      }
      const manifest = JSON.parse(await readFile(this.manifestPath, 'utf8'));
      if (manifest?.version !== 1 || !Array.isArray(manifest.backgrounds)
        || manifest.backgrounds.length > MAX_CUSTOM_BACKGROUND_COUNT) {
        throw new Error('Custom background catalog is invalid');
      }
      entries = manifest.backgrounds;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }

    const loaded = new Map();
    for (const entry of entries) {
      const imageType = [...IMAGE_TYPES.entries()]
        .find(([, candidate]) => candidate.extension === entry.extension)?.[1];
      if (!BACKGROUND_ID_PATTERN.test(entry.id)
        || !imageType
        || typeof entry.label !== 'string'
        || normalizeLabel(entry.label) !== entry.label
        || loaded.has(entry.id)) {
        throw new Error('Custom background catalog contains an invalid entry');
      }

      const filePath = path.join(this.directory, `${entry.id}.${entry.extension}`);
      const fileLinkStat = await lstat(filePath);
      if (!fileLinkStat.isFile() || fileLinkStat.isSymbolicLink()) {
        throw new Error(`Custom background file is invalid: ${entry.id}`);
      }
      const fileRealPath = await realpath(filePath);
      const fileStat = await stat(fileRealPath);
      if (!isWithinDirectory(directoryRealPath, fileRealPath)
        || !fileStat.isFile()
        || fileStat.size === 0
        || fileStat.size > MAX_CUSTOM_BACKGROUND_BYTES) {
        throw new Error(`Custom background file is invalid: ${entry.id}`);
      }
      const buffer = await readFile(fileRealPath);
      const contentType = [...IMAGE_TYPES.entries()]
        .find(([, candidate]) => candidate.extension === entry.extension)?.[0];
      const validatedType = validateImageBuffer(buffer, contentType);
      await probeImage(buffer, validatedType, this.ffprobePath);

      loaded.set(entry.id, {
        id: entry.id,
        label: entry.label,
        extension: entry.extension,
      });
    }

    this.backgrounds = loaded;
    this.loaded = true;
    return this;
  }

  has(id) {
    return this.backgrounds.has(id);
  }

  list() {
    return [...this.backgrounds.values()].map(({ id, label }) => ({
      id,
      label,
      description: 'Fondo añadido por ti.',
      previewUrl: `/api/backgrounds/${id}/preview`,
    }));
  }

  resolvePath(id) {
    const background = this.backgrounds.get(id);
    return background
      ? path.join(this.directory, `${background.id}.${background.extension}`)
      : null;
  }

  getContentType(id) {
    const background = this.backgrounds.get(id);
    if (!background) return null;
    return [...IMAGE_TYPES.entries()]
      .find(([, imageType]) => imageType.extension === background.extension)?.[0] ?? null;
  }

  store(labelValue, buffer, contentType) {
    const operation = this.writeQueue.then(
      () => this.storeImage(labelValue, buffer, contentType),
    );
    this.writeQueue = operation.then(() => undefined, () => undefined);
    return operation;
  }

  async storeImage(labelValue, buffer, contentType) {
    if (!this.loaded) {
      throw new Error('Custom background catalog has not been loaded');
    }
    const label = normalizeLabel(labelValue);
    if (this.backgrounds.size >= MAX_CUSTOM_BACKGROUND_COUNT) {
      throw requestError(409, `You can save up to ${MAX_CUSTOM_BACKGROUND_COUNT} custom backgrounds`);
    }
    const imageType = validateImageBuffer(buffer, contentType);
    const dimensions = await probeImage(buffer, imageType, this.ffprobePath);

    const id = `user-${randomUUID()}`;
    const filePath = path.join(this.directory, `${id}.${imageType.extension}`);
    const temporaryPath = `${filePath}.partial`;
    const entry = { id, label, extension: imageType.extension };
    const nextBackgrounds = [...this.backgrounds.values(), entry];
    const temporaryManifestPath = path.join(
      this.directory,
      `.catalog-${randomUUID()}.partial`,
    );

    try {
      await writeFile(temporaryPath, buffer, { flag: 'wx', mode: 0o600 });
      await rename(temporaryPath, filePath);
      await writeFile(temporaryManifestPath, JSON.stringify({
        version: 1,
        backgrounds: nextBackgrounds,
      }), { flag: 'wx', mode: 0o600 });
      await rename(temporaryManifestPath, this.manifestPath);
    } catch (error) {
      await Promise.all([
        unlink(temporaryPath).catch((cleanupError) => {
          if (cleanupError.code !== 'ENOENT') throw cleanupError;
        }),
        unlink(filePath).catch((cleanupError) => {
          if (cleanupError.code !== 'ENOENT') throw cleanupError;
        }),
        unlink(temporaryManifestPath).catch((cleanupError) => {
          if (cleanupError.code !== 'ENOENT') throw cleanupError;
        }),
      ]);
      throw error;
    }

    this.backgrounds.set(id, entry);
    return {
      ...this.list().find((background) => background.id === id),
      width: dimensions.width,
      height: dimensions.height,
    };
  }
}

module.exports = {
  CustomBackgroundCatalog,
  isCustomBackgroundId,
  MAX_CUSTOM_BACKGROUND_BYTES,
  MAX_CUSTOM_BACKGROUND_COUNT,
};
