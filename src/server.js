const http = require('node:http');
const { createReadStream } = require('node:fs');
const { mkdir, realpath, stat } = require('node:fs/promises');
const path = require('node:path');
const { loadConfig } = require('./config');
const { createLogger } = require('./logger');
const {
  CustomBackgroundCatalog,
  isCustomBackgroundId,
  MAX_CUSTOM_BACKGROUND_BYTES,
  MAX_CUSTOM_BACKGROUND_COUNT,
} = require('./render/background-catalog');
const {
  DEFAULT_AUDIO_TRACK_ID,
  DEFAULT_AUDIO_VOLUME,
  DEFAULT_PHASE_CHIMES_ENABLED,
  DEFAULT_PHASE_CHIME_VOLUME,
  listAudioTracks,
} = require('./render/audio');
const {
  DEFAULT_BACKGROUND_ID,
  listBackgrounds,
} = require('./render/backgrounds');
const {
  DEFAULT_ANIMATION_LEVEL_ID,
  listAnimationLevels,
} = require('./render/animations');
const {
  DEFAULT_WEB_CYCLE_COUNT,
  MAX_CYCLE_COUNT,
} = require('./render/cycles');
const {
  DEFAULT_BREAK_LABEL,
  DEFAULT_FOCUS_RING_COLORS,
  DEFAULT_FOCUS_RING_DISC_TRANSPARENT,
  DEFAULT_FONT_ID,
  DEFAULT_FONT_WEIGHT_ID,
  listFontWeights,
  DEFAULT_SECONDARY_FONT_ID,
  DEFAULT_TYPOGRAPHY_PRESET_ID,
  DEFAULT_SHOW_PHASE_LABELS,
  DEFAULT_TIMER_POSITION,
  DEFAULT_TIMER_SIZE,
  DEFAULT_VISUAL_STYLE_ID,
  DEFAULT_WORK_LABEL,
  MAX_TIMER_SIZE,
  MIN_TIMER_SIZE,
  listFonts,
  listTypographyPresets,
  listVisualPresets,
  listTimerPositions,
  listVisualStyles,
} = require('./render/visuals');
const { RenderJobs } = require('./render/jobs');
const {
  createPreviewRender,
  PREVIEW_DURATION_SECONDS,
} = require('./render/preview');
const { HttpError, validateRenderRequest } = require('./validation');

const JOB_ID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');
const FONT_ASSET_DIR = path.resolve(__dirname, '..', 'assets', 'fonts');
const FONT_ASSET_FILES = new Map([
  ['/fonts/manrope/Manrope.ttf', 'manrope/Manrope.ttf'],
  ['/fonts/montserrat/Montserrat.ttf', 'montserrat/Montserrat.ttf'],
  ['/fonts/lora/Lora.ttf', 'lora/Lora.ttf'],
  ['/fonts/roboto-mono/RobotoMono.ttf', 'roboto-mono/RobotoMono.ttf'],
]);
const STATIC_CONTENT_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.jpg', 'image/jpeg'],
  ['.png', 'image/png'],
]);

function isWithinDirectory(directory, candidate) {
  const relativePath = path.relative(directory, candidate);
  return relativePath !== ''
    && relativePath !== '..'
    && !relativePath.startsWith(`..${path.sep}`)
    && !path.isAbsolute(relativePath);
}

function sendJson(response, statusCode, value) {
  const body = `${JSON.stringify(value)}\n`;
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(body);
}

async function sendStaticFile(request, response, pathname, logger) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    throw new HttpError(400, 'Invalid path');
  }
  if (decodedPath.includes('\0')) {
    throw new HttpError(400, 'Invalid path');
  }

  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const filePath = path.resolve(PUBLIC_DIR, relativePath);
  if (!isWithinDirectory(PUBLIC_DIR, filePath)) {
    throw new HttpError(404, 'Not found');
  }

  let publicRealPath;
  let fileRealPath;
  try {
    [publicRealPath, fileRealPath] = await Promise.all([
      realpath(PUBLIC_DIR),
      realpath(filePath),
    ]);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      throw new HttpError(404, 'Not found');
    }
    throw error;
  }
  if (!isWithinDirectory(publicRealPath, fileRealPath)) {
    throw new HttpError(404, 'Not found');
  }

  const contentType = STATIC_CONTENT_TYPES.get(path.extname(fileRealPath).toLowerCase());
  if (!contentType) {
    throw new HttpError(404, 'Not found');
  }

  const fileStat = await stat(fileRealPath);
  if (!fileStat.isFile()) {
    throw new HttpError(404, 'Not found');
  }

  response.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': fileStat.size,
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });
  if (request.method === 'HEAD') {
    response.end();
    return;
  }

  const stream = createReadStream(fileRealPath);
  stream.on('error', (error) => {
    logger.log('error', 'static_file_stream_failed', { message: error.message });
    response.destroy();
  });
  stream.pipe(response);
}

