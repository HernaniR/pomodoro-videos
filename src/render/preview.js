const PREVIEW_PHASE_SECONDS = 4;
const PREVIEW_WIDTH = 640;
const PREVIEW_HEIGHT = 360;
const PREVIEW_FPS = 15;
const PREVIEW_DURATION_SECONDS = PREVIEW_PHASE_SECONDS * 2;

function createPreviewRender(render) {
  const scale = Math.min(
    1,
    PREVIEW_WIDTH / render.width,
    PREVIEW_HEIGHT / render.height,
  );
  const width = Math.max(2, Math.floor((render.width * scale) / 2) * 2);
  const height = Math.max(2, Math.floor((render.height * scale) / 2) * 2);

  return {
    ...render,
    width,
    height,
    fps: Math.min(render.fps, PREVIEW_FPS),
    preset: 'ultrafast',
    crf: 28,
    workSeconds: PREVIEW_PHASE_SECONDS,
    breakSeconds: PREVIEW_PHASE_SECONDS,
    cycleCount: 1,
    previewWorkSeconds: render.workSeconds,
    previewBreakSeconds: render.breakSeconds,
    workTimerSeconds: PREVIEW_PHASE_SECONDS,
    breakTimerSeconds: PREVIEW_PHASE_SECONDS,
    audioFadeSeconds: 1,
  };
}

module.exports = {
  createPreviewRender,
  PREVIEW_DURATION_SECONDS,
};
