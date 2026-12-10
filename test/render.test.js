const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const http = require('node:http');
const {
  access,
  mkdtemp,
  mkdir,
  readFile,
  rm,
  stat,
} = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { loadConfig, validateConfig } = require('../src/config');
const {
  buildCycleAssemblyArgs,
  buildCycleSegmentArgs,
  buildFfmpegArgs,
  buildFilterGraph,
  buildTimerText,
} = require('../src/render/ffmpeg');
const {
  DEFAULT_ANIMATION_LEVEL_ID,
  listAnimationLevels,
} = require('../src/render/animations');
const {
  DEFAULT_API_CYCLE_COUNT,
  DEFAULT_WEB_CYCLE_COUNT,
  MAX_CYCLE_COUNT,
} = require('../src/render/cycles');
const {
  DEFAULT_BACKGROUND_ID,
  listBackgrounds,
  resolveBackgroundPath,
} = require('../src/render/backgrounds');
const {
  DEFAULT_AUDIO_TRACK_ID,
  DEFAULT_AUDIO_VOLUME,
  DEFAULT_PHASE_CHIMES_ENABLED,
  DEFAULT_PHASE_CHIME_VOLUME,
  listAudioTracks,
} = require('../src/render/audio');
const {
  DEFAULT_BREAK_LABEL,
  DEFAULT_VISUAL_PRESET_ID,
  DEFAULT_TYPOGRAPHY_PRESET_ID,
  getFont,
  listVisualPresets,
  listTypographyPresets,
  DEFAULT_FOCUS_RING_COLORS,
  DEFAULT_FOCUS_RING_DISC_TRANSPARENT,
  DEFAULT_FONT_ID,
  DEFAULT_SHOW_PHASE_LABELS,
  DEFAULT_TIMER_POSITION,
  DEFAULT_TIMER_SIZE,
  DEFAULT_VISUAL_STYLE_ID,
  DEFAULT_WORK_LABEL,
  MAX_TIMER_SIZE,
  MIN_TIMER_SIZE,
  listFonts,
  listTimerPositions,
  listVisualStyles,
} = require('../src/render/visuals');
const { RenderJobs } = require('../src/render/jobs');
const {
  createPreviewRender,
  PREVIEW_DURATION_SECONDS,
} = require('../src/render/preview');
const {
  CustomBackgroundCatalog,
  MAX_CUSTOM_BACKGROUND_BYTES,
} = require('../src/render/background-catalog');
const { createHttpServer } = require('../src/server');
const { validateRenderRequest, HttpError } = require('../src/validation');

const silentLogger = { log() {} };

function createTestConfig(root, changes = {}) {
  const config = structuredClone(require('../config/default.json'));
  Object.assign(config.render, {
    width: 320,
    height: 180,
    fps: 10,
    workSeconds: 4,
    breakSeconds: 2,
    preset: 'ultrafast',
    crf: 18,
  });
  Object.assign(config, {
    projectRoot: root,
    outputDir: path.join(root, 'output'),
    logsDir: path.join(root, 'logs'),
  });
  Object.assign(config, changes);
  return config;
}

async function prepareConfig(config) {
  await Promise.all([
    mkdir(config.outputDir, { recursive: true }),
    mkdir(config.logsDir, { recursive: true }),
  ]);
}

