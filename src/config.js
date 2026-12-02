const { readFile } = require('node:fs/promises');
const path = require('node:path');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(PROJECT_ROOT, 'config', 'default.json');

function assertInteger(value, name, minimum, maximum) {
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`Invalid configuration value: ${name}`);
  }
}

function resolveProjectDirectory(relativePath, name) {
  if (typeof relativePath !== 'string' || path.isAbsolute(relativePath)) {
    throw new Error(`Invalid configuration path: ${name}`);
  }

  const resolvedPath = path.resolve(PROJECT_ROOT, relativePath);
  const relative = path.relative(PROJECT_ROOT, resolvedPath);
  if (!relative || relative.startsWith(`..${path.sep}`) || relative === '..') {
    throw new Error(`Invalid configuration path: ${name}`);
  }

  return resolvedPath;
}

function validateConfig(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new Error('Configuration must be a JSON object');
  }

  assertInteger(config.server?.port, 'server.port', 1, 65535);
  if (config.server?.host !== '127.0.0.1') {
    throw new Error('server.host must be 127.0.0.1');
  }
  if (typeof config.ffmpegPath !== 'string' || config.ffmpegPath.length === 0) {
    throw new Error('Invalid configuration value: ffmpegPath');
  }

  const render = config.render;
  assertInteger(render?.width, 'render.width', 320, 3840);
  assertInteger(render?.height, 'render.height', 180, 2160);
  if (render.width % 2 !== 0 || render.height % 2 !== 0) {
    throw new Error('render.width and render.height must be even for yuv420p');
  }
  assertInteger(render?.fps, 'render.fps', 1, 60);
  assertInteger(render?.workSeconds, 'render.workSeconds', 1, 86400);
  assertInteger(render?.breakSeconds, 'render.breakSeconds', 1, 86400);
  assertInteger(render?.crf, 'render.crf', 0, 51);
  if (!['ultrafast', 'superfast', 'veryfast'].includes(render?.preset)) {
    throw new Error('Invalid configuration value: render.preset');
  }
  for (const key of ['workColor', 'breakColor']) {
    if (typeof render?.[key] !== 'string' || !/^#[\da-fA-F]{6}$/.test(render[key])) {
      throw new Error(`Invalid configuration value: render.${key}`);
    }
  }

  assertInteger(config.limits?.maxRequestBytes, 'limits.maxRequestBytes', 1, 65536);
  assertInteger(config.limits?.maxWorkSeconds, 'limits.maxWorkSeconds', 1, 86400);
  assertInteger(config.limits?.maxBreakSeconds, 'limits.maxBreakSeconds', 1, 86400);
  if (render.workSeconds > config.limits.maxWorkSeconds
    || render.breakSeconds > config.limits.maxBreakSeconds) {
    throw new Error('Default render duration exceeds configured limits');
  }

  return {
    ...config,
    projectRoot: PROJECT_ROOT,
    outputDir: resolveProjectDirectory(config.paths?.output, 'paths.output'),
    logsDir: resolveProjectDirectory(config.paths?.logs, 'paths.logs'),
  };
}

async function loadConfig(configPath = CONFIG_PATH) {
  let contents;
  try {
    contents = await readFile(configPath, 'utf8');
  } catch (error) {
    throw new Error(`Unable to read configuration file: ${error.message}`, { cause: error });
  }

  let parsed;
  try {
    parsed = JSON.parse(contents);
  } catch (error) {
    throw new Error(`Invalid JSON in configuration file: ${error.message}`, { cause: error });
  }

  return validateConfig(parsed);
}

module.exports = { CONFIG_PATH, PROJECT_ROOT, loadConfig, validateConfig };