async function sendBundledFont(request, response, pathname) {
  const relativePath = FONT_ASSET_FILES.get(pathname);
  if (!relativePath) throw new HttpError(404, 'Font not found');

  let directoryRealPath;
  let fileRealPath;
  try {
    [directoryRealPath, fileRealPath] = await Promise.all([
      realpath(FONT_ASSET_DIR),
      realpath(path.resolve(FONT_ASSET_DIR, relativePath)),
    ]);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      throw new HttpError(404, 'Font not found');
    }
    throw error;
  }
  if (!isWithinDirectory(directoryRealPath, fileRealPath)) {
    throw new HttpError(404, 'Font not found');
  }

  const fileStat = await stat(fileRealPath);
  if (!fileStat.isFile()) throw new HttpError(404, 'Font not found');

  response.writeHead(200, {
    'Content-Type': 'font/ttf',
    'Content-Length': fileStat.size,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  });
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  createReadStream(fileRealPath).on('error', (error) => {
    response.destroy(error);
  }).pipe(response);
}

async function readJsonBody(request, maximumBytes) {
  const contentType = request.headers['content-type'] ?? '';
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    throw new HttpError(415, 'Content-Type must be application/json');
  }

  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > maximumBytes) {
      throw new HttpError(413, 'Request body is too large');
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Request body must contain valid JSON');
  }
}

async function readBinaryBody(request, maximumBytes) {
  const contentLength = request.headers['content-length'];
  if (contentLength !== undefined
    && (!/^\d+$/.test(contentLength) || Number(contentLength) > maximumBytes)) {
    throw new HttpError(413, 'Image exceeds the 10 MB limit');
  }

  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > maximumBytes) {
      throw new HttpError(413, 'Image exceeds the 10 MB limit');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, bytes);
}

async function sendCustomBackground(request, response, id, catalog) {
  if (!catalog?.has(id)) {
    throw new HttpError(404, 'Background not found');
  }

  const filePath = catalog.resolvePath(id);
  let directoryRealPath;
  let fileRealPath;
  try {
    [directoryRealPath, fileRealPath] = await Promise.all([
      realpath(catalog.directory),
      realpath(filePath),
    ]);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      throw new HttpError(404, 'Background not found');
    }
    throw error;
  }
  if (!isWithinDirectory(directoryRealPath, fileRealPath)) {
    throw new HttpError(404, 'Background not found');
  }

  const fileStat = await stat(fileRealPath);
  const contentType = catalog.getContentType(id);
  if (!fileStat.isFile() || !contentType) {
    throw new HttpError(404, 'Background not found');
  }

  response.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': fileStat.size,
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });
  if (request.method === 'HEAD') {
    response.end();
    return;
  }

  const stream = createReadStream(fileRealPath);
  stream.on('error', (error) => {
    response.destroy(error);
  });
  stream.pipe(response);
}

