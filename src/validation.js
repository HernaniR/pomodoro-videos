const { DEFAULT_BACKGROUND_ID, isBackgroundId } = require('./render/backgrounds');
const {
  DEFAULT_ANIMATION_LEVEL_ID,
  isAnimationLevelId,
} = require('./render/animations');
const {
  DEFAULT_AUDIO_TRACK_ID,
  DEFAULT_AUDIO_VOLUME,
  DEFAULT_PHASE_CHIMES_ENABLED,
  DEFAULT_PHASE_CHIME_VOLUME,
  isAudioTrackId,
} = require('./render/audio');
const {
  DEFAULT_BREAK_LABEL,
  DEFAULT_VISUAL_PRESET_ID,
  DEFAULT_TYPOGRAPHY_PRESET_ID,
  getVisualPreset,
  getTypographyPreset,
  isVisualPresetId,
  isTypographyPresetId,
  DEFAULT_FOCUS_RING_COLORS,
  DEFAULT_FOCUS_RING_DISC_TRANSPARENT,
  DEFAULT_FONT_ID,
  DEFAULT_FONT_WEIGHT_ID,
  isFontWeightId,
  DEFAULT_SHOW_PHASE_LABELS,
  DEFAULT_TIMER_POSITION,
  DEFAULT_TIMER_SIZE,
  DEFAULT_VISUAL_STYLE_ID,
  DEFAULT_WORK_LABEL,
  MAX_TIMER_SIZE,
  MIN_TIMER_SIZE,
  isFontId,
  isTimerPosition,
  isVisualStyleId,
} = require('./render/visuals');
const {
  DEFAULT_API_CYCLE_COUNT,
  MAX_CYCLE_COUNT,
} = require('./render/cycles');