async function waitForJob(jobs, id, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const job = jobs.get(id);
    if (job.status === 'completed' || job.status === 'failed') {
      return job;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Render ${id} did not finish in ${timeoutMs}ms`);
}

function runFfmpeg(args) {
  const result = spawnSync('ffmpeg', ['-hide_banner', '-v', 'error', ...args], {
    encoding: null,
    maxBuffer: 8 * 1024 * 1024,
  });
  assert.equal(result.status, 0, result.stderr?.toString() ?? 'FFmpeg failed');
  return result.stdout;
}

function extractFrame(videoPath, frameNumber) {
  return runFfmpeg([
    '-i', videoPath,
    '-vf', `select=eq(n\\,${frameNumber})`,
    '-frames:v', '1',
    '-f', 'rawvideo',
    '-pix_fmt', 'rgb24',
    'pipe:1',
  ]);
}

function renderExpectedFrame({ phase, timer, color, width, height, fps }) {
  const label = phase === 'work' ? 'WORK' : 'BREAK';
  const labelSize = Math.round(height * 0.055);
  const timerSize = Math.round(height * 0.12);
  const escapedTimer = timer.replaceAll(':', '\\:');
  const graph = [
    `drawtext=font='DejaVu Sans':text='${label}':fontcolor=white:fontsize=${labelSize}:x=(w-text_w)/2:y=h*0.32`,
    `drawtext=font='DejaVu Sans':text='${escapedTimer}':fontcolor=white:fontsize=${timerSize}:x=(w-text_w)/2:y=h*0.48`,
    `scale=${width}:${height},format=rgb24`,
  ].join(',');

  return runFfmpeg([
    '-f', 'lavfi',
    '-i', `color=c=0x${color.slice(1)}:s=${width}x${height}:r=${fps}:d=1`,
    '-vf', graph,
    '-frames:v', '1',
    '-f', 'rawvideo',
    '-pix_fmt', 'rgb24',
    'pipe:1',
  ]);
}

function meanAbsoluteDifference(left, right) {
  assert.equal(left.length, right.length);
  let total = 0;
  for (let index = 0; index < left.length; index += 1) {
    total += Math.abs(left[index] - right[index]);
  }
  return total / left.length;
}

test('validates duration and color overrides without accepting arbitrary FFmpeg options', async () => {
  const config = await loadConfig();
  const invalidDimensions = structuredClone(require('../config/default.json'));
  invalidDimensions.render.width = 1921;
  assert.throws(() => validateConfig(invalidDimensions), /must be even for yuv420p/);

  assert.deepEqual(
    validateRenderRequest({ workSeconds: 10, breakColor: '#aabbcc' }, config),
    {
      ...config.render,
      workSeconds: 10,
      breakColor: '#AABBCC',
      cycleCount: DEFAULT_API_CYCLE_COUNT,
      visualPresetId: DEFAULT_VISUAL_PRESET_ID,
      typographyPresetId: DEFAULT_TYPOGRAPHY_PRESET_ID,
      backgroundId: DEFAULT_BACKGROUND_ID,
      audioTrackId: DEFAULT_AUDIO_TRACK_ID,
      audioVolume: DEFAULT_AUDIO_VOLUME,
      phaseChimesEnabled: DEFAULT_PHASE_CHIMES_ENABLED,
      phaseChimeVolume: DEFAULT_PHASE_CHIME_VOLUME,
      animationLevelId: DEFAULT_ANIMATION_LEVEL_ID,
      visualStyleId: DEFAULT_VISUAL_STYLE_ID,
      timerSize: DEFAULT_TIMER_SIZE,
      timerPosition: DEFAULT_TIMER_POSITION,
      fontId: DEFAULT_FONT_ID,
      primaryFontId: DEFAULT_FONT_ID,
      secondaryFontId: DEFAULT_FONT_ID,
      fontWeightId: 'regular',
      primaryFontWeightId: 'regular',
      secondaryFontWeightId: 'regular',
      showPhaseLabels: DEFAULT_SHOW_PHASE_LABELS,
      focusRingColors: DEFAULT_FOCUS_RING_COLORS,
      focusRingDiscTransparent: DEFAULT_FOCUS_RING_DISC_TRANSPARENT,
      workLabel: DEFAULT_WORK_LABEL,
      breakLabel: DEFAULT_BREAK_LABEL,
    },
  );
  assert.equal(validateRenderRequest({ backgroundId: 'forest' }, config).backgroundId, 'forest');
  for (const cycleCount of [1, 4, MAX_CYCLE_COUNT]) {
    assert.equal(validateRenderRequest({ cycleCount }, config).cycleCount, cycleCount);
  }
  for (const { id } of listAnimationLevels()) {
    assert.equal(validateRenderRequest({ animationLevelId: id }, config).animationLevelId, id);
  }
  assert.throws(
    () => validateRenderRequest({ animationLevelId: 'pan-fast' }, config),
    (error) => error instanceof HttpError && error.statusCode === 400,
  );
  const audioRender = validateRenderRequest({
    audioTrackId: 'soft-ambience',
    audioVolume: 0.4,
    animationLevelId: 'subtle',
  }, config);
  assert.equal(audioRender.audioTrackId, 'soft-ambience');
  assert.equal(audioRender.audioVolume, 0.4);
  assert.equal(validateRenderRequest({ audioVolume: 0 }, config).audioVolume, 0);
  assert.equal(validateRenderRequest({ audioVolume: 1 }, config).audioVolume, 1);
  assert.equal(
    validateRenderRequest({ phaseChimesEnabled: true, phaseChimeVolume: 0.5 }, config)
      .phaseChimesEnabled,
    true,
  );
  assert.equal(
    validateRenderRequest({ phaseChimeVolume: 0 }, config).phaseChimeVolume,
    0,
  );
  assert.equal(
    validateRenderRequest({ phaseChimeVolume: 1 }, config).phaseChimeVolume,
    1,
  );
  const customizedVisuals = validateRenderRequest({
    visualStyleId: 'editorial',
    timerSize: 145,
    timerPosition: 'bottom',
    fontId: 'mono',
    showPhaseLabels: false,
    workLabel: 'ENFOQUE',
    breakLabel: 'PAUSA',
  }, config);
  assert.equal(customizedVisuals.visualStyleId, 'editorial');
  assert.equal(customizedVisuals.timerSize, 145);
  assert.equal(customizedVisuals.timerPosition, 'bottom');
  assert.equal(customizedVisuals.fontId, 'mono');
  assert.equal(customizedVisuals.showPhaseLabels, false);
  assert.equal(customizedVisuals.workLabel, 'ENFOQUE');
  assert.equal(customizedVisuals.breakLabel, 'PAUSA');
  assert.deepEqual(
    validateRenderRequest({
      visualStyleId: 'focus-ring',
      focusRingColors: { timer: '#123456', progress: '#c86432', disc: '#785634' },
      focusRingDiscTransparent: true,
    }, config).focusRingColors,
    {
      ...DEFAULT_FOCUS_RING_COLORS,
      timer: '#123456',
      progress: '#C86432',
      disc: '#785634',
    },
  );
  assert.equal(
    validateRenderRequest({
      visualStyleId: 'focus-ring',
      focusRingDiscTransparent: true,
    }, config).focusRingDiscTransparent,
    true,
  );
  assert.equal(validateRenderRequest({ timerSize: MIN_TIMER_SIZE }, config).timerSize, MIN_TIMER_SIZE);
  assert.equal(validateRenderRequest({ timerSize: MAX_TIMER_SIZE }, config).timerSize, MAX_TIMER_SIZE);
  assert.throws(
    () => validateRenderRequest({ filter: 'movie=/etc/passwd' }, config),
    (error) => error instanceof HttpError && error.statusCode === 400,
  );
  assert.throws(
    () => validateRenderRequest({ backgroundId: '../../src/server.js' }, config),
    (error) => error instanceof HttpError && error.statusCode === 400,
  );
  assert.throws(
    () => validateRenderRequest({ backgroundPath: '/tmp/unsafe.jpg' }, config),
    (error) => error instanceof HttpError && error.statusCode === 400,
  );
  assert.throws(
    () => validateRenderRequest({ audioTrackId: '../assets/audio/soft-ambience.wav' }, config),
    (error) => error instanceof HttpError && error.statusCode === 400,
  );
  for (const audioVolume of [-0.01, 1.01, '0.5', null, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(
      () => validateRenderRequest({ audioVolume }, config),
      (error) => error instanceof HttpError && error.statusCode === 400,
    );
  }
  for (const phaseChimeOptions of [
    { phaseChimesEnabled: 'true' },
    { phaseChimeVolume: -0.01 },
    { phaseChimeVolume: 1.01 },
    { phaseChimeVolume: '0.5' },
    { phaseChimeVolume: Number.NaN },
  ]) {
    assert.throws(
      () => validateRenderRequest(phaseChimeOptions, config),
      (error) => error instanceof HttpError && error.statusCode === 400,
    );
  }
  for (const visualOptions of [
    { visualStyleId: 'unknown' },
    { timerSize: 69 },
    { timerSize: 151 },
    { timerSize: '100' },
    { timerPosition: 'left' },
    { fontId: 'Arial' },
    { visualStyleId: 'focus-ring', focusRingColors: null },
    { visualStyleId: 'focus-ring', focusRingColors: { timer: 'red' } },
    { visualStyleId: 'focus-ring', focusRingColors: { unknown: '#123456' } },
    { visualStyleId: 'editorial', focusRingColors: { timer: '#123456' } },
    { visualStyleId: 'focus-ring', focusRingDiscTransparent: 'true' },
    { visualStyleId: 'editorial', focusRingDiscTransparent: true },
    { showPhaseLabels: 'false' },
    { workLabel: "WORK':drawbox=x=0" },
    { breakLabel: '%{metadata\\:title}' },
    { workLabel: 'THIS LABEL IS TOO LONG' },
    { breakLabel: '   ' },
  ]) {
    assert.throws(
      () => validateRenderRequest(visualOptions, config),
      (error) => error instanceof HttpError && error.statusCode === 400,
      JSON.stringify(visualOptions),
    );
  }
  for (const cycleCount of [0, MAX_CYCLE_COUNT + 1, 1.5, '4', null]) {
    assert.throws(
      () => validateRenderRequest({ cycleCount }, config),
      (error) => error instanceof HttpError && error.statusCode === 400,
    );
  }
  assert.throws(
    () => validateRenderRequest({ workSeconds: 0 }, config),
    (error) => error instanceof HttpError && error.statusCode === 400,
  );
});

test('visual presets provide closed combinations and allow explicit overrides', async () => {
  const config = await loadConfig();
  assert.deepEqual(listVisualPresets().map(({ id }) => id), [
    'custom', 'zen-minimal', 'cozy-studio', 'dark-premium', 'japanese-zen', 'deep-focus',
  ]);
  const cozy = validateRenderRequest({ visualPresetId: 'cozy-studio' }, config);
  assert.equal(cozy.backgroundId, 'sunset');
  assert.equal(cozy.visualStyleId, 'soft-card');
  assert.equal(cozy.fontId, 'lora');
  assert.equal(cozy.timerPosition, 'bottom');
  const overridden = validateRenderRequest({
    visualPresetId: 'cozy-studio', backgroundId: 'forest', fontId: 'manrope', timerSize: 125,
  }, config);
  assert.equal(overridden.backgroundId, 'forest');
  assert.equal(overridden.fontId, 'manrope');
  assert.equal(overridden.primaryFontId, 'manrope');
  assert.equal(overridden.secondaryFontId, 'manrope');
  assert.equal(overridden.timerSize, 125);
  const deepFocus = validateRenderRequest({ visualPresetId: 'deep-focus' }, config);
  assert.equal(deepFocus.visualStyleId, 'focus-ring');
  assert.equal(deepFocus.fontId, 'roboto-mono');
  assert.equal(deepFocus.focusRingColors.disc, '#1C3049');
  const changedLayout = validateRenderRequest({
    visualPresetId: 'deep-focus',
    visualStyleId: 'classic',
  }, config);
  assert.equal(changedLayout.visualStyleId, 'classic');
  assert.throws(() => validateRenderRequest({ visualPresetId: 'unknown-preset' }, config),
    (error) => error instanceof HttpError && error.statusCode === 400);
});

test('typography presets keep primary and secondary fonts independent', async () => {
  const config = await loadConfig();
  assert.deepEqual(listTypographyPresets().map(({ id }) => id), ['custom', 'modern', 'elegant', 'cozy', 'technical']);
  const expectedWeights = {
    modern: ['bold', 'regular'], elegant: ['regular', 'medium'],
    cozy: ['medium', 'regular'], technical: ['bold', 'medium'],
  };
  for (const [id, [primary, secondary]] of Object.entries(expectedWeights)) {
    const options = listTypographyPresets().find((preset) => preset.id === id).options;
    assert.equal(options.primaryFontWeightId, primary);
    assert.equal(options.secondaryFontWeightId, secondary);
  }
  const expected = { modern: ['manrope', 'roboto-mono'], elegant: ['lora', 'montserrat'], cozy: ['lora', 'manrope'], technical: ['roboto-mono', 'manrope'] };
  for (const [id, [primaryFontId, secondaryFontId]] of Object.entries(expected)) {
    const result = validateRenderRequest({ typographyPresetId: id }, config);
    assert.equal(result.primaryFontId, primaryFontId);
    assert.equal(result.secondaryFontId, secondaryFontId);
  }
  const layered = validateRenderRequest({ visualPresetId: 'cozy-studio', typographyPresetId: 'modern', secondaryFontId: 'lora' }, config);
  assert.equal(layered.primaryFontId, 'manrope');
  assert.equal(layered.secondaryFontId, 'lora');
  const visualWeight = validateRenderRequest({ visualPresetId: 'cozy-studio' }, config);
  assert.equal(visualWeight.primaryFontWeightId, 'medium');
  assert.equal(visualWeight.secondaryFontWeightId, 'regular');
  const typographyOverridesVisualWeight = validateRenderRequest({ visualPresetId: 'cozy-studio', typographyPresetId: 'elegant' }, config);
  assert.equal(typographyOverridesVisualWeight.primaryFontWeightId, 'regular');
  assert.equal(typographyOverridesVisualWeight.secondaryFontWeightId, 'medium');
  const legacy = validateRenderRequest({ fontId: 'montserrat' }, config);
  assert.equal(legacy.primaryFontId, 'montserrat');
  assert.equal(legacy.secondaryFontId, 'montserrat');
  for (const [fontWeightId, expectedRatio] of [['regular', 0], ['medium', 0.018], ['bold', 0.04]]) {
    const weighted = validateRenderRequest({ fontWeightId }, config);
    assert.equal(weighted.primaryFontWeightId, fontWeightId);
    assert.equal(weighted.secondaryFontWeightId, fontWeightId);
    for (const visualStyleId of ['classic', 'horizon', 'focus-ring']) {
      const graph = buildFilterGraph({ ...config.render, ...weighted, visualStyleId });
      if (expectedRatio === 0) assert.doesNotMatch(graph, /(?:^|:)borderw=[1-9]/);
      else assert.match(graph, /(?:^|:)borderw=[1-9]/);
    }
  }
  for (const fontWeightId of ['heavy', '', null]) {
    assert.throws(() => validateRenderRequest({ fontWeightId }, config),
      (error) => error instanceof HttpError && error.statusCode === 400);
  }
  const splitWeights = validateRenderRequest({
    primaryFontWeightId: 'bold',
    secondaryFontWeightId: 'regular',
  }, config);
  assert.equal(splitWeights.primaryFontWeightId, 'bold');
  assert.equal(splitWeights.secondaryFontWeightId, 'regular');
  const manualWeightOverrides = validateRenderRequest({
    typographyPresetId: 'modern',
    primaryFontWeightId: 'regular',
    secondaryFontWeightId: 'bold',
  }, config);
  assert.equal(manualWeightOverrides.primaryFontWeightId, 'regular');
  assert.equal(manualWeightOverrides.secondaryFontWeightId, 'bold');
  const splitGraph = buildFilterGraph({ ...config.render, ...splitWeights, visualStyleId: 'classic' });
  const labelFilter = splitGraph.match(/drawtext=[^,;]*text='WORK'[^,;]*/)?.[0] ?? '';
  const timerTextIndex = splitGraph.indexOf(`text='${buildTimerText(1500)}'`);
  assert.notEqual(timerTextIndex, -1, 'timer drawtext should exist');
  const timerFilterStart = splitGraph.lastIndexOf(',drawtext=', timerTextIndex) + 1;
  const timerFilterEnd = splitGraph.indexOf(';', timerTextIndex);
  const timerFilter = splitGraph.slice(
    timerFilterStart,
    timerFilterEnd === -1 ? undefined : timerFilterEnd,
  );
  assert.doesNotMatch(labelFilter, /borderw=[1-9]/);
  assert.match(timerFilter, /borderw=[1-9]/);
  const legacyWeight = validateRenderRequest({ fontWeightId: 'bold' }, config);
  assert.equal(legacyWeight.primaryFontWeightId, 'bold');
  assert.equal(legacyWeight.secondaryFontWeightId, 'bold');
  for (const key of ['primaryFontWeightId', 'secondaryFontWeightId']) {
    assert.throws(() => validateRenderRequest({ [key]: 'heavy' }, config),
      (error) => error instanceof HttpError && error.statusCode === 400);
  }
  const modernOptions = validateRenderRequest({ typographyPresetId: 'modern' }, config);
  for (const visualStyleId of ['classic', 'horizon', 'focus-ring']) {
    const graph = buildFilterGraph({ ...config.render, ...modernOptions, visualStyleId });
    assert.match(graph, /drawtext=fontfile='[^']*Manrope\.ttf':text=/);
    assert.match(graph, /drawtext=fontfile='[^']*RobotoMono\.ttf':text=/);
  }
  assert.throws(() => validateRenderRequest({ typographyPresetId: 'unknown' }, config),
    (error) => error instanceof HttpError && error.statusCode === 400);
  assert.throws(() => validateRenderRequest({ primaryFontId: 'unknown' }, config),
    (error) => error instanceof HttpError && error.statusCode === 400);
});

test('bundled font catalog resolves local files for FFmpeg without changing legacy defaults', async () => {
  const config = await loadConfig();
  const fontIds = ['manrope', 'montserrat', 'lora', 'roboto-mono'];
  for (const id of fontIds) {
    const font = getFont(id);
    assert.ok(font?.file, `${id} should declare a bundled font file`);
    await access(path.resolve(__dirname, '..', font.file));
    await access(path.resolve(__dirname, '..', 'assets/fonts', id, 'OFL.txt'));
    assert.equal(validateRenderRequest({ fontId: id }, config).fontId, id);
    const graph = buildFilterGraph({
      ...createTestConfig(os.tmpdir()).render,
      fontId: id,
      visualStyleId: 'classic',
      animationLevelId: 'none',
    });
    assert.match(graph, /fontfile='/, `${id} should render through fontfile`);
    assert.ok(graph.includes(path.basename(font.file)), `${id} font file should be referenced in the FFmpeg graph`);
    const fontPath = path.resolve(__dirname, '..', font.file);
    runFfmpeg([
      '-f', 'lavfi',
      '-i', 'color=c=black:s=320x180:d=0.1',
      '-vf', `drawtext=fontfile='${fontPath}':text='Font test':fontsize=32:fontcolor=white:x=10:y=10`,
      '-frames:v', '1',
      '-f', 'null',
      '-',
    ]);
  }
  assert.equal(getFont('sans').family, 'DejaVu Sans');
  assert.equal(getFont('serif').family, 'DejaVu Serif');
  assert.equal(getFont('mono').family, 'DejaVu Sans Mono');
  assert.deepEqual(listFonts().map(({ id }) => id), ['sans', 'serif', 'mono', 'manrope', 'montserrat', 'lora', 'roboto-mono']);
});

test('timer expression uses FFmpeg frame timestamps and counts down by whole seconds', () => {
  assert.equal(
    buildTimerText(1500),
    '%{eif\\:floor((1500-floor(t))/60)\\:d\\:2}\\:%{eif\\:mod((1500-floor(t))\\,60)\\:d\\:2}',
  );
});

test('progress reports the work-to-break boundary and a bounded percentage', () => {
  const config = createTestConfig(os.tmpdir());
  const jobs = new RenderJobs(config, silentLogger);
  const job = {
    id: 'test',
    workSeconds: 4,
    breakSeconds: 2,
    cycleDurationSeconds: 6,
    cycleCount: 3,
    cycleIndex: 1,
    totalSeconds: 18,
    elapsedSeconds: 0,
    progressPercent: 0,
    phase: 'work',
  };

  jobs.consumeProgressLine(job, 'out_time_us=3990000');
  assert.equal(job.phase, 'work');
  assert.equal(job.progressPercent, 22.2);
  jobs.consumeProgressLine(job, 'out_time_us=4000000');
  assert.equal(job.phase, 'break');
  assert.equal(job.progressPercent, 22.2);
  jobs.consumeProgressLine(job, 'out_time_us=6000000');
  assert.equal(job.phase, 'work');
  assert.equal(job.cycleIndex, 2);
  jobs.consumeProgressLine(job, 'out_time_us=10000000');
  assert.equal(job.phase, 'break');
  assert.equal(job.cycleIndex, 2);
  jobs.consumeProgressLine(job, 'out_time_us=12000000');
  assert.equal(job.phase, 'work');
  assert.equal(job.cycleIndex, 3);
  jobs.consumeProgressLine(job, 'out_time_us=18000000');
  assert.equal(job.phase, 'break');
  assert.equal(job.cycleIndex, 3);
  assert.equal(job.progressPercent, 99.9);
});

test('HTTP server restricts Host and Origin while allowing local and CLI clients', async (t) => {
  const config = createTestConfig(os.tmpdir());
  const startedRenders = [];
  const jobs = {
    start(render) {
      startedRenders.push(render);
      return { id: `test-${startedRenders.length}`, status: 'running' };
    },
  };
  const server = createHttpServer({ config, jobs, logger: silentLogger });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const requestWithHost = (host) => new Promise((resolve, reject) => {
    const request = http.get({
      hostname: '127.0.0.1',
      port,
      path: '/api/config',
      headers: { Host: host },
    }, (response) => {
      response.resume();
      response.once('end', () => resolve(response.statusCode));
    });
    request.once('error', reject);
  });
  const renderRequest = (
    headers = {},
    body = { workSeconds: 4, breakSeconds: 2 },
  ) => fetch(`${baseUrl}/api/renders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

  assert.equal(await requestWithHost('attacker.example'), 403);
  assert.equal(await requestWithHost(`127.0.0.1:${port + 1}`), 403);

  const externalOrigin = await renderRequest({ Origin: 'https://attacker.example' });
  assert.equal(externalOrigin.status, 403);
  assert.equal(startedRenders.length, 0);

  const localOrigin = await renderRequest({ Origin: baseUrl });
  assert.equal(localOrigin.status, 202);
  const selectedBackground = await renderRequest(
    { Origin: baseUrl },
    { workSeconds: 4, breakSeconds: 2, backgroundId: 'forest' },
  );
  assert.equal(selectedBackground.status, 202);
  const selectedAudio = await renderRequest(
    { Origin: baseUrl },
    { workSeconds: 4, breakSeconds: 2, audioTrackId: 'soft-ambience', audioVolume: 0.4 },
  );
  assert.equal(selectedAudio.status, 202);
  const selectedVisuals = await renderRequest(
    { Origin: baseUrl },
    {
      workSeconds: 4,
      breakSeconds: 2,
      visualStyleId: 'editorial',
      timerSize: 135,
      timerPosition: 'bottom',
      fontId: 'serif',
      showPhaseLabels: false,
      workLabel: 'ENFOQUE',
      breakLabel: 'PAUSA',
    },
  );
  assert.equal(selectedVisuals.status, 202);
  const selectedPhaseChimes = await renderRequest(
    { Origin: baseUrl },
    {
      workSeconds: 4,
      breakSeconds: 2,
      phaseChimesEnabled: true,
      phaseChimeVolume: 0.45,
    },
  );
  assert.equal(selectedPhaseChimes.status, 202);
  const cliRequest = await renderRequest();
  assert.equal(cliRequest.status, 202);
  const selectedCycles = await renderRequest(
    { Origin: baseUrl },
    { workSeconds: 4, breakSeconds: 2, cycleCount: 3 },
  );
  assert.equal(selectedCycles.status, 202);
  assert.equal(startedRenders.length, 7);
  assert.equal(startedRenders[0].backgroundId, DEFAULT_BACKGROUND_ID);
  assert.equal(startedRenders[0].audioTrackId, DEFAULT_AUDIO_TRACK_ID);
  assert.equal(startedRenders[1].backgroundId, 'forest');
  assert.equal(startedRenders[2].audioTrackId, 'soft-ambience');
  assert.equal(startedRenders[2].audioVolume, 0.4);
  assert.equal(startedRenders[3].visualStyleId, 'editorial');
  assert.equal(startedRenders[3].timerSize, 135);
  assert.equal(startedRenders[3].showPhaseLabels, false);
  assert.equal(startedRenders[4].phaseChimesEnabled, true);
  assert.equal(startedRenders[4].phaseChimeVolume, 0.45);
  assert.equal(startedRenders[5].backgroundId, DEFAULT_BACKGROUND_ID);
  assert.equal(startedRenders[5].audioTrackId, DEFAULT_AUDIO_TRACK_ID);
  assert.equal(startedRenders[5].phaseChimesEnabled, DEFAULT_PHASE_CHIMES_ENABLED);
  assert.equal(startedRenders[5].phaseChimeVolume, DEFAULT_PHASE_CHIME_VOLUME);
  assert.equal(startedRenders[5].visualStyleId, DEFAULT_VISUAL_STYLE_ID);
  assert.equal(startedRenders[5].cycleCount, DEFAULT_API_CYCLE_COUNT);
  assert.equal(startedRenders[6].cycleCount, 3);
});