async function sendPreviewFile(request, response, filePath) {
  const fileStat = await stat(filePath);
  if (!fileStat.isFile()) {
    throw new HttpError(404, 'Preview not found');
  }

  const range = request.headers.range;
  let start = 0;
  let end = fileStat.size - 1;
  let statusCode = 200;
  if (range !== undefined) {
    const match = range.match(/^bytes=(\d*)-(\d*)$/);
    if (!match || (!match[1] && !match[2])) {
      response.writeHead(416, {
        'Content-Range': `bytes */${fileStat.size}`,
        'Cache-Control': 'no-store',
      });
      response.end();
      return;
    }

    if (match[1]) {
      start = Number(match[1]);
      end = match[2] ? Number(match[2]) : end;
    } else {
      const suffixLength = Number(match[2]);
      start = Math.max(0, fileStat.size - suffixLength);
    }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)
      || start > end || start >= fileStat.size) {
      response.writeHead(416, {
        'Content-Range': `bytes */${fileStat.size}`,
        'Cache-Control': 'no-store',
      });
      response.end();
      return;
    }
    end = Math.min(end, fileStat.size - 1);
    statusCode = 206;
  }

  const headers = {
    'Content-Type': 'video/mp4',
    'Content-Length': end - start + 1,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  if (statusCode === 206) {
    headers['Content-Range'] = `bytes ${start}-${end}/${fileStat.size}`;
  }
  response.writeHead(statusCode, headers);
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  const stream = createReadStream(filePath, { start, end });
  stream.on('error', (error) => response.destroy(error));
  stream.pipe(response);
}