const PHASE_LABEL_PATTERN = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} _-]{0,15}$/u;

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function validateRenderRequest(value, config, customBackgrounds = null) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'Request body must be a JSON object');
  }

  const allowedKeys = new Set([
    'workSeconds',
    'breakSeconds',
    'visualPresetId',
    'typographyPresetId',
    'fontWeightId',
    'primaryFontWeightId',
    'secondaryFontWeightId',
    'primaryFontId',
    'secondaryFontId',
    'cycleCount',
    'workColor',
    'breakColor',
    'backgroundId',
    'audioTrackId',
    'audioVolume',
    'phaseChimesEnabled',
    'phaseChimeVolume',
    'animationLevelId',
    'visualStyleId',
    'timerSize',
    'timerPosition',
    'fontId',
    'showPhaseLabels',
    'workLabel',
    'breakLabel',
    'focusRingColors',
    'focusRingDiscTransparent',
  ]);
  for (const key of Object.keys(value)) {
    if (!allowedKeys.has(key)) {
      throw new HttpError(400, `Unsupported render option: ${key}`);
    }
  }

  const visualPresetId = Object.hasOwn(value, 'visualPresetId')
    ? value.visualPresetId
    : DEFAULT_VISUAL_PRESET_ID;
  if (!isVisualPresetId(visualPresetId)) {
    throw new HttpError(400, 'Invalid visualPresetId; expected a supported visual preset ID');
  }
  const typographyPresetId = Object.hasOwn(value, 'typographyPresetId')
    ? value.typographyPresetId
    : DEFAULT_TYPOGRAPHY_PRESET_ID;
  if (!isTypographyPresetId(typographyPresetId)) {
    throw new HttpError(400, 'Invalid typographyPresetId; expected a supported typography preset ID');
  }
  const explicitOptions = value;
  if (Object.hasOwn(explicitOptions, 'fontId') && !isFontId(explicitOptions.fontId)) {
    throw new HttpError(400, 'Invalid fontId; expected a supported font ID');
  }
  const visualPresetOptions = getVisualPreset(visualPresetId).options;
  const typographyPresetOptions = getTypographyPreset(typographyPresetId).options;
  value = { ...visualPresetOptions, ...typographyPresetOptions, ...explicitOptions };
  const legacyFontId = Object.hasOwn(explicitOptions, 'fontId')
    ? explicitOptions.fontId
    : Object.hasOwn(typographyPresetOptions, 'primaryFontId')
      ? undefined
      : visualPresetOptions.fontId;
  if (legacyFontId !== undefined) {
    if (!Object.hasOwn(explicitOptions, 'primaryFontId')) value.primaryFontId = legacyFontId;
    if (!Object.hasOwn(explicitOptions, 'secondaryFontId')) value.secondaryFontId = legacyFontId;
  }
  if (Object.hasOwn(explicitOptions, 'visualStyleId')
    && explicitOptions.visualStyleId !== 'focus-ring') {
    if (!Object.hasOwn(explicitOptions, 'focusRingColors')) delete value.focusRingColors;
    if (!Object.hasOwn(explicitOptions, 'focusRingDiscTransparent')) {
      delete value.focusRingDiscTransparent;
    }
  }

  const render = { ...config.render };
  render.visualPresetId = visualPresetId;
  render.typographyPresetId = typographyPresetId;
  for (const key of ['workSeconds', 'breakSeconds']) {
    if (Object.hasOwn(value, key)) {
      const maximum = key === 'workSeconds'
        ? config.limits.maxWorkSeconds
        : config.limits.maxBreakSeconds;
      if (!Number.isInteger(value[key]) || value[key] < 1 || value[key] > maximum) {
        throw new HttpError(400, `Invalid ${key}; expected an integer from 1 to ${maximum}`);
      }
      render[key] = value[key];
    }
  }

  const cycleCount = Object.hasOwn(value, 'cycleCount')
    ? value.cycleCount
    : DEFAULT_API_CYCLE_COUNT;
  if (!Number.isInteger(cycleCount) || cycleCount < 1 || cycleCount > MAX_CYCLE_COUNT) {
    throw new HttpError(400, `Invalid cycleCount; expected an integer from 1 to ${MAX_CYCLE_COUNT}`);
  }
  render.cycleCount = cycleCount;

  for (const key of ['workColor', 'breakColor']) {
    if (Object.hasOwn(value, key)) {
      if (typeof value[key] !== 'string' || !/^#[\da-fA-F]{6}$/.test(value[key])) {
        throw new HttpError(400, `Invalid ${key}; expected a six-digit hexadecimal color`);
      }
      render[key] = value[key].toUpperCase();
    }
  }

  const backgroundId = Object.hasOwn(value, 'backgroundId')
    ? value.backgroundId
    : DEFAULT_BACKGROUND_ID;
  if (!isBackgroundId(backgroundId, customBackgrounds)) {
    throw new HttpError(400, 'Invalid backgroundId; expected a supported background ID');
  }
  render.backgroundId = backgroundId;

  const audioTrackId = Object.hasOwn(value, 'audioTrackId')
    ? value.audioTrackId
    : DEFAULT_AUDIO_TRACK_ID;
  if (!isAudioTrackId(audioTrackId)) {
    throw new HttpError(400, 'Invalid audioTrackId; expected a supported audio track ID');
  }
  render.audioTrackId = audioTrackId;

  const audioVolume = Object.hasOwn(value, 'audioVolume')
    ? value.audioVolume
    : DEFAULT_AUDIO_VOLUME;
  if (typeof audioVolume !== 'number' || !Number.isFinite(audioVolume)
    || audioVolume < 0 || audioVolume > 1) {
    throw new HttpError(400, 'Invalid audioVolume; expected a number from 0 to 1');
  }
  render.audioVolume = audioVolume;

  const phaseChimesEnabled = Object.hasOwn(value, 'phaseChimesEnabled')
    ? value.phaseChimesEnabled
    : DEFAULT_PHASE_CHIMES_ENABLED;
  if (typeof phaseChimesEnabled !== 'boolean') {
    throw new HttpError(400, 'Invalid phaseChimesEnabled; expected a boolean');
  }
  render.phaseChimesEnabled = phaseChimesEnabled;

  const phaseChimeVolume = Object.hasOwn(value, 'phaseChimeVolume')
    ? value.phaseChimeVolume
    : DEFAULT_PHASE_CHIME_VOLUME;
  if (typeof phaseChimeVolume !== 'number' || !Number.isFinite(phaseChimeVolume)
    || phaseChimeVolume < 0 || phaseChimeVolume > 1) {
    throw new HttpError(400, 'Invalid phaseChimeVolume; expected a number from 0 to 1');
  }
  render.phaseChimeVolume = phaseChimeVolume;

  const animationLevelId = Object.hasOwn(value, 'animationLevelId')
    ? value.animationLevelId
    : DEFAULT_ANIMATION_LEVEL_ID;
  if (!isAnimationLevelId(animationLevelId)) {
    throw new HttpError(
      400,
      'Invalid animationLevelId; expected a supported animation level ID',
    );
  }
  render.animationLevelId = animationLevelId;

  const visualStyleId = Object.hasOwn(value, 'visualStyleId')
    ? value.visualStyleId
    : DEFAULT_VISUAL_STYLE_ID;
  if (!isVisualStyleId(visualStyleId)) {
    throw new HttpError(400, 'Invalid visualStyleId; expected a supported visual style ID');
  }
  render.visualStyleId = visualStyleId;

  const timerSize = Object.hasOwn(value, 'timerSize')
    ? value.timerSize
    : DEFAULT_TIMER_SIZE;
  if (!Number.isInteger(timerSize) || timerSize < MIN_TIMER_SIZE || timerSize > MAX_TIMER_SIZE) {
    throw new HttpError(
      400,
      `Invalid timerSize; expected an integer from ${MIN_TIMER_SIZE} to ${MAX_TIMER_SIZE}`,
    );
  }
  render.timerSize = timerSize;

  const timerPosition = Object.hasOwn(value, 'timerPosition')
    ? value.timerPosition
    : DEFAULT_TIMER_POSITION;
  if (!isTimerPosition(timerPosition)) {
    throw new HttpError(
      400,
      'Invalid timerPosition; expected center, top, or bottom',
    );
  }
  render.timerPosition = timerPosition;

  const primaryFontId = Object.hasOwn(value, 'primaryFontId')
    ? value.primaryFontId
    : DEFAULT_FONT_ID;
  const secondaryFontId = Object.hasOwn(value, 'secondaryFontId')
    ? value.secondaryFontId
    : DEFAULT_FONT_ID;
  if (!isFontId(primaryFontId)) {
    throw new HttpError(400, 'Invalid primaryFontId; expected a supported font ID');
  }
  if (!isFontId(secondaryFontId)) {
    throw new HttpError(400, 'Invalid secondaryFontId; expected a supported font ID');
  }
  render.primaryFontId = primaryFontId;
  render.secondaryFontId = secondaryFontId;
  render.fontId = primaryFontId;

  const legacyWeightId = Object.hasOwn(explicitOptions, 'fontWeightId')
    ? explicitOptions.fontWeightId
    : DEFAULT_FONT_WEIGHT_ID;
  const primaryFontWeightId = Object.hasOwn(explicitOptions, 'primaryFontWeightId')
    ? explicitOptions.primaryFontWeightId
    : Object.hasOwn(explicitOptions, 'fontWeightId')
      ? legacyWeightId
      : value.primaryFontWeightId ?? legacyWeightId;
  const secondaryFontWeightId = Object.hasOwn(explicitOptions, 'secondaryFontWeightId')
    ? explicitOptions.secondaryFontWeightId
    : Object.hasOwn(explicitOptions, 'fontWeightId')
      ? legacyWeightId
      : value.secondaryFontWeightId ?? legacyWeightId;
  for (const [key, weightId] of Object.entries({ primaryFontWeightId, secondaryFontWeightId })) {
    if (!isFontWeightId(weightId)) {
      throw new HttpError(400, `Invalid ${key}; expected regular, medium, or bold`);
    }
  }
  render.primaryFontWeightId = primaryFontWeightId;
  render.secondaryFontWeightId = secondaryFontWeightId;
  // Legacy alias retained for older clients; new clients should use the role-specific fields.
  render.fontWeightId = primaryFontWeightId;

  const showPhaseLabels = Object.hasOwn(value, 'showPhaseLabels')
    ? value.showPhaseLabels
    : DEFAULT_SHOW_PHASE_LABELS;
  if (typeof showPhaseLabels !== 'boolean') {
    throw new HttpError(400, 'Invalid showPhaseLabels; expected a boolean');
  }
  render.showPhaseLabels = showPhaseLabels;

  const focusRingColors = Object.hasOwn(value, 'focusRingColors')
    ? value.focusRingColors
    : {};
  const focusRingDiscTransparent = Object.hasOwn(value, 'focusRingDiscTransparent')
    ? value.focusRingDiscTransparent
    : DEFAULT_FOCUS_RING_DISC_TRANSPARENT;
  if (typeof focusRingDiscTransparent !== 'boolean') {
    throw new HttpError(400, 'Invalid focusRingDiscTransparent; expected a boolean');
  }
  if ((Object.hasOwn(value, 'focusRingColors') || Object.hasOwn(value, 'focusRingDiscTransparent'))
    && visualStyleId !== 'focus-ring') {
    throw new HttpError(400, 'Focus ring colors and transparency require focus-ring');
  }
  render.focusRingDiscTransparent = focusRingDiscTransparent;
  if (!focusRingColors || typeof focusRingColors !== 'object' || Array.isArray(focusRingColors)) {
    throw new HttpError(400, 'Invalid focusRingColors; expected a color object');
  }
  const focusRingColorKeys = new Set(Object.keys(DEFAULT_FOCUS_RING_COLORS));
  for (const key of Object.keys(focusRingColors)) {
    if (!focusRingColorKeys.has(key)) {
      throw new HttpError(400, `Unsupported focus ring color: ${key}`);
    }
  }
  render.focusRingColors = Object.fromEntries(
    Object.entries(DEFAULT_FOCUS_RING_COLORS).map(([key, defaultColor]) => {
      const color = Object.hasOwn(focusRingColors, key) ? focusRingColors[key] : defaultColor;
      if (typeof color !== 'string' || !/^#[\da-fA-F]{6}$/.test(color)) {
        throw new HttpError(
          400,
          `Invalid focusRingColors.${key}; expected a six-digit hexadecimal color`,
        );
      }
      return [key, color.toUpperCase()];
    }),
  );

  for (const [key, defaultValue] of [
    ['workLabel', DEFAULT_WORK_LABEL],
    ['breakLabel', DEFAULT_BREAK_LABEL],
  ]) {
    const label = Object.hasOwn(value, key) ? value[key] : defaultValue;
    if (typeof label !== 'string' || !PHASE_LABEL_PATTERN.test(label) || label.trim() !== label) {
      throw new HttpError(
        400,
        `Invalid ${key}; use 1 to 16 letters, numbers, spaces, underscores, or hyphens`,
      );
    }
    render[key] = label;
  }

  return render;
}

module.exports = { HttpError, validateRenderRequest };