test('serves public assets with MIME types and rejects private or traversed paths', async (t) => {
  const config = createTestConfig(os.tmpdir());
  const jobs = { start() {} };
  const server = createHttpServer({ config, jobs, logger: silentLogger });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const page = await fetch(`${baseUrl}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /^text\/html; charset=utf-8$/);
  assert.match(await page.text(), /Pomodoro Studio/);

  const stylesheet = await fetch(`${baseUrl}/styles.css`);
  assert.equal(stylesheet.status, 200);
  assert.match(stylesheet.headers.get('content-type'), /^text\/css; charset=utf-8$/);
  const script = await fetch(`${baseUrl}/app.js`);
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type'), /^text\/javascript; charset=utf-8$/);

  const background = await fetch(`${baseUrl}/backgrounds/forest.jpg`);
  assert.equal(background.status, 200);
  assert.equal(background.headers.get('content-type'), 'image/jpeg');
  assert.ok((await background.arrayBuffer()).byteLength > 0);

  const pngBackground = await fetch(`${baseUrl}/backgrounds/alpine-mist-work.png`);
  assert.equal(pngBackground.status, 200);
  assert.equal(pngBackground.headers.get('content-type'), 'image/png');
  assert.ok((await pngBackground.arrayBuffer()).byteLength > 0);

  for (const pathname of [
    '/config/default.json',
    '/src/server.js',
    '/logs/server.log',
    '/output/render.mp4',
    '/assets/audio/soft-ambience.wav',
    '/%2e%2e%2fsrc/server.js',
  ]) {
    const response = await fetch(new URL(pathname, baseUrl));
    assert.equal(response.status, 404, `${pathname} should not be served`);
  }
});

test('uploads, persists, previews, validates, and renders custom backgrounds by ID', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pomodoro-custom-background-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = createTestConfig(root);
  await prepareConfig(config);
  const customBackgrounds = await new CustomBackgroundCatalog(
    path.join(root, 'data', 'backgrounds'),
  ).load();
  const jobs = new RenderJobs(config, silentLogger, customBackgrounds);
  const server = createHttpServer({
    config,
    jobs,
    logger: silentLogger,
    customBackgrounds,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const image = await readFile(path.join(__dirname, '..', 'public', 'backgrounds', 'forest.jpg'));

  const uploadResponse = await fetch(
    `${baseUrl}/api/backgrounds?label=${encodeURIComponent('Bosque personal')}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg', Origin: baseUrl },
      body: image,
    },
  );
  assert.equal(uploadResponse.status, 201);
  const uploaded = await uploadResponse.json();
  assert.match(uploaded.id, /^user-[\da-f-]{36}$/i);
  assert.equal(uploaded.label, 'Bosque personal');
  assert.ok(uploaded.width >= 64 && uploaded.height >= 64);
  assert.equal(Object.hasOwn(uploaded, 'path'), false);

  const configResponse = await fetch(`${baseUrl}/api/config`);
  const publicConfig = await configResponse.json();
  assert.ok(publicConfig.backgrounds.some(({ id }) => id === uploaded.id));
  assert.ok(!JSON.stringify(publicConfig).includes(root));

  const preview = await fetch(`${baseUrl}${uploaded.previewUrl}`);
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await preview.arrayBuffer()), image);

  const invalidType = await fetch(`${baseUrl}/api/backgrounds?label=Bad`, {
    method: 'POST',
    headers: { 'Content-Type': 'image/png', Origin: baseUrl },
    body: image,
  });
  assert.equal(invalidType.status, 415);

  const invalidOrigin = await fetch(`${baseUrl}/api/backgrounds?label=Bad`, {
    method: 'POST',
    headers: { 'Content-Type': 'image/jpeg', Origin: 'https://attacker.example' },
    body: image,
  });
  assert.equal(invalidOrigin.status, 403);

  const invalidLabel = await fetch(
    `${baseUrl}/api/backgrounds?label=${encodeURIComponent('../outside')}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg', Origin: baseUrl },
      body: image,
    },
  );
  assert.equal(invalidLabel.status, 400);

  const invalidBackground = await fetch(`${baseUrl}/api/renders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ backgroundId: 'user-00000000-0000-4000-8000-000000000000' }),
  });
  assert.equal(invalidBackground.status, 400);

  const start = await fetch(`${baseUrl}/api/renders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({
      workSeconds: 2,
      breakSeconds: 1,
      backgroundId: uploaded.id,
    }),
  });
  assert.equal(start.status, 202);
  const started = await start.json();
  const finished = await waitForJob(jobs, started.id);
  assert.equal(finished.status, 'completed');
  const probe = spawnSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'stream=codec_name,codec_type',
    '-of', 'json',
    jobs.getOutputPath(started.id),
  ], { encoding: 'utf8' });
  assert.equal(probe.status, 0, probe.stderr);
  assert.ok(JSON.parse(probe.stdout).streams.some(
    (stream) => stream.codec_type === 'video' && stream.codec_name === 'h264',
  ));

  const reloadedCatalog = await new CustomBackgroundCatalog(
    path.join(root, 'data', 'backgrounds'),
  ).load();
  assert.ok(reloadedCatalog.has(uploaded.id));
  await assert.rejects(
    reloadedCatalog.store(
      'Too large',
      Buffer.alloc(MAX_CUSTOM_BACKGROUND_BYTES + 1),
      'image/jpeg',
    ),
    (error) => error.statusCode === 413,
  );
});

test('generates a short preview with configured audio and playable MP4 output', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pomodoro-preview-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = createTestConfig(root);
  await prepareConfig(config);
  const previewSettings = createPreviewRender({
    ...config.render,
    width: 1920,
    height: 1080,
    fps: 30,
    workSeconds: 1500,
    breakSeconds: 300,
    visualStyleId: 'focus-ring',
    focusRingColors: { ...DEFAULT_FOCUS_RING_COLORS, disc: '#785634' },
    focusRingDiscTransparent: true,
  });
  assert.equal(previewSettings.width, 640);
  assert.equal(previewSettings.height, 360);
  assert.equal(previewSettings.fps, 15);
  assert.equal(previewSettings.workSeconds, 4);
  assert.equal(previewSettings.previewWorkSeconds, 1500);
  assert.deepEqual(previewSettings.focusRingColors.disc, '#785634');
  assert.equal(previewSettings.focusRingDiscTransparent, true);
  assert.match(buildFilterGraph(previewSettings), /4-floor\(t\)/);
  assert.match(buildFilterGraph(previewSettings), /a='gte\(/);
  assert.match(buildFilterGraph(previewSettings), /fontcolor=0xF4F6FA/);
  assert.match(buildFilterGraph(previewSettings), /fontcolor=0xA9C3E2/);
  const previewWithSound = createPreviewRender({
    ...config.render,
    workSeconds: 1500,
    breakSeconds: 300,
    audioTrackId: 'soft-ambience',
    audioVolume: 0.25,
    phaseChimesEnabled: true,
    phaseChimeVolume: 0.3,
  });
  assert.equal(previewWithSound.audioTrackId, 'soft-ambience');
  assert.equal(previewWithSound.audioVolume, 0.25);
  assert.equal(previewWithSound.phaseChimesEnabled, true);
  assert.equal(previewWithSound.phaseChimeVolume, 0.3);
  assert.match(buildFilterGraph(previewWithSound), /aevalsrc=/);
  assert.match(buildFilterGraph(previewWithSound), /afade=t=out:st=7:d=1/);

  const jobs = new RenderJobs(config, silentLogger);
  const server = createHttpServer({ config, jobs, logger: silentLogger });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const start = await fetch(`${baseUrl}/api/previews`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({
      workSeconds: 60,
      breakSeconds: 30,
      backgroundId: 'forest',
      animationLevelId: 'subtle',
      visualStyleId: 'focus-ring',
      audioTrackId: 'soft-ambience',
      phaseChimesEnabled: true,
    }),
  });
  assert.equal(start.status, 202);
  const started = await start.json();
  assert.equal(started.preview, true);
  assert.equal(started.totalSeconds, PREVIEW_DURATION_SECONDS);

  const finished = await waitForJob(jobs, started.id);
  assert.equal(finished.status, 'completed');
  assert.equal(jobs.getOutputPath(started.id), null);
  const outputPath = jobs.getPreviewOutputPath(started.id);
  const probe = spawnSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'stream=codec_name,codec_type,width,height,duration:format=duration',
    '-of', 'json',
    outputPath,
  ], { encoding: 'utf8' });
  assert.equal(probe.status, 0, probe.stderr);
  const metadata = JSON.parse(probe.stdout);
  assert.ok(
    Math.abs(Number(metadata.format.duration) - PREVIEW_DURATION_SECONDS) < 0.01,
  );
  assert.equal(metadata.streams.length, 2);
  const previewVideo = metadata.streams.find((stream) => stream.codec_type === 'video');
  const previewAudio = metadata.streams.find((stream) => stream.codec_type === 'audio');
  assert.equal(previewVideo.codec_name, 'h264');
  assert.equal(previewVideo.width, 320);
  assert.equal(previewVideo.height, 180);
  assert.ok(previewAudio);
  assert.equal(previewAudio.codec_name, 'aac');
  assert.ok(Math.abs(Number(previewVideo.duration) - PREVIEW_DURATION_SECONDS) < 0.01);
  assert.ok(Math.abs(Number(previewAudio.duration) - PREVIEW_DURATION_SECONDS) < 0.1);
  assert.ok(meanAbsoluteDifference(
    extractFrame(outputPath, 39),
    extractFrame(outputPath, 40),
  ) > 0.5);

  const statusResponse = await fetch(`${baseUrl}/api/previews/${started.id}`);
  assert.equal(statusResponse.status, 200);
  const status = await statusResponse.json();
  assert.equal(status.status, 'completed');
  assert.equal(status.downloadUrl, `/api/previews/${started.id}/file`);

  const previewResponse = await fetch(`${baseUrl}${status.downloadUrl}`, {
    headers: { Range: 'bytes=0-31' },
  });
  assert.equal(previewResponse.status, 206);
  assert.equal(previewResponse.headers.get('content-type'), 'video/mp4');
  assert.equal(previewResponse.headers.get('content-range'), `bytes 0-31/${(await stat(outputPath)).size}`);
  assert.equal((await previewResponse.arrayBuffer()).byteLength, 32);

  const invalid = await fetch(`${baseUrl}/api/previews`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ width: 1920 }),
  });
  assert.equal(invalid.status, 400);
});

test('renders a short MP4 with exact timing, dimensions, FPS, countdown, and phase change', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pomodoro-render-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = createTestConfig(root);
  await prepareConfig(config);

  const jobs = new RenderJobs(config, silentLogger);
  const initial = jobs.start(config.render);
  const completed = await waitForJob(jobs, initial.id);
  assert.equal(completed.status, 'completed');
  assert.equal(completed.progressPercent, 100);
  assert.equal(jobs.activeJobId, null);

  const videoPath = jobs.getOutputPath(initial.id);
  const probe = spawnSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=codec_name,width,height,r_frame_rate,nb_frames,pix_fmt',
    '-of', 'json',
    videoPath,
  ], { encoding: 'utf8' });
  assert.equal(probe.status, 0, probe.stderr);
  const metadata = JSON.parse(probe.stdout);
  const video = metadata.streams[0];
  assert.equal(metadata.streams.length, 1);
  assert.equal(video.codec_name, 'h264');
  assert.equal(video.width, 320);
  assert.equal(video.height, 180);
  assert.equal(video.r_frame_rate, '10/1');
  assert.equal(video.nb_frames, '60');
  assert.equal(video.pix_fmt, 'yuv420p');
  assert.ok(Math.abs(Number(metadata.format.duration) - 6) < 0.01);

  const samples = [
    { frame: 0, phase: 'work', timer: '00:04', color: config.render.workColor },
    { frame: 10, phase: 'work', timer: '00:03', color: config.render.workColor },
    { frame: 39, phase: 'work', timer: '00:01', color: config.render.workColor },
    { frame: 40, phase: 'break', timer: '00:02', color: config.render.breakColor },
    { frame: 59, phase: 'break', timer: '00:01', color: config.render.breakColor },
  ];
  const expectedFrames = [];
  for (const sample of samples) {
    const actual = extractFrame(videoPath, sample.frame);
    const expected = renderExpectedFrame({
      ...sample,
      width: config.render.width,
      height: config.render.height,
      fps: config.render.fps,
    });
    expectedFrames.push(expected);
    assert.ok(
      meanAbsoluteDifference(actual, expected) < 4,
      `Frame ${sample.frame} does not match ${sample.phase} ${sample.timer}`,
    );
  }
  for (let index = 1; index < expectedFrames.length; index += 1) {
    assert.notDeepEqual(expectedFrames[index - 1], expectedFrames[index]);
  }
});

test('renders repeated cycles with reset timers and chimes at both transitions', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pomodoro-cycles-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = createTestConfig(root);
  await prepareConfig(config);
  const jobs = new RenderJobs(config, silentLogger);
  const render = {
    ...config.render,
    cycleCount: 3,
    phaseChimesEnabled: true,
    phaseChimeVolume: 0.5,
  };
  const started = jobs.start(render);
  const completed = await waitForJob(jobs, started.id);
  assert.equal(completed.status, 'completed', completed.error);
  assert.equal(completed.totalSeconds, 18);
  assert.equal(completed.cycleIndex, 3);
  assert.equal(completed.cycleCount, 3);

  const videoPath = jobs.getOutputPath(started.id);
  const probe = spawnSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height,r_frame_rate,nb_frames,duration',
    '-of', 'json',
    videoPath,
  ], { encoding: 'utf8' });
  assert.equal(probe.status, 0, probe.stderr);
  const metadata = JSON.parse(probe.stdout);
  assert.equal(metadata.streams.length, 2);
  const video = metadata.streams.find((stream) => stream.codec_type === 'video');
  const audio = metadata.streams.find((stream) => stream.codec_type === 'audio');
  assert.equal(video.codec_name, 'h264');
  assert.equal(video.width, config.render.width);
  assert.equal(video.height, config.render.height);
  assert.equal(video.r_frame_rate, '10/1');
  assert.equal(video.nb_frames, '180');
  assert.equal(audio.codec_name, 'aac');
  assert.ok(Math.abs(Number(metadata.format.duration) - 18) < 0.01);
  assert.ok(Math.abs(Number(audio.duration) - 18) < 0.1);

  const samples = [
    { frame: 0, phase: 'work', timer: '00:04', color: config.render.workColor },
    { frame: 39, phase: 'work', timer: '00:01', color: config.render.workColor },
    { frame: 40, phase: 'break', timer: '00:02', color: config.render.breakColor },
    { frame: 59, phase: 'break', timer: '00:01', color: config.render.breakColor },
    { frame: 60, phase: 'work', timer: '00:04', color: config.render.workColor },
    { frame: 100, phase: 'break', timer: '00:02', color: config.render.breakColor },
    { frame: 120, phase: 'work', timer: '00:04', color: config.render.workColor },
    { frame: 160, phase: 'break', timer: '00:02', color: config.render.breakColor },
    { frame: 179, phase: 'break', timer: '00:01', color: config.render.breakColor },
  ];
  for (const sample of samples) {
    const actual = extractFrame(videoPath, sample.frame);
    const expected = renderExpectedFrame({
      ...sample,
      width: config.render.width,
      height: config.render.height,
      fps: config.render.fps,
    });
    assert.ok(
      meanAbsoluteDifference(actual, expected) < 4,
      `Frame ${sample.frame} does not match ${sample.phase} ${sample.timer}`,
    );
  }

  const segmentArgs = buildCycleSegmentArgs(
    render,
    path.join(root, 'cycles-segment.mp4'),
  );
  assert.deepEqual(
    segmentArgs.slice(
      segmentArgs.indexOf('-filter_complex_threads'),
      segmentArgs.indexOf('-filter_complex_threads') + 2,
    ),
    ['-filter_complex_threads', '1'],
  );
  assert.deepEqual(
    segmentArgs.slice(segmentArgs.indexOf('-threads'), segmentArgs.indexOf('-threads') + 2),
    ['-threads', '1'],
  );
  const segmentGraph = segmentArgs[segmentArgs.indexOf('-filter_complex') + 1];
  assert.match(segmentGraph, /concat=n=2:v=1:a=0/);
  assert.doesNotMatch(segmentGraph, /\bsplit=/);
  const assemblyArgs = buildCycleAssemblyArgs(
    render,
    path.join(root, 'cycles-segment.mp4'),
    path.join(root, 'cycles-final.mp4'),
  );
  const audioGraph = assemblyArgs[assemblyArgs.indexOf('-filter_complex') + 1];
  assert.match(audioGraph, /between\(t\\,4\\,4\.75\)/);
  assert.match(audioGraph, /between\(t\\,6\\,6\.75\)/);
  assert.match(audioGraph, /between\(t\\,10\\,10\.75\)/);
  assert.match(audioGraph, /between\(t\\,12\\,12\.75\)/);
  assert.match(audioGraph, /sin\(2\*PI\*660/);
  assert.match(audioGraph, /sin\(2\*PI\*880/);
  assert.ok(assemblyArgs.includes('-c:v'));
  assert.ok(assemblyArgs.includes('copy'));
  assert.ok(assemblyArgs.includes('-stream_loop'));
  assert.ok(assemblyArgs.includes(String(completed.totalSeconds)));

  const extractAudio = (startSeconds, durationSeconds) => runFfmpeg([
    '-i', videoPath,
    '-ss', String(startSeconds),
    '-t', String(durationSeconds),
    '-map', '0:a:0',
    '-f', 's16le',
    '-acodec', 'pcm_s16le',
    '-ac', '2',
    '-ar', '44100',
    'pipe:1',
  ]);
  const maximumSample = (samplesBuffer) => {
    let maximum = 0;
    for (let offset = 0; offset < samplesBuffer.length; offset += 2) {
      maximum = Math.max(maximum, Math.abs(samplesBuffer.readInt16LE(offset)));
    }
    return maximum;
  };
  assert.equal(maximumSample(extractAudio(0.5, 0.2)), 0);
  for (const transitionSeconds of [4, 6, 10, 12, 16]) {
    assert.ok(
      maximumSample(extractAudio(transitionSeconds + 0.05, 0.2)) > 100,
      `Expected a chime at ${transitionSeconds} seconds`,
    );
  }
  assert.equal(maximumSample(extractAudio(17.1, 0.2)), 0);
});

test('renders repeated image-background cycles with ambient audio and chimes', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pomodoro-cycle-media-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = createTestConfig(root);
  await prepareConfig(config);
  const jobs = new RenderJobs(config, silentLogger);
  const started = jobs.start({
    ...config.render,
    cycleCount: 2,
    backgroundId: 'forest',
    audioTrackId: 'soft-ambience',
    phaseChimesEnabled: true,
  });
  const completed = await waitForJob(jobs, started.id);
  assert.equal(completed.status, 'completed', completed.error);

  const probe = spawnSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height,duration',
    '-of', 'json',
    jobs.getOutputPath(started.id),
  ], { encoding: 'utf8' });
  assert.equal(probe.status, 0, probe.stderr);
  const metadata = JSON.parse(probe.stdout);
  assert.equal(metadata.streams.length, 2);
  const video = metadata.streams.find((stream) => stream.codec_type === 'video');
  const audio = metadata.streams.find((stream) => stream.codec_type === 'audio');
  assert.equal(video.codec_name, 'h264');
  assert.equal(video.width, config.render.width);
  assert.equal(video.height, config.render.height);
  assert.equal(audio.codec_name, 'aac');
  assert.ok(Math.abs(Number(metadata.format.duration) - 12) < 0.01);
  assert.ok(Math.abs(Number(audio.duration) - 12) < 0.1);
});

test('assembles repeated cycles without adding an audio stream by default', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pomodoro-cycle-silent-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = createTestConfig(root);
  await prepareConfig(config);
  const jobs = new RenderJobs(config, silentLogger);
  const started = jobs.start({
    ...config.render,
    cycleCount: MAX_CYCLE_COUNT,
    visualStyleId: 'focus-ring',
  });
  const completed = await waitForJob(jobs, started.id);
  assert.equal(completed.status, 'completed', completed.error);

  const probe = spawnSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=codec_type,codec_name,nb_frames',
    '-of', 'json',
    jobs.getOutputPath(started.id),
  ], { encoding: 'utf8' });
  assert.equal(probe.status, 0, probe.stderr);
  const metadata = JSON.parse(probe.stdout);
  assert.equal(metadata.streams.length, 1);
  assert.equal(metadata.streams[0].codec_type, 'video');
  assert.equal(metadata.streams[0].codec_name, 'h264');
  assert.equal(metadata.streams[0].nb_frames, String(60 * MAX_CYCLE_COUNT));
  assert.ok(
    Math.abs(Number(metadata.format.duration) - 6 * MAX_CYCLE_COUNT) < 0.01,
  );
  assert.deepEqual(
    extractFrame(jobs.getOutputPath(started.id), 0),
    extractFrame(jobs.getOutputPath(started.id), 60),
    'the second cycle should repeat the completed base-cycle video',
  );
});

test('renders every pre-defined image background at the configured aspect ratio', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pomodoro-backgrounds-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = createTestConfig(root);
  Object.assign(config.render, { width: 1920, height: 1080, fps: 30 });
  await prepareConfig(config);
  const jobs = new RenderJobs(config, silentLogger);
  const imageBackgrounds = listBackgrounds().filter((background) => background.previewUrl);
  assert.equal(imageBackgrounds.length, 4);

  for (const background of imageBackgrounds) {
    const started = jobs.start({
      ...config.render,
      workSeconds: 1,
      breakSeconds: 1,
      backgroundId: background.id,
    });
    const completed = await waitForJob(jobs, started.id);
    assert.equal(completed.status, 'completed', `${background.id} render failed`);

    const probe = spawnSync('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration:stream=width,height,r_frame_rate,nb_frames',
      '-of', 'json',
      jobs.getOutputPath(started.id),
    ], { encoding: 'utf8' });
    assert.equal(probe.status, 0, probe.stderr);
    const metadata = JSON.parse(probe.stdout);
    assert.equal(metadata.streams[0].width, config.render.width);
    assert.equal(metadata.streams[0].height, config.render.height);
    assert.equal(metadata.streams[0].r_frame_rate, `${config.render.fps}/1`);
    assert.equal(metadata.streams[0].nb_frames, '60');
    assert.ok(Math.abs(Number(metadata.format.duration) - 2) < 0.01);
    assert.notDeepEqual(
      extractFrame(jobs.getOutputPath(started.id), 0),
      extractFrame(jobs.getOutputPath(started.id), 30),
      `${background.id} should retain distinct work and break phases`,
    );

    const args = buildFfmpegArgs({
      ...config.render,
      workSeconds: 1,
      breakSeconds: 1,
      backgroundId: background.id,
    }, path.join(root, 'preview.mp4'));
    const filterGraph = args[args.indexOf('-filter_complex') + 1];
    assert.match(filterGraph, /force_original_aspect_ratio=increase,crop=1920:1080/);
    assert.match(filterGraph, /boxcolor=black@0\.52/);
    if (background.id === 'alpine-mist') {
      assert.ok(args.includes(resolveBackgroundPath(background.id, null, 'work')));
      assert.ok(args.includes(resolveBackgroundPath(background.id, null, 'break')));
      assert.notEqual(
        resolveBackgroundPath(background.id, null, 'work'),
        resolveBackgroundPath(background.id, null, 'break'),
      );
    }
  }
});

test('renders all visual styles with the selected size, position, font, and labels', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pomodoro-visual-styles-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = createTestConfig(root);
  await prepareConfig(config);
  const jobs = new RenderJobs(config, silentLogger);
  const styles = listVisualStyles();
  const positions = ['center', 'top', 'bottom', 'center', 'bottom'];
  const fonts = ['sans', 'serif', 'mono', 'sans', 'sans'];
  const sizes = [100, 120, 150, 100, 100];
  const frames = [];

  assert.equal(styles.length, 5);
  for (const [index, style] of styles.entries()) {
    const render = {
      ...config.render,
      visualStyleId: style.id,
      timerSize: sizes[index],
      timerPosition: positions[index],
      fontId: fonts[index],
      workLabel: 'ENFOQUE',
      breakLabel: 'PAUSA',
    };
    const started = jobs.start(render);
    const completed = await waitForJob(jobs, started.id);
    assert.equal(completed.status, 'completed', `${style.id} render failed`);

    const probe = spawnSync('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration:stream=codec_name,width,height',
      '-of', 'json',
      jobs.getOutputPath(started.id),
    ], { encoding: 'utf8' });
    assert.equal(probe.status, 0, probe.stderr);
    const metadata = JSON.parse(probe.stdout);
    assert.equal(metadata.streams[0].codec_name, 'h264');
    assert.equal(metadata.streams[0].width, config.render.width);
    assert.equal(metadata.streams[0].height, config.render.height);
    assert.ok(Math.abs(Number(metadata.format.duration) - 6) < 0.01);
    frames.push(extractFrame(jobs.getOutputPath(started.id), 0));

    const graph = buildFilterGraph(render);
    assert.ok(graph.includes(`font='${['DejaVu Sans', 'DejaVu Serif', 'DejaVu Sans Mono', 'DejaVu Sans', 'DejaVu Sans'][index]}'`));
    if (style.id === 'focus-ring') {
      assert.match(graph, /geq=r=/);
      assert.match(graph, /P O M O D O R O/);
      assert.match(graph, /overlay=x=.*eof_action=repeat/);
      assert.doesNotMatch(graph, /NaN/);
    } else if (style.id === 'horizon') {
      assert.ok(graph.includes('drawbox=x=(iw-93)/2'));
      assert.ok(graph.includes("w='93*(1-t/4)'"));
      assert.ok(graph.includes("w='93*(1-t/2)'"));
      assert.match(graph, /text='POMODORO STUDIO'/);
      assert.match(graph, /text='Enfoque · Claridad mental'/);
      assert.match(graph, /text='Descanso · Respira aire fresco'/);
      assert.doesNotMatch(graph, /NaN/);
    } else {
      assert.ok(graph.includes(`y=${['h*0.48', 'h*0.20', 'h*0.68'][index]}`));
      const timerSizeRatio = style.id === 'editorial' ? 0.13 : 0.12;
      const expectedTimerSize = Math.round(config.render.height * timerSizeRatio * sizes[index] / 100);
      assert.ok(graph.includes(`fontsize=${expectedTimerSize}:x=(w-text_w)/2:y=`));
    }
    assert.ok(graph.includes(`text='${render.workLabel}'`));
    assert.ok(graph.includes(`text='${render.breakLabel}'`));
    if (style.id === 'soft-card') {
      assert.match(graph, /overlay=.*:shortest=1:format=auto/);
      assert.match(graph, /geq=r=0:g=0:b=0:a=/);
      assert.doesNotMatch(graph, /boxcolor=black@0\.58/);
    }
  }
  assert.notDeepEqual(frames[0], frames[1]);
  assert.notDeepEqual(frames[1], frames[2]);
  assert.notDeepEqual(frames[2], frames[3]);
  assert.notDeepEqual(frames[3], frames[4]);

  const hiddenLabelsRender = {
    ...config.render,
    showPhaseLabels: false,
  };
  const hiddenLabelsJob = jobs.start(hiddenLabelsRender);
  const hiddenLabelsCompleted = await waitForJob(jobs, hiddenLabelsJob.id);
  assert.equal(hiddenLabelsCompleted.status, 'completed');
  assert.notDeepEqual(
    extractFrame(jobs.getOutputPath(hiddenLabelsJob.id), 0),
    frames[0],
  );
  const hiddenLabelsGraph = buildFilterGraph({
    ...hiddenLabelsRender,
  });
  assert.doesNotMatch(hiddenLabelsGraph, /text='WORK'|text='BREAK'/);
  assert.match(hiddenLabelsGraph, /text='%\{eif/);
});

test('renders a progress ring that depletes with each phase countdown', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pomodoro-focus-ring-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = createTestConfig(root);
  await prepareConfig(config);
  const jobs = new RenderJobs(config, silentLogger);
  const render = {
    ...config.render,
    backgroundId: 'forest',
    visualStyleId: 'focus-ring',
    workSeconds: 4,
    breakSeconds: 2,
  };
  const started = jobs.start(render);
  const completed = await waitForJob(jobs, started.id);
  assert.equal(completed.status, 'completed', completed.error);

  const videoPath = jobs.getOutputPath(started.id);
  const probe = spawnSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=codec_name,width,height,nb_frames',
    '-of', 'json',
    videoPath,
  ], { encoding: 'utf8' });
  assert.equal(probe.status, 0, probe.stderr);
  const metadata = JSON.parse(probe.stdout);
  assert.equal(metadata.streams[0].codec_name, 'h264');
  assert.equal(metadata.streams[0].width, config.render.width);
  assert.equal(metadata.streams[0].height, config.render.height);
  assert.equal(metadata.streams[0].nb_frames, '60');
  assert.ok(Math.abs(Number(metadata.format.duration) - 6) < 0.01);

  const args = buildFfmpegArgs(render, path.join(root, 'focus-ring-probe.mp4'));
  assert.equal(args.filter((argument) => argument === resolveBackgroundPath('forest')).length, 2);
  const graph = args[args.indexOf('-filter_complex') + 1];
  assert.match(graph, /force_original_aspect_ratio=increase,crop=320:180/);
  assert.match(graph, /color=c=black@0:s=228x228:.*scale=114:114:flags=lanczos/);
  assert.match(graph, /T\/4/);
  assert.match(graph, /T\/2/);
  assert.ok(graph.includes("text='0\\:04 / 0\\:02':fontcolor=0xF4F6FA:fontsize="));
  const customPaletteGraph = buildFilterGraph({
    ...render,
    focusRingColors: {
      timer: '#123456',
      progress: '#C86432',
      track: '#102030',
      phaseLabel: '#ABCDEF',
      infoText: '#0F1E2D',
    },
  });
  assert.match(customPaletteGraph, /text='%\{eif.*fontcolor=0x123456/);
  assert.match(customPaletteGraph, /text='WORK':fontcolor=0xABCDEF/);
  assert.match(customPaletteGraph, /text='P O M O D O R O':fontcolor=0xC86432/);
  assert.match(customPaletteGraph, /text='0\\:04 \/ 0\\:02':fontcolor=0x123456/);
  assert.match(customPaletteGraph, /text='0\\:04 focus':fontcolor=0x0F1E2D/);
  assert.match(customPaletteGraph, /text='0\\:02 break':fontcolor=0x0F1E2D/);
  const durationHeadingMatch = customPaletteGraph.match(/text='0\\:04 \/ 0\\:02':fontcolor=0x123456:fontsize=\d+:x=(\d+):y=\d+/);
  const workInfoTextMatch = customPaletteGraph.match(/text='0\\:04 focus':fontcolor=0x0F1E2D:fontsize=(\d+):x=(\d+):y=(\d+)/);
  const breakInfoTextMatch = customPaletteGraph.match(/text='0\\:02 break':fontcolor=0x0F1E2D:fontsize=(\d+):x=(\d+):y=(\d+)/);
  assert.ok(durationHeadingMatch, 'duration heading should be rendered');
  assert.ok(workInfoTextMatch, 'work duration should be rendered in the info row');
  assert.ok(breakInfoTextMatch, 'break duration should be rendered in the info row');
  assert.equal(workInfoTextMatch[2], durationHeadingMatch[1], 'info row should align with the duration heading');
  assert.equal(workInfoTextMatch[1], breakInfoTextMatch[1], 'both labels should use the same font size');
  assert.equal(workInfoTextMatch[3], breakInfoTextMatch[3], 'both labels should share one baseline');
  assert.ok(Number(breakInfoTextMatch[2]) > Number(workInfoTextMatch[2]), 'break label should appear to the right of work label');
  assert.match(customPaletteGraph, /\(16\+\(200-16\)\*/);
  assert.doesNotMatch(graph, /NaN/);

  const orangePixelsInRing = (frame) => {
    let count = 0;
    for (let y = 24; y < 156; y += 1) {
      for (let x = 20; x < 150; x += 1) {
        const offset = (y * config.render.width + x) * 3;
        if (frame[offset] > 170
          && frame[offset + 1] > 75
          && frame[offset + 1] < 190
          && frame[offset + 2] < 150) {
          count += 1;
        }
      }
    }
    return count;
  };
  const fullWorkRing = orangePixelsInRing(extractFrame(videoPath, 0));
  const halfWorkRing = orangePixelsInRing(extractFrame(videoPath, 20));
  const nearlyEmptyWorkRing = orangePixelsInRing(extractFrame(videoPath, 39));
  const fullBreakRing = orangePixelsInRing(extractFrame(videoPath, 40));
  assert.ok(fullWorkRing > 0, 'the work phase should start with a visible progress ring');
  assert.ok(fullWorkRing > halfWorkRing * 1.5, 'the ring should visibly deplete during work');
  assert.ok(halfWorkRing > nearlyEmptyWorkRing * 1.5, 'the ring should keep depleting near the end');
  assert.ok(fullBreakRing > nearlyEmptyWorkRing * 2, 'the ring should refill when the break begins');

  const solidBackgroundJob = jobs.start({
    ...config.render,
    backgroundId: 'solid',
    workColor: '#123456',
    breakColor: '#654321',
    visualStyleId: 'focus-ring',
    workSeconds: 4,
    breakSeconds: 2,
  });
  const solidBackgroundCompleted = await waitForJob(jobs, solidBackgroundJob.id);
  assert.equal(solidBackgroundCompleted.status, 'completed', solidBackgroundCompleted.error);
  const sampleBackgroundColor = (frame, x, y) => {
    const offset = (y * config.render.width + x) * 3;
    return [...frame.subarray(offset, offset + 3)];
  };
  const workCorner = sampleBackgroundColor(
    extractFrame(jobs.getOutputPath(solidBackgroundJob.id), 0),
    0,
    0,
  );
  const solidWorkFrame = extractFrame(jobs.getOutputPath(solidBackgroundJob.id), 0);
  const breakCorner = sampleBackgroundColor(
    extractFrame(jobs.getOutputPath(solidBackgroundJob.id), 40),
    0,
    0,
  );
  assert.ok(meanAbsoluteDifference(Buffer.from(workCorner), Buffer.from([0x12, 0x34, 0x56])) < 10);
  assert.ok(meanAbsoluteDifference(Buffer.from(breakCorner), Buffer.from([0x65, 0x43, 0x21])) < 10);
  let antialiasedRingPixels = 0;
  for (let y = 31; y <= 149; y += 1) {
    for (let x = 26; x <= 144; x += 1) {
      const radius = Math.hypot(x - 85, y - 90);
      if (radius < 53 || radius > 59) continue;
      const offset = (y * config.render.width + x) * 3;
      const [red, green, blue] = solidWorkFrame.subarray(offset, offset + 3);
      if (red > 30 && red < 225 && green > 58 && green < 145 && blue > 75 && blue < 160) {
        antialiasedRingPixels += 1;
      }
    }
  }
  assert.ok(
    antialiasedRingPixels > 0,
    'the ring edge should blend smoothly into the solid background',
  );
});

test('renders each animation level with synchronized phase transitions and duration', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pomodoro-animation-levels-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = createTestConfig(root);
  await prepareConfig(config);
  const jobs = new RenderJobs(config, silentLogger);
  const levels = listAnimationLevels();
  assert.deepEqual(levels.map(({ id }) => id), ['none', 'subtle', 'dynamic']);

  for (const [index, level] of levels.entries()) {
    const render = {
      ...config.render,
      workSeconds: 2,
      breakSeconds: 2,
      backgroundId: 'forest',
      visualStyleId: 'soft-card',
      animationLevelId: level.id,
    };
    const graph = buildFilterGraph(render);
    if (level.id === 'none') {
      assert.doesNotMatch(graph, /sin\(t\*|fade=t=/);
    } else {
      assert.match(graph, /sin\(t\*/);
      assert.match(graph, /fade=t=out:st=/);
      assert.match(graph, /fade=t=in:st=0:d=/);
    }
    assert.ok(graph.includes(`text='${buildTimerText(render.workSeconds)}'`));
    assert.ok(graph.includes(`text='${buildTimerText(render.breakSeconds)}'`));

    const started = jobs.start(render);
    const completed = await waitForJob(jobs, started.id);
    assert.equal(completed.status, 'completed', `${level.id} render failed`);

    const probe = spawnSync('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration:stream=nb_frames',
      '-of', 'json',
      jobs.getOutputPath(started.id),
    ], { encoding: 'utf8' });
    assert.equal(probe.status, 0, probe.stderr);
    const metadata = JSON.parse(probe.stdout);
    assert.equal(metadata.streams[0].nb_frames, '40');
    assert.ok(Math.abs(Number(metadata.format.duration) - 4) < 0.01);

    const boundaryFrame = extractFrame(jobs.getOutputPath(started.id), 20);
    const blackFrameDifference = meanAbsoluteDifference(
      boundaryFrame,
      Buffer.alloc(boundaryFrame.length),
    );
    if (level.id === 'none') {
      assert.ok(blackFrameDifference > 10, 'default transition should remain a direct cut');
    } else {
      assert.ok(blackFrameDifference < 5, `${level.id} transition should fade from black`);
      const fadedInFrame = extractFrame(jobs.getOutputPath(started.id), 23);
      assert.ok(
        meanAbsoluteDifference(fadedInFrame, Buffer.alloc(fadedInFrame.length)) > 5,
        `${level.id} transition should fade into the break scene`,
      );
    }
  }
});

test('renders optional ambient audio in sync with video and encodes AAC', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pomodoro-audio-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = createTestConfig(root);
  await prepareConfig(config);
  const jobs = new RenderJobs(config, silentLogger);
  const render = {
    ...config.render,
    backgroundId: 'forest',
    audioTrackId: 'soft-ambience',
    audioVolume: 0.4,
    visualStyleId: 'soft-card',
    timerSize: 120,
    timerPosition: 'top',
    fontId: 'serif',
    workLabel: 'ENFOQUE',
    breakLabel: 'PAUSA',
  };
  const started = jobs.start(render);
  const completed = await waitForJob(jobs, started.id);
  assert.equal(completed.status, 'completed');

  const probe = spawnSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=codec_type,codec_name,duration,sample_rate,channels',
    '-of', 'json',
    jobs.getOutputPath(started.id),
  ], { encoding: 'utf8' });
  assert.equal(probe.status, 0, probe.stderr);
  const metadata = JSON.parse(probe.stdout);
  assert.equal(metadata.streams.length, 2);
  const video = metadata.streams.find((stream) => stream.codec_type === 'video');
  const audio = metadata.streams.find((stream) => stream.codec_type === 'audio');
  assert.equal(video.codec_name, 'h264');
  assert.equal(audio.codec_name, 'aac');
  assert.equal(audio.sample_rate, '44100');
  assert.equal(audio.channels, 2);
  assert.ok(Math.abs(Number(video.duration) - render.workSeconds - render.breakSeconds) < 0.01);
  assert.ok(Math.abs(Number(audio.duration) - Number(video.duration)) < 0.1);
  assert.ok(Math.abs(Number(metadata.format.duration) - Number(video.duration)) < 0.1);

  const args = buildFfmpegArgs(render, path.join(root, 'audio-probe.mp4'));
  const filterGraph = args[args.indexOf('-filter_complex') + 1];
  assert.match(filterGraph, /\[2:a\]atrim=duration=6,asetpts=PTS-STARTPTS,volume=0\.4,afade=t=out:st=1:d=5\[outa\]/);
});

test('renders a quiet phase chime at the work-to-break boundary without ambient audio', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pomodoro-phase-chime-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = createTestConfig(root);
  await prepareConfig(config);
  const jobs = new RenderJobs(config, silentLogger);
  const render = {
    ...config.render,
    phaseChimesEnabled: true,
    phaseChimeVolume: 0.5,
  };
  const started = jobs.start(render);
  const completed = await waitForJob(jobs, started.id);
  assert.equal(completed.status, 'completed', completed.error);

  const videoPath = jobs.getOutputPath(started.id);
  const probe = spawnSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=codec_type,codec_name,duration',
    '-of', 'json',
    videoPath,
  ], { encoding: 'utf8' });
  assert.equal(probe.status, 0, probe.stderr);
  const metadata = JSON.parse(probe.stdout);
  const video = metadata.streams.find((stream) => stream.codec_type === 'video');
  const audio = metadata.streams.find((stream) => stream.codec_type === 'audio');
  assert.equal(video.codec_name, 'h264');
  assert.equal(audio.codec_name, 'aac');
  assert.ok(Math.abs(Number(video.duration) - 6) < 0.01);
  assert.ok(Math.abs(Number(audio.duration) - Number(video.duration)) < 0.1);

  const args = buildFfmpegArgs(render, path.join(root, 'phase-chime-probe.mp4'));
  const filterGraph = args[args.indexOf('-filter_complex') + 1];
  assert.match(filterGraph, /between\(t\\,4\\,4\.75\)/);
  assert.match(filterGraph, /volume=0\.5\[phasechime\]/);
  assert.ok(filterGraph.includes('[phasechime]anull[outa]'));
  assert.ok(!args.includes('-an'));

  const extractAudio = (startSeconds, durationSeconds) => runFfmpeg([
    '-i', videoPath,
    '-ss', String(startSeconds),
    '-t', String(durationSeconds),
    '-map', '0:a:0',
    '-f', 's16le',
    '-acodec', 'pcm_s16le',
    '-ac', '2',
    '-ar', '44100',
    'pipe:1',
  ]);
  const maximumSample = (samples) => {
    let maximum = 0;
    for (let offset = 0; offset < samples.length; offset += 2) {
      maximum = Math.max(maximum, Math.abs(samples.readInt16LE(offset)));
    }
    return maximum;
  };
  assert.equal(maximumSample(extractAudio(0.5, 0.5)), 0, 'there should be no chime at video start');
  assert.equal(
    maximumSample(extractAudio(3.8, 0.15)),
    0,
    'the chime should not start before the work-to-break boundary',
  );
  assert.ok(
    maximumSample(extractAudio(4.05, 0.2)) > 100,
    'the chime should start at the phase boundary',
  );
  assert.equal(maximumSample(extractAudio(5.1, 0.4)), 0, 'there should be no chime at video end');

  const mixedRender = {
    ...render,
    audioTrackId: 'soft-ambience',
    audioVolume: 0.2,
  };
  const mixedGraph = buildFilterGraph(mixedRender);
  assert.match(mixedGraph, /volume=0\.2,afade=t=out:st=1:d=5\[ambience\]/);
  assert.match(mixedGraph, /volume=0\.5\[phasechime\]/);
  assert.match(mixedGraph, /\[ambience\]\[phasechime\]amix=inputs=2/);

  const mixedJob = jobs.start(mixedRender);
  const mixedCompleted = await waitForJob(jobs, mixedJob.id);
  assert.equal(mixedCompleted.status, 'completed', mixedCompleted.error);
  const mixedProbe = spawnSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'stream=codec_type,codec_name,duration',
    '-of', 'json',
    jobs.getOutputPath(mixedJob.id),
  ], { encoding: 'utf8' });
  assert.equal(mixedProbe.status, 0, mixedProbe.stderr);
  const mixedStreams = JSON.parse(mixedProbe.stdout).streams;
  assert.equal(mixedStreams.length, 2);
  assert.ok(mixedStreams.some((stream) => stream.codec_type === 'audio' && stream.codec_name === 'aac'));
});

test('API validates JSON, returns progress, and serves only completed output', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pomodoro-api-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = createTestConfig(root);
  await prepareConfig(config);
  const jobs = new RenderJobs(config, silentLogger);
  const server = createHttpServer({ config, jobs, logger: silentLogger });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const configResponse = await fetch(`${baseUrl}/api/config`);
  assert.equal(configResponse.status, 200);
  const publicConfig = await configResponse.json();
  assert.equal(publicConfig.width, 320);
  assert.equal(publicConfig.defaultCycleCount, DEFAULT_WEB_CYCLE_COUNT);
  assert.equal(publicConfig.maxCycleCount, MAX_CYCLE_COUNT);
  assert.equal(publicConfig.defaultBackgroundId, DEFAULT_BACKGROUND_ID);
  assert.deepEqual(
    publicConfig.backgrounds.map(({ id }) => id),
    [DEFAULT_BACKGROUND_ID, 'forest', 'sunset', 'night', 'alpine-mist'],
  );
  assert.ok(publicConfig.backgrounds.every((background) => !Object.hasOwn(background, 'fileName')));
  assert.equal(publicConfig.defaultAudioTrackId, DEFAULT_AUDIO_TRACK_ID);
  assert.equal(publicConfig.defaultAudioVolume, DEFAULT_AUDIO_VOLUME);
  assert.equal(publicConfig.defaultPhaseChimesEnabled, DEFAULT_PHASE_CHIMES_ENABLED);
  assert.equal(publicConfig.defaultPhaseChimeVolume, DEFAULT_PHASE_CHIME_VOLUME);
  assert.deepEqual(
    publicConfig.audioTracks.map(({ id }) => id),
    [DEFAULT_AUDIO_TRACK_ID, 'soft-ambience'],
  );
  assert.ok(publicConfig.audioTracks.every((track) => !Object.hasOwn(track, 'fileName')));
  assert.equal(publicConfig.defaultAnimationLevelId, DEFAULT_ANIMATION_LEVEL_ID);
  assert.deepEqual(
    publicConfig.animationLevels,
    listAnimationLevels(),
  );
  assert.equal(publicConfig.defaultVisualStyleId, DEFAULT_VISUAL_STYLE_ID);
  assert.deepEqual(
    publicConfig.visualStyles.map(({ id }) => id),
    ['classic', 'soft-card', 'editorial', 'focus-ring', 'horizon'],
  );
  assert.equal(publicConfig.defaultFontId, DEFAULT_FONT_ID);
  assert.equal(publicConfig.defaultSecondaryFontId, DEFAULT_FONT_ID);
  assert.equal(publicConfig.defaultFontWeightId, 'regular');
  assert.deepEqual(publicConfig.fontWeights, [{ id: 'regular', label: 'Regular' }, { id: 'medium', label: 'Medium' }, { id: 'bold', label: 'Bold' }]);
  assert.deepEqual(publicConfig.fonts, listFonts());
  assert.deepEqual(publicConfig.visualPresets, listVisualPresets());
  assert.deepEqual(publicConfig.typographyPresets, listTypographyPresets());
  assert.equal(publicConfig.defaultTypographyPresetId, DEFAULT_TYPOGRAPHY_PRESET_ID);
  for (const [url, family] of [
    ['/fonts/manrope/Manrope.ttf', 'Manrope'],
    ['/fonts/montserrat/Montserrat.ttf', 'Montserrat'],
    ['/fonts/lora/Lora.ttf', 'Lora'],
    ['/fonts/roboto-mono/RobotoMono.ttf', 'RobotoMono'],
  ]) {
    const fontResponse = await fetch(`${baseUrl}${url}`);
    assert.equal(fontResponse.status, 200);
    assert.match(fontResponse.headers.get('content-type'), /font\/ttf/);
    assert.ok((await fontResponse.arrayBuffer()).byteLength > 1000, `${family} font should be served as a real file`);
  }
  const unknownFontResponse = await fetch(`${baseUrl}/fonts/unknown/Unknown.ttf`);
  assert.equal(unknownFontResponse.status, 404);

  assert.deepEqual(
    publicConfig.fonts.map(({ id }) => id),
    ['sans', 'serif', 'mono', 'manrope', 'montserrat', 'lora', 'roboto-mono'],
  );
  assert.deepEqual(publicConfig.timerPositions, listTimerPositions());
  assert.deepEqual(
    publicConfig.timerPositions.map(({ id }) => id),
    ['center', 'top', 'bottom'],
  );
  assert.equal(publicConfig.defaultTimerSize, DEFAULT_TIMER_SIZE);
  assert.equal(publicConfig.minTimerSize, MIN_TIMER_SIZE);
  assert.equal(publicConfig.maxTimerSize, MAX_TIMER_SIZE);
  assert.equal(publicConfig.defaultTimerPosition, DEFAULT_TIMER_POSITION);
  assert.equal(publicConfig.defaultShowPhaseLabels, DEFAULT_SHOW_PHASE_LABELS);
  assert.deepEqual(publicConfig.defaultFocusRingColors, DEFAULT_FOCUS_RING_COLORS);
  assert.equal(publicConfig.defaultWorkLabel, DEFAULT_WORK_LABEL);
  assert.equal(publicConfig.defaultBreakLabel, DEFAULT_BREAK_LABEL);

  const invalidResponse = await fetch(`${baseUrl}/api/renders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ outputPath: '/tmp/unsafe.mp4' }),
  });
  assert.equal(invalidResponse.status, 400);

  const invalidBackgroundResponse = await fetch(`${baseUrl}/api/renders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ backgroundId: '../output/pomodoro.mp4' }),
  });
  assert.equal(invalidBackgroundResponse.status, 400);

  for (const audioOptions of [
    { audioTrackId: 'not-allowed' },
    { audioTrackId: 'soft-ambience', audioVolume: 2 },
  ]) {
    const invalidAudioResponse = await fetch(`${baseUrl}/api/renders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(audioOptions),
    });
    assert.equal(invalidAudioResponse.status, 400);
  }

  for (const phaseChimeOptions of [
    { phaseChimesEnabled: 'yes' },
    { phaseChimeVolume: 1.1 },
  ]) {
    const invalidPhaseChimeResponse = await fetch(`${baseUrl}/api/renders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(phaseChimeOptions),
    });
    assert.equal(invalidPhaseChimeResponse.status, 400);
  }

  for (const visualOptions of [
    { visualStyleId: 'unknown' },
    { timerPosition: 'left' },
    { workLabel: 'x:drawbox=1' },
    { animationLevelId: 'zoom=10' },
  ]) {
    const invalidVisualResponse = await fetch(`${baseUrl}/api/renders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(visualOptions),
    });
    assert.equal(invalidVisualResponse.status, 400);
  }

  for (const cycleCount of [0, MAX_CYCLE_COUNT + 1, 2.5]) {
    const invalidCycleResponse = await fetch(`${baseUrl}/api/renders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cycleCount }),
    });
    assert.equal(invalidCycleResponse.status, 400);
  }

  const startResponse = await fetch(`${baseUrl}/api/renders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({ workSeconds: 4, breakSeconds: 2 }),
  });
  assert.equal(startResponse.status, 202);
  const started = await startResponse.json();
  assert.equal(started.cycleCount, DEFAULT_API_CYCLE_COUNT);
  assert.equal(started.cycleIndex, 1);
  let status;
  const deadline = Date.now() + 15000;
  do {
    const response = await fetch(`${baseUrl}/api/renders/${started.id}`);
    assert.equal(response.status, 200);
    status = await response.json();
    assert.ok(status.progressPercent >= 0 && status.progressPercent <= 100);
    if (status.status === 'running') {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  } while (status.status === 'running' && Date.now() < deadline);
  assert.equal(status.status, 'completed');
  assert.equal(status.progressPercent, 100);
  assert.equal(status.cycleIndex, 1);

  const download = await fetch(`${baseUrl}${status.downloadUrl}`);
  assert.equal(download.status, 200);
  assert.equal(download.headers.get('content-type'), 'video/mp4');
  assert.ok((await download.arrayBuffer()).byteLength > 0);

  assert.equal(status.thumbnailUrl, `/api/renders/${started.id}/thumbnail`);
  const thumbnailDownload = await fetch(`${baseUrl}${status.thumbnailUrl}`);
  assert.equal(thumbnailDownload.status, 200);
  assert.equal(thumbnailDownload.headers.get('content-type'), 'image/jpeg');
  assert.match(
    thumbnailDownload.headers.get('content-disposition'),
    /pomodoro-[\da-f-]+-thumbnail\.jpg/,
  );
  const thumbnailBytes = Buffer.from(await thumbnailDownload.arrayBuffer());
  assert.ok(thumbnailBytes.length > 1000);
  assert.deepEqual(thumbnailBytes.subarray(0, 2), Buffer.from([0xff, 0xd8]));
  const thumbnailProbe = spawnSync('ffprobe', [
    '-v', 'error',
    '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height',
    '-of', 'json',
    jobs.getThumbnailPath(started.id),
  ], { encoding: 'utf8' });
  assert.equal(thumbnailProbe.status, 0, thumbnailProbe.stderr);
  assert.deepEqual(
    JSON.parse(thumbnailProbe.stdout).streams[0],
    { width: 1280, height: 720 },
  );

  config.ffmpegPath = '/path/that/does/not/exist';
  const failedStart = await fetch(`${baseUrl}/api/renders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workSeconds: 4, breakSeconds: 2 }),
  });
  assert.equal(failedStart.status, 202);
  const failedJob = await failedStart.json();
  let failedStatus;
  const failureDeadline = Date.now() + 5000;
  do {
    const failedStatusResponse = await fetch(`${baseUrl}/api/renders/${failedJob.id}`);
    assert.equal(failedStatusResponse.status, 200);
    failedStatus = await failedStatusResponse.json();
    if (failedStatus.status === 'running') {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  } while (failedStatus.status === 'running' && Date.now() < failureDeadline);
  assert.equal(failedStatus.status, 'failed');
  assert.match(failedStatus.error, /Unable to start FFmpeg/);
  assert.equal(jobs.activeJobId, null);
});

test('FFmpeg spawn and non-zero exit errors fail jobs and release the render slot', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pomodoro-failure-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = createTestConfig(root);
  await prepareConfig(config);

  for (const ffmpegPath of ['/path/that/does/not/exist', '/bin/false']) {
    config.ffmpegPath = ffmpegPath;
    const jobs = new RenderJobs(config, silentLogger);
    const started = jobs.start(config.render);
    const failed = await waitForJob(jobs, started.id);
    assert.equal(failed.status, 'failed');
    assert.equal(failed.progressPercent, 0);
    assert.equal(jobs.activeJobId, null);
    assert.equal(jobs.getOutputPath(started.id), null);
  }
});