function createHttpServer({ config, jobs, logger, customBackgrounds = null }) {
  const server = http.createServer(async (request, response) => {
    try {
      const port = server.address()?.port ?? config.server.port;
      const expectedHost = `${config.server.host}:${port}`;
      const expectedOrigin = `http://${expectedHost}`;
      if (request.headers.host !== expectedHost) {
        throw new HttpError(403, 'Host not allowed');
      }

      const requestUrl = new URL(request.url, expectedOrigin);
      const pathname = requestUrl.pathname;

      if ((request.method === 'GET' || request.method === 'HEAD')
        && FONT_ASSET_FILES.has(pathname)) {
        await sendBundledFont(request, response, pathname);
        return;
      }

      if (pathname === '/api/config' && request.method === 'GET') {
        sendJson(response, 200, {
          workSeconds: config.render.workSeconds,
          breakSeconds: config.render.breakSeconds,
          defaultCycleCount: DEFAULT_WEB_CYCLE_COUNT,
          maxCycleCount: MAX_CYCLE_COUNT,
          previewDurationSeconds: PREVIEW_DURATION_SECONDS,
          width: config.render.width,
          height: config.render.height,
          fps: config.render.fps,
          workColor: config.render.workColor,
          breakColor: config.render.breakColor,
          defaultBackgroundId: DEFAULT_BACKGROUND_ID,
          backgrounds: listBackgrounds(customBackgrounds),
          customBackgroundUpload: {
            maxBytes: MAX_CUSTOM_BACKGROUND_BYTES,
            maxCount: MAX_CUSTOM_BACKGROUND_COUNT,
            allowedTypes: ['image/jpeg', 'image/png', 'image/webp'],
            minWidth: 64,
            minHeight: 64,
            maxWidth: 7680,
            maxHeight: 4320,
            maxPixels: 16_777_216,
          },
          defaultAudioTrackId: DEFAULT_AUDIO_TRACK_ID,
          defaultAudioVolume: DEFAULT_AUDIO_VOLUME,
          audioTracks: listAudioTracks(),
          defaultPhaseChimesEnabled: DEFAULT_PHASE_CHIMES_ENABLED,
          defaultPhaseChimeVolume: DEFAULT_PHASE_CHIME_VOLUME,
          defaultAnimationLevelId: DEFAULT_ANIMATION_LEVEL_ID,
          animationLevels: listAnimationLevels(),
          defaultVisualStyleId: DEFAULT_VISUAL_STYLE_ID,
          visualStyles: listVisualStyles(),
          visualPresets: listVisualPresets(),
          defaultTypographyPresetId: DEFAULT_TYPOGRAPHY_PRESET_ID,
          typographyPresets: listTypographyPresets(),
          defaultFontId: DEFAULT_FONT_ID,
          defaultSecondaryFontId: DEFAULT_SECONDARY_FONT_ID,
          defaultFontWeightId: DEFAULT_FONT_WEIGHT_ID,
          fontWeights: listFontWeights(),
          fonts: listFonts(),
          timerPositions: listTimerPositions(),
          defaultTimerSize: DEFAULT_TIMER_SIZE,
          minTimerSize: MIN_TIMER_SIZE,
          maxTimerSize: MAX_TIMER_SIZE,
          defaultTimerPosition: DEFAULT_TIMER_POSITION,
          defaultShowPhaseLabels: DEFAULT_SHOW_PHASE_LABELS,
          defaultFocusRingColors: DEFAULT_FOCUS_RING_COLORS,
          defaultFocusRingDiscTransparent: DEFAULT_FOCUS_RING_DISC_TRANSPARENT,
          defaultWorkLabel: DEFAULT_WORK_LABEL,
          defaultBreakLabel: DEFAULT_BREAK_LABEL,
        });
        return;
      }

      const backgroundPreviewMatch = pathname.match(
        /^\/api\/backgrounds\/([^/]+)\/preview$/,
      );
      if (backgroundPreviewMatch
        && (request.method === 'GET' || request.method === 'HEAD')) {
        const [, id] = backgroundPreviewMatch;
        if (!isCustomBackgroundId(id)) {
          throw new HttpError(404, 'Background not found');
        }
        await sendCustomBackground(request, response, id, customBackgrounds);
        return;
      }

      if (pathname === '/api/backgrounds' && request.method === 'POST') {
        const origin = request.headers.origin;
        if (origin !== undefined && origin !== expectedOrigin) {
          throw new HttpError(403, 'Origin not allowed');
        }
        if (requestUrl.searchParams.size !== 1 || !requestUrl.searchParams.has('label')) {
          throw new HttpError(400, 'Provide a background name');
        }
        if (!customBackgrounds) {
          throw new HttpError(503, 'Custom backgrounds are unavailable');
        }
        const contentType = (request.headers['content-type'] ?? '')
          .split(';', 1)[0].trim().toLowerCase();
        const buffer = await readBinaryBody(request, MAX_CUSTOM_BACKGROUND_BYTES);
        const background = await customBackgrounds.store(
          requestUrl.searchParams.get('label'),
          buffer,
          contentType,
        );
        sendJson(response, 201, background);
        return;
      }

      if (pathname === '/api/previews' && request.method === 'POST') {
        const origin = request.headers.origin;
        if (origin !== undefined && origin !== expectedOrigin) {
          throw new HttpError(403, 'Origin not allowed');
        }
        const body = await readJsonBody(request, config.limits.maxRequestBytes);
        const render = validateRenderRequest(body, config, customBackgrounds);
        const preview = jobs.startPreview(createPreviewRender(render));
        sendJson(response, 202, preview);
        return;
      }

      const previewFileMatch = pathname.match(/^\/api\/previews\/([^/]+)\/file$/);
      if (previewFileMatch && (request.method === 'GET' || request.method === 'HEAD')) {
        const [, id] = previewFileMatch;
        if (!JOB_ID_PATTERN.test(id)) {
          throw new HttpError(404, 'Preview not found');
        }
        const previewPath = jobs.getPreviewOutputPath(id);
        if (!previewPath) {
          throw new HttpError(404, 'Completed preview not found');
        }
        await sendPreviewFile(request, response, previewPath);
        return;
      }

      const previewMatch = pathname.match(/^\/api\/previews\/([^/]+)$/);
      if (previewMatch && request.method === 'GET') {
        const [, id] = previewMatch;
        if (!JOB_ID_PATTERN.test(id)) {
          throw new HttpError(404, 'Preview not found');
        }
        const preview = jobs.getPreview(id);
        if (!preview) {
          throw new HttpError(404, 'Preview not found');
        }
        sendJson(response, 200, preview);
        return;
      }

      if (pathname === '/api/renders' && request.method === 'POST') {
        const origin = request.headers.origin;
        if (origin !== undefined && origin !== expectedOrigin) {
          throw new HttpError(403, 'Origin not allowed');
        }

        const body = await readJsonBody(request, config.limits.maxRequestBytes);
        const render = validateRenderRequest(body, config, customBackgrounds);
        const job = jobs.start(render);
        sendJson(response, 202, job);
        return;
      }

      const fileMatch = pathname.match(/^\/api\/renders\/([^/]+)\/file$/);
      if (fileMatch && request.method === 'GET') {
        const [, id] = fileMatch;
        if (!JOB_ID_PATTERN.test(id)) {
          throw new HttpError(404, 'Render not found');
        }

        const outputPath = jobs.getOutputPath(id);
        const downloadName = jobs.getDownloadName(id);
        if (!outputPath || !downloadName) {
          throw new HttpError(404, 'Completed render not found');
        }

        const outputStat = await stat(outputPath);
        response.writeHead(200, {
          'Content-Type': 'video/mp4',
          'Content-Length': outputStat.size,
          'Content-Disposition': `attachment; filename="${downloadName}"`,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        const stream = createReadStream(outputPath);
        stream.on('error', (error) => {
          logger.log('error', 'download_stream_failed', { jobId: id, message: error.message });
          response.destroy();
        });
        stream.pipe(response);
        return;
      }

      const thumbnailMatch = pathname.match(/^\/api\/renders\/([^/]+)\/thumbnail$/);
      if (thumbnailMatch && request.method === 'GET') {
        const [, id] = thumbnailMatch;
        if (!JOB_ID_PATTERN.test(id)) {
          throw new HttpError(404, 'Thumbnail not found');
        }

        const thumbnailPath = jobs.getThumbnailPath(id);
        const thumbnailName = jobs.getThumbnailName(id);
        if (!thumbnailPath || !thumbnailName) {
          throw new HttpError(404, 'Completed thumbnail not found');
        }

        const thumbnailStat = await stat(thumbnailPath);
        response.writeHead(200, {
          'Content-Type': 'image/jpeg',
          'Content-Length': thumbnailStat.size,
          'Content-Disposition': `attachment; filename="${thumbnailName}"`,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        const stream = createReadStream(thumbnailPath);
        stream.on('error', (error) => {
          logger.log('error', 'thumbnail_download_stream_failed', {
            jobId: id,
            message: error.message,
          });
          response.destroy();
        });
        stream.pipe(response);
        return;
      }

      const jobMatch = pathname.match(/^\/api\/renders\/([^/]+)$/);
      if (jobMatch && request.method === 'GET') {
        const [, id] = jobMatch;
        if (!JOB_ID_PATTERN.test(id)) {
          throw new HttpError(404, 'Render not found');
        }
        const job = jobs.get(id);
        if (!job) {
          throw new HttpError(404, 'Render not found');
        }
        sendJson(response, 200, job);
        return;
      }

      const knownPath = pathname === '/api/config'
        || pathname === '/api/backgrounds'
        || pathname.startsWith('/api/backgrounds/')
        || pathname === '/api/previews'
        || pathname.startsWith('/api/previews/')
        || pathname === '/api/renders'
        || pathname.startsWith('/api/renders/');
      if (knownPath) {
        throw new HttpError(405, 'Method not allowed');
      }
      if (request.method === 'GET' || request.method === 'HEAD') {
        await sendStaticFile(request, response, pathname, logger);
        return;
      }
      throw new HttpError(404, 'Not found');
    } catch (error) {
      if (response.headersSent) {
        response.destroy(error);
        return;
      }

      const statusCode = error instanceof HttpError ? error.statusCode : error.statusCode || 500;
      const message = statusCode >= 500 ? 'Internal server error' : error.message;
      if (statusCode >= 500) {
        logger.log('error', 'http_request_failed', { message: error.message });
      }
      sendJson(response, statusCode, { error: message });
    }
  });

  return server;
}

async function startServer() {
  const config = await loadConfig();
  await Promise.all([
    mkdir(config.outputDir, { recursive: true }),
    mkdir(config.logsDir, { recursive: true }),
  ]);
  const customBackgrounds = await new CustomBackgroundCatalog(
    path.join(config.projectRoot, 'data', 'backgrounds'),
    config.ffprobePath ?? 'ffprobe',
  ).load();
  const logger = await createLogger(config.logsDir);
  const jobs = new RenderJobs(config, logger, customBackgrounds);
  const server = createHttpServer({ config, jobs, logger, customBackgrounds });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.server.port, config.server.host, resolve);
  });
  console.log(`Pomodoro Video Generator listening on http://${config.server.host}:${config.server.port}`);

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    jobs.stopActive();
    server.close(() => {
      process.exitCode = 0;
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  return { server, jobs };
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error(`Unable to start server: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  createHttpServer,
  readBinaryBody,
  readJsonBody,
  sendJson,
  startServer,
};
