const form = document.querySelector('#render-form');
const fields = document.querySelector('#render-fields');
const submitButton = document.querySelector('#submit-button');
const previewButton = document.querySelector('#preview-button');
const previewPanel = document.querySelector('#preview-panel');
const previewVideo = document.querySelector('#preview-video');
const previewStatus = document.querySelector('#preview-status');
const loadMessage = document.querySelector('#load-message');
const statusMessage = document.querySelector('#status-message');
const errorMessage = document.querySelector('#error-message');
const progress = document.querySelector('#render-progress');
const progressPercent = document.querySelector('#progress-percent');
const downloadLink = document.querySelector('#download-link');
const thumbnailLink = document.querySelector('#thumbnail-link');
const workMinutesInput = document.querySelector('#work-minutes');
const breakMinutesInput = document.querySelector('#break-minutes');
const cycleCountInput = document.querySelector('#cycle-count');
const workColorInput = document.querySelector('#work-color');
const breakColorInput = document.querySelector('#break-color');
const backgroundOptions = document.querySelector('#background-options');
const backgroundFileInput = document.querySelector('#background-file');
const backgroundNameInput = document.querySelector('#background-name');
const backgroundUploadButton = document.querySelector('#background-upload-button');
const backgroundUploadStatus = document.querySelector('#background-upload-status');
const colorOptions = document.querySelector('#color-options');
const animationLevelSelect = document.querySelector('#animation-level');
const visualStyleOptions = document.querySelector('#visual-style-options');
const visualPresetOptions = document.querySelector('#visual-preset-options');
const typographyPresetOptions = document.querySelector('#typography-preset-options');
const primaryFontSelect = document.querySelector('#primary-font-id');
const secondaryFontSelect = document.querySelector('#secondary-font-id');
const primaryFontWeightSelect = document.querySelector('#primary-font-weight-id');
const secondaryFontWeightSelect = document.querySelector('#secondary-font-weight-id');
const fontPreview = document.querySelector('#font-preview');
const timerPositionSelect = document.querySelector('#timer-position');
const timerPositionField = document.querySelector('#timer-position-field');
const timerSizeInput = document.querySelector('#timer-size');
const timerSizeValue = document.querySelector('#timer-size-value');
const showPhaseLabelsInput = document.querySelector('#show-phase-labels');
const phaseLabelFields = document.querySelector('#phase-label-fields');
const workLabelInput = document.querySelector('#work-label');
const breakLabelInput = document.querySelector('#break-label');
const focusRingColorsPanel = document.querySelector('#focus-ring-colors');
const focusRingDiscTransparentInput = document.querySelector('#focus-ring-disc-transparent');
const focusRingColorInputs = {
  timer: document.querySelector('#focus-ring-timer-color'),
  progress: document.querySelector('#focus-ring-progress-color'),
  track: document.querySelector('#focus-ring-track-color'),
  disc: document.querySelector('#focus-ring-disc-color'),
  phaseLabel: document.querySelector('#focus-ring-phase-label-color'),
  infoText: document.querySelector('#focus-ring-info-text-color'),
};
const audioTrackSelect = document.querySelector('#audio-track');
const audioVolumeInput = document.querySelector('#audio-volume');
const audioVolumeValue = document.querySelector('#audio-volume-value');
const phaseChimesEnabledInput = document.querySelector('#phase-chimes-enabled');
const phaseChimeVolumeInput = document.querySelector('#phase-chime-volume');
const phaseChimeVolumeValue = document.querySelector('#phase-chime-volume-value');
const resolutionValue = document.querySelector('#resolution-value');
const fpsValue = document.querySelector('#fps-value');

let configLoaded = false;
let renderActive = false;
let previewActive = false;
let previewReady = false;
let backgroundUploadConfig = null;
let visualPresets = [];
let typographyPresets = [];
let previewDurationSeconds = 8;

function setStatus(message) {
  statusMessage.textContent = message;
}

fields.addEventListener('input', () => {
  if (previewReady) clearPreview();
});
fields.addEventListener('change', () => {
  if (previewReady) clearPreview();
});

function showError(message = '') {
  errorMessage.textContent = message;
  errorMessage.hidden = message.length === 0;
}

function setProgress(value) {
  const boundedValue = Math.max(0, Math.min(100, Number(value) || 0));
  progress.value = boundedValue;
  progress.setAttribute('value', String(boundedValue));
  const percentage = `${Math.round(boundedValue)}%`;
  progress.textContent = percentage;
  progressPercent.textContent = percentage;
  progress.setAttribute('aria-valuenow', String(Math.round(boundedValue)));
}

function updateActionButtons() {
  const busy = renderActive || previewActive || !configLoaded;
  submitButton.disabled = busy;
  previewButton.disabled = busy;
}

function setBusy(busy) {
  renderActive = busy;
  submitButton.querySelector('span').textContent = busy
    ? 'Renderizando…'
    : progress.value > 0
      ? 'Generar otro vídeo'
      : 'Generar vídeo';
  updateActionButtons();
}

function clearPreview() {
  previewVideo.pause();
  previewVideo.removeAttribute('src');
  previewVideo.load();
  previewVideo.hidden = true;
  previewPanel.hidden = true;
  previewReady = false;
}

function renderBackgroundOptions(backgrounds, defaultBackgroundId, selectedId = null) {
  if (!Array.isArray(backgrounds) || backgrounds.length === 0) {
    throw new Error('El servidor no proporcionó fondos disponibles.');
  }

  const previousSelection = backgroundOptions
    .querySelector('input[name="backgroundId"]:checked')?.value;
  const preferredSelection = selectedId ?? previousSelection ?? defaultBackgroundId;
  backgroundOptions.replaceChildren();
  for (const background of backgrounds) {
    const previewIsAllowed = background?.previewUrl === null
      || (typeof background?.previewUrl === 'string'
        && !background.previewUrl.includes('..')
        && (background.previewUrl.startsWith('/backgrounds/')
          || /^\/api\/backgrounds\/user-[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}\/preview$/i
            .test(background.previewUrl)));
    if (typeof background?.id !== 'string'
      || typeof background.label !== 'string'
      || typeof background.description !== 'string'
      || !previewIsAllowed) {
      throw new Error('El catálogo de fondos recibido no tiene el formato esperado.');
    }

    const label = document.createElement('label');
    label.className = 'background-card';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'backgroundId';
    input.value = background.id;
    input.checked = background.id === preferredSelection;

    const content = document.createElement('span');
    content.className = 'background-card-content';
    const preview = document.createElement('span');
    preview.className = 'background-preview';
    if (background.previewUrl) {
      const image = document.createElement('img');
      image.src = background.previewUrl;
      image.alt = '';
      image.loading = 'lazy';
      preview.append(image);
    } else {
      preview.classList.add('background-preview-solid');
      preview.dataset.solidPreview = 'true';
    }

    const copy = document.createElement('span');
    copy.className = 'background-card-copy';
    const name = document.createElement('span');
    name.className = 'background-card-name';
    name.textContent = background.label;
    const description = document.createElement('span');
    description.className = 'background-card-description';
    description.textContent = background.description;
    copy.append(name, description);
    content.append(preview, copy);
    label.append(input, content);
    backgroundOptions.append(label);
  }

  const hasSelectedBackground = Array.from(
    backgroundOptions.querySelectorAll('input[name="backgroundId"]'),
  ).some((input) => input.checked);
  if (!hasSelectedBackground) {
    const defaultInput = Array.from(
      backgroundOptions.querySelectorAll('input[name="backgroundId"]'),
    ).find((input) => input.value === defaultBackgroundId);
    if (!defaultInput) {
      throw new Error('El fondo predeterminado no está disponible.');
    }
    defaultInput.checked = true;
  }
}

function renderVisualPresets(presets, defaultPresetId) {
  if (!Array.isArray(presets) || presets.length === 0) {
    throw new Error('El servidor no proporcionó presets visuales disponibles.');
  }

  visualPresets = presets;
  visualPresetOptions.replaceChildren();
  for (const preset of presets) {
    if (typeof preset?.id !== 'string'
      || !/^[a-z0-9-]+$/.test(preset.id)
      || typeof preset.label !== 'string'
      || typeof preset.description !== 'string'
      || !preset.options
      || typeof preset.options !== 'object'
      || Array.isArray(preset.options)) {
      throw new Error('El catálogo de presets visuales recibido no tiene el formato esperado.');
    }

    const label = document.createElement('label');
    label.className = 'visual-preset-card';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'visualPresetId';
    input.value = preset.id;
    input.checked = preset.id === defaultPresetId;

    const content = document.createElement('span');
    content.className = 'visual-preset-card-content';
    const preview = document.createElement('span');
    preview.className = `visual-preset-preview visual-preset-preview-${preset.id}`;
    const caption = document.createElement('span');
    caption.className = 'visual-preset-preview-label';
    caption.textContent = preset.id === 'custom' ? 'YOUR STYLE' : preset.label.toUpperCase();
    const timer = document.createElement('strong');
    timer.textContent = '25:00';
    const accent = document.createElement('span');
    accent.className = 'visual-preset-preview-accent';
    preview.append(caption, timer, accent);

    const copy = document.createElement('span');
    copy.className = 'visual-preset-card-copy';
    const name = document.createElement('span');
    name.className = 'visual-preset-name';
    name.textContent = preset.label;
    const description = document.createElement('span');
    description.className = 'visual-preset-description';
    description.textContent = preset.description;
    copy.append(name, description);
    content.append(preview, copy);
    label.append(input, content);
    visualPresetOptions.append(label);
  }

  if (!presets.some((preset) => preset.id === defaultPresetId)) {
    throw new Error('El preset visual predeterminado no está disponible.');
  }
}

function applyVisualPreset(presetId) {
  const preset = visualPresets.find((item) => item.id === presetId);
  if (!preset) {
    throw new Error('El preset visual seleccionado no está disponible.');
  }

  visualPresetOptions.querySelectorAll('input[name="visualPresetId"]').forEach((input) => {
    input.checked = input.value === presetId;
  });

  const options = preset.options;
  if (options.backgroundId) {
    const backgroundInput = Array.from(
      backgroundOptions.querySelectorAll('input[name="backgroundId"]'),
    ).find((input) => input.value === options.backgroundId);
    if (backgroundInput) backgroundInput.checked = true;
  }
  if (options.workColor) workColorInput.value = options.workColor;
  if (options.breakColor) breakColorInput.value = options.breakColor;
  if (options.animationLevelId) animationLevelSelect.value = options.animationLevelId;

  if (options.visualStyleId) {
    const styleInput = visualStyleOptions.querySelector(
      `input[name="visualStyleId"][value="${options.visualStyleId}"]`,
    );
    if (styleInput) styleInput.checked = true;
  }

  if (options.fontId) {
    primaryFontSelect.value = options.fontId;
    secondaryFontSelect.value = options.fontId;
    typographyPresetOptions.querySelectorAll('input[name="typographyPresetId"]').forEach((input) => {
      input.checked = input.value === 'custom';
    });
  }
  if (options.primaryFontWeightId) primaryFontWeightSelect.value = options.primaryFontWeightId;
  if (options.secondaryFontWeightId) secondaryFontWeightSelect.value = options.secondaryFontWeightId;
  if (options.fontWeightId) {
    primaryFontWeightSelect.value = options.fontWeightId;
    secondaryFontWeightSelect.value = options.fontWeightId;
  }
  if (options.timerSize) timerSizeInput.value = String(options.timerSize);
  if (options.timerPosition) timerPositionSelect.value = options.timerPosition;
  if (typeof options.showPhaseLabels === 'boolean') {
    showPhaseLabelsInput.checked = options.showPhaseLabels;
  }
  if (options.workLabel) workLabelInput.value = options.workLabel;
  if (options.breakLabel) breakLabelInput.value = options.breakLabel;

  if (options.focusRingColors) {
    for (const [key, color] of Object.entries(options.focusRingColors)) {
      if (focusRingColorInputs[key]) focusRingColorInputs[key].value = color;
    }
  }
  if (typeof options.focusRingDiscTransparent === 'boolean') {
    focusRingDiscTransparentInput.checked = options.focusRingDiscTransparent;
  }

  updateAppearanceOptions();
  updateVisualControls();
  updateFontPreview();
  clearPreview();
}

function renderVisualStyles(styles, defaultVisualStyleId) {
  if (!Array.isArray(styles) || styles.length === 0) {
    throw new Error('El servidor no proporcionó estilos visuales disponibles.');
  }

  visualStyleOptions.replaceChildren();
  for (const style of styles) {
    if (typeof style?.id !== 'string'
      || !/^[a-z0-9-]+$/.test(style.id)
      || typeof style.label !== 'string'
      || typeof style.description !== 'string'
      || typeof style.supportsTimerPosition !== 'boolean') {
      throw new Error('El catálogo de estilos visuales recibido no tiene el formato esperado.');
    }

    const label = document.createElement('label');
    label.className = 'visual-style-card';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'visualStyleId';
    input.value = style.id;
    input.checked = style.id === defaultVisualStyleId;
    input.dataset.supportsTimerPosition = String(style.supportsTimerPosition);

    const content = document.createElement('span');
    content.className = 'visual-style-card-content';
    const preview = document.createElement('span');
    preview.className = `style-preview style-preview-${style.id}`;
    if (style.id === 'focus-ring') {
      const ring = document.createElement('span');
      ring.className = 'style-preview-ring';
      const timer = document.createElement('strong');
      timer.textContent = '25:00';
      const label = document.createElement('span');
      label.textContent = 'FOCUS';
      ring.append(timer, label);

      const summary = document.createElement('span');
      summary.className = 'style-preview-focus-copy';
      const heading = document.createElement('strong');
      heading.textContent = 'POMODORO';
      const durations = document.createElement('span');
      durations.textContent = '25 / 5';
      summary.append(heading, durations);
      preview.append(ring, summary);
    } else if (style.id === 'horizon') {
      const previewLabel = document.createElement('span');
      previewLabel.className = 'style-preview-label';
      previewLabel.textContent = 'WORK · POMODORO STUDIO';
      const previewTimer = document.createElement('strong');
      previewTimer.className = 'style-preview-timer';
      previewTimer.textContent = '25:00';
      const progress = document.createElement('span');
      progress.className = 'style-preview-horizon-progress';
      const caption = document.createElement('span');
      caption.className = 'style-preview-horizon-caption';
      caption.textContent = 'Enfoque · Claridad mental';
      preview.append(previewLabel, previewTimer, progress, caption);
    } else {
      const previewLabel = document.createElement('span');
      previewLabel.className = 'style-preview-label';
      previewLabel.textContent = 'WORK';
      const previewTimer = document.createElement('strong');
      previewTimer.className = 'style-preview-timer';
      previewTimer.textContent = '25:00';
      preview.append(previewLabel, previewTimer);
    }

    const copy = document.createElement('span');
    copy.className = 'visual-style-card-copy';
    const name = document.createElement('span');
    name.className = 'visual-style-name';
    name.textContent = style.label;
    const description = document.createElement('span');
    description.className = 'visual-style-description';
    description.textContent = style.description;
    copy.append(name, description);
    content.append(preview, copy);
    label.append(input, content);
    visualStyleOptions.append(label);
  }

  const hasDefaultStyle = Array.from(
    visualStyleOptions.querySelectorAll('input[name="visualStyleId"]'),
  ).some((input) => input.value === defaultVisualStyleId);
  if (!hasDefaultStyle) {
    throw new Error('El estilo visual predeterminado no está disponible.');
  }
}

const FONT_PREVIEW_FAMILIES = Object.freeze({
  sans: '"DejaVu Sans", sans-serif',
  serif: '"DejaVu Serif", serif',
  mono: '"DejaVu Sans Mono", monospace',
  manrope: '"Manrope", sans-serif',
  montserrat: '"Montserrat", sans-serif',
  lora: '"Lora", serif',
  'roboto-mono': '"Roboto Mono", monospace',
});

function updateFontPreview() {
  const primaryId = primaryFontSelect.value;
  const secondaryId = secondaryFontSelect.value;
  const primaryFamily = FONT_PREVIEW_FAMILIES[primaryId];
  const secondaryFamily = FONT_PREVIEW_FAMILIES[secondaryId];
  const primaryWeight = primaryFontWeightSelect.value === 'bold' ? '700' : primaryFontWeightSelect.value === 'medium' ? '500' : '400';
  const secondaryWeight = secondaryFontWeightSelect.value === 'bold' ? '700' : secondaryFontWeightSelect.value === 'medium' ? '500' : '400';
  if (!primaryFamily || !secondaryFamily) return;
  fontPreview.replaceChildren();
  const timer = document.createElement('strong');
  timer.textContent = '25:00';
  timer.style.fontFamily = primaryFamily;
  timer.style.fontWeight = primaryWeight;
  const label = document.createElement('span');
  label.textContent = 'WORK · FOCUS SESSION';
  label.style.fontFamily = secondaryFamily;
  label.style.fontWeight = secondaryWeight;
  const details = document.createElement('small');
  details.textContent = `Principal: ${primaryFontSelect.selectedOptions[0]?.textContent ?? ''} · Secundaria: ${secondaryFontSelect.selectedOptions[0]?.textContent ?? ''} · Pesos: ${primaryFontWeightSelect.selectedOptions[0]?.textContent ?? ''} / ${secondaryFontWeightSelect.selectedOptions[0]?.textContent ?? ''}`;
  fontPreview.append(timer, label, details);
}

function renderTypographyPresets(presets, defaultPresetId) {
  if (!Array.isArray(presets) || presets.length === 0) {
    throw new Error('El servidor no proporcionó presets tipográficos disponibles.');
  }
  typographyPresets = presets;
  typographyPresetOptions.replaceChildren();
  for (const preset of presets) {
    if (typeof preset?.id !== 'string' || !/^[a-z0-9-]+$/.test(preset.id)
      || typeof preset.label !== 'string' || typeof preset.description !== 'string'
      || !preset.options || typeof preset.options !== 'object' || Array.isArray(preset.options)) {
      throw new Error('El catálogo de presets tipográficos recibido no tiene el formato esperado.');
    }
    const card = document.createElement('label');
    card.className = 'typography-preset-card';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'typographyPresetId';
    input.value = preset.id;
    input.checked = preset.id === defaultPresetId;
    const content = document.createElement('span');
    content.className = 'typography-preset-card-content';
    const title = document.createElement('strong');
    title.textContent = preset.label;
    const sample = document.createElement('span');
    sample.className = `typography-preset-sample typography-preset-sample-${preset.id}`;
    sample.textContent = '25:00';
    const presetWeight = preset.options.primaryFontWeightId ?? 'regular';
    sample.style.fontWeight = presetWeight === 'bold' ? '700' : presetWeight === 'medium' ? '500' : '400';
    const description = document.createElement('small');
    description.textContent = preset.id === 'custom'
      ? 'Tu combinación'
      : `${preset.description} · ${presetWeight[0].toUpperCase()}${presetWeight.slice(1)} / ${(preset.options.secondaryFontWeightId ?? 'regular')[0].toUpperCase()}${(preset.options.secondaryFontWeightId ?? 'regular').slice(1)}`;
    content.append(title, sample, description);
    card.append(input, content);
    typographyPresetOptions.append(card);
  }
  if (!presets.some((preset) => preset.id === defaultPresetId)) {
    throw new Error('El preset tipográfico predeterminado no está disponible.');
  }
}

function applyTypographyPreset(presetId) {
  const preset = typographyPresets.find((item) => item.id === presetId);
  if (!preset) {
    throw new Error('El preset tipográfico seleccionado no está disponible.');
  }
  typographyPresetOptions.querySelectorAll('input[name="typographyPresetId"]').forEach((input) => {
    input.checked = input.value === presetId;
  });
  if (preset.options.primaryFontId) {
    primaryFontSelect.value = preset.options.primaryFontId;
  }
  if (preset.options.secondaryFontId) {
    secondaryFontSelect.value = preset.options.secondaryFontId;
  }
  if (preset.options.primaryFontWeightId) primaryFontWeightSelect.value = preset.options.primaryFontWeightId;
  if (preset.options.secondaryFontWeightId) secondaryFontWeightSelect.value = preset.options.secondaryFontWeightId;
  updateFontPreview();
  clearPreview();
}

function renderSelectOptions(select, options, defaultId, errorMessage) {
  if (!Array.isArray(options) || options.length === 0) {
    throw new Error(errorMessage);
  }

  select.replaceChildren();
  for (const optionData of options) {
    if (typeof optionData?.id !== 'string'
      || !/^[a-z0-9-]+$/.test(optionData.id)
      || typeof optionData.label !== 'string') {
      throw new Error(errorMessage);
    }
    const option = document.createElement('option');
    option.value = optionData.id;
    option.textContent = optionData.label;
    select.append(option);
  }

  select.value = defaultId;
  if (select.value !== defaultId) {
    throw new Error(errorMessage);
  }
}

function updateAppearanceOptions() {
  const selectedBackground = backgroundOptions.querySelector('input[name="backgroundId"]:checked');
  colorOptions.hidden = selectedBackground?.value !== 'solid';

  const solidPreview = backgroundOptions.querySelector('[data-solid-preview]');
  if (solidPreview) {
    solidPreview.style.background = `linear-gradient(90deg, ${workColorInput.value} 0 50%, ${breakColorInput.value} 50% 100%)`;
  }
}

function updateVisualControls() {
  timerSizeValue.textContent = `${timerSizeInput.value}%`;
  const showLabels = showPhaseLabelsInput.checked;
  const selectedStyle = visualStyleOptions
    .querySelector('input[name="visualStyleId"]:checked');
  timerPositionField.hidden = selectedStyle?.dataset.supportsTimerPosition !== 'true';
  focusRingColorsPanel.hidden = selectedStyle?.value !== 'focus-ring';
  focusRingColorInputs.disc.disabled = focusRingDiscTransparentInput.checked;
  phaseLabelFields.hidden = !showLabels;
  workLabelInput.disabled = !showLabels;
  breakLabelInput.disabled = !showLabels;
}

function renderAudioTracks(audioTracks, defaultAudioTrackId) {
  if (!Array.isArray(audioTracks) || audioTracks.length === 0) {
    throw new Error('El servidor no proporcionó pistas de audio disponibles.');
  }

  audioTrackSelect.replaceChildren();
  for (const track of audioTracks) {
    if (typeof track?.id !== 'string'
      || typeof track.label !== 'string'
      || typeof track.description !== 'string') {
      throw new Error('El catálogo de audio recibido no tiene el formato esperado.');
    }

    const option = document.createElement('option');
    option.value = track.id;
    option.textContent = track.label;
    option.title = track.description;
    audioTrackSelect.append(option);
  }

  audioTrackSelect.value = defaultAudioTrackId;
  if (audioTrackSelect.value !== defaultAudioTrackId) {
    throw new Error('La pista de audio predeterminada no está disponible.');
  }
}

function updateAudioControls() {
  audioVolumeInput.disabled = audioTrackSelect.value === 'none';
  audioVolumeValue.textContent = `${audioVolumeInput.value}%`;
}

function updatePhaseChimeControls() {
  phaseChimeVolumeInput.disabled = !phaseChimesEnabledInput.checked;
  phaseChimeVolumeValue.textContent = `${phaseChimeVolumeInput.value}%`;
}

function responseError(status, payload) {
  const detail = typeof payload?.error === 'string' ? payload.error : '';
  let message;
  if (status === 400) {
    message = detail ? `Revisa los parámetros: ${detail}` : 'Los parámetros no son válidos.';
  } else if (status === 403) {
    message = 'La solicitud no procede del origen local permitido.';
  } else if (status === 409 && /custom backgrounds/i.test(detail)) {
    message = 'Has alcanzado el límite de fondos guardados.';
  } else if (status === 409) {
    message = 'Ya hay un render en curso. Espera a que termine antes de iniciar otro.';
  } else if (status >= 500) {
    message = 'El servidor tuvo un problema al procesar la solicitud.';
  } else {
    message = detail || `La solicitud falló (${status}).`;
  }

  const error = new Error(message);
  error.status = status;
  return error;
}

async function requestJson(url, options) {
  const response = await fetch(url, options);
  let payload;
  try {
    payload = await response.json();
  } catch {
    const error = new Error(`El servidor devolvió una respuesta no válida (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  if (!response.ok) {
    throw responseError(response.status, payload);
  }
  return payload;
}

async function loadConfig() {
  try {
    const config = await requestJson('/api/config');
    const requiredNumbers = [
      'workSeconds',
      'breakSeconds',
      'width',
      'height',
      'fps',
      'defaultCycleCount',
      'maxCycleCount',
      'previewDurationSeconds',
    ];
    if (requiredNumbers.some((key) => !Number.isInteger(config[key]))
      || config.maxCycleCount < 1
      || config.maxCycleCount > 12
      || config.previewDurationSeconds < 1
      || config.defaultCycleCount < 1
      || config.defaultCycleCount > config.maxCycleCount
      || typeof config.workColor !== 'string'
      || typeof config.breakColor !== 'string'
      || typeof config.defaultBackgroundId !== 'string'
      || !Array.isArray(config.backgrounds)
      || !config.customBackgroundUpload
      || !Number.isInteger(config.customBackgroundUpload.maxBytes)
      || !Number.isInteger(config.customBackgroundUpload.maxCount)
      || !Array.isArray(config.customBackgroundUpload.allowedTypes)
      || typeof config.defaultAudioTrackId !== 'string'
      || !Number.isFinite(config.defaultAudioVolume)
      || config.defaultAudioVolume < 0
      || config.defaultAudioVolume > 1
      || !Array.isArray(config.audioTracks)
      || typeof config.defaultPhaseChimesEnabled !== 'boolean'
      || !Number.isFinite(config.defaultPhaseChimeVolume)
      || config.defaultPhaseChimeVolume < 0
      || config.defaultPhaseChimeVolume > 1
      || typeof config.defaultAnimationLevelId !== 'string'
      || !Array.isArray(config.animationLevels)
      || typeof config.defaultVisualStyleId !== 'string'
      || !Array.isArray(config.visualStyles)
      || !Array.isArray(config.visualPresets)
      || typeof config.defaultTypographyPresetId !== 'string'
      || !Array.isArray(config.typographyPresets)
      || typeof config.defaultFontId !== 'string'
      || typeof config.defaultSecondaryFontId !== 'string'
      || typeof config.defaultFontWeightId !== 'string'
      || !Array.isArray(config.fontWeights)
      || !Array.isArray(config.fonts)
      || !Array.isArray(config.timerPositions)
      || !Number.isInteger(config.minTimerSize)
      || !Number.isInteger(config.maxTimerSize)
      || !Number.isInteger(config.defaultTimerSize)
      || config.minTimerSize < 70
      || config.maxTimerSize > 150
      || config.minTimerSize > config.maxTimerSize
      || config.defaultTimerSize < config.minTimerSize
      || config.defaultTimerSize > config.maxTimerSize
      || typeof config.defaultTimerPosition !== 'string'
      || typeof config.defaultShowPhaseLabels !== 'boolean'
      || typeof config.defaultFocusRingDiscTransparent !== 'boolean'
      || !config.defaultFocusRingColors
      || ['timer', 'progress', 'track', 'disc', 'phaseLabel', 'infoText']
        .some((key) => typeof config.defaultFocusRingColors[key] !== 'string'
          || !/^#[\da-fA-F]{6}$/.test(config.defaultFocusRingColors[key]))
      || typeof config.defaultWorkLabel !== 'string'
      || typeof config.defaultBreakLabel !== 'string') {
      throw new Error('La configuración recibida no tiene el formato esperado.');
    }

    backgroundUploadConfig = config.customBackgroundUpload;
    previewDurationSeconds = config.previewDurationSeconds;
    previewButton.textContent = `Vista previa breve (${previewDurationSeconds} s)`;
    renderBackgroundOptions(config.backgrounds, config.defaultBackgroundId);
    renderSelectOptions(
      animationLevelSelect,
      config.animationLevels,
      config.defaultAnimationLevelId,
      'El catálogo de animaciones recibido no tiene el formato esperado.',
    );
    renderVisualStyles(config.visualStyles, config.defaultVisualStyleId);
    renderVisualPresets(config.visualPresets, 'custom');
    renderTypographyPresets(config.typographyPresets, config.defaultTypographyPresetId);
    renderSelectOptions(primaryFontSelect, config.fonts, config.defaultFontId,
      'El catálogo de tipografías principales recibido no tiene el formato esperado.');
    renderSelectOptions(secondaryFontSelect, config.fonts, config.defaultSecondaryFontId,
      'El catálogo de tipografías secundarias recibido no tiene el formato esperado.');
    renderSelectOptions(primaryFontWeightSelect, config.fontWeights, config.defaultFontWeightId,
      'El catálogo de pesos tipográficos principales recibido no tiene el formato esperado.');
    renderSelectOptions(secondaryFontWeightSelect, config.fontWeights, config.defaultFontWeightId,
      'El catálogo de pesos tipográficos secundarios recibido no tiene el formato esperado.');
    updateFontPreview();
    renderSelectOptions(
      timerPositionSelect,
      config.timerPositions,
      config.defaultTimerPosition,
      'El catálogo de posiciones recibido no tiene el formato esperado.',
    );
    renderAudioTracks(config.audioTracks, config.defaultAudioTrackId);
    workMinutesInput.value = String(config.workSeconds / 60);
    breakMinutesInput.value = String(config.breakSeconds / 60);
    cycleCountInput.min = '1';
    cycleCountInput.max = String(config.maxCycleCount);
    cycleCountInput.value = String(config.defaultCycleCount);
    workColorInput.value = config.workColor;
    breakColorInput.value = config.breakColor;
    timerSizeInput.min = String(config.minTimerSize);
    timerSizeInput.max = String(config.maxTimerSize);
    timerSizeInput.value = String(config.defaultTimerSize);
    showPhaseLabelsInput.checked = config.defaultShowPhaseLabels;
    for (const [key, input] of Object.entries(focusRingColorInputs)) {
      input.value = config.defaultFocusRingColors[key];
    }
    focusRingDiscTransparentInput.checked = config.defaultFocusRingDiscTransparent;
    workLabelInput.value = config.defaultWorkLabel;
    breakLabelInput.value = config.defaultBreakLabel;
    audioVolumeInput.value = String(Math.round(config.defaultAudioVolume * 100));
    phaseChimesEnabledInput.checked = config.defaultPhaseChimesEnabled;
    phaseChimeVolumeInput.value = String(Math.round(config.defaultPhaseChimeVolume * 100));
    updateAppearanceOptions();
    updateVisualControls();
    updateAudioControls();
    updatePhaseChimeControls();
    resolutionValue.textContent = `${config.width} × ${config.height}`;
    fpsValue.textContent = `${config.fps} FPS`;
    fields.disabled = false;
    configLoaded = true;
    loadMessage.textContent = 'Configuración cargada desde el servidor local.';
    setStatus('Ajusta los tiempos y el fondo para preparar tu vídeo.');
    setBusy(false);
  } catch (error) {
    loadMessage.textContent = 'No se pudo cargar la configuración del servidor.';
    showError(error.message);
    setStatus('Comprueba que el servidor esté iniciado e inténtalo de nuevo.');
  }
}

visualPresetOptions.addEventListener('change', (event) => {
  if (event.target.matches('input[name="visualPresetId"]')) {
    applyVisualPreset(event.target.value);
  }
});
backgroundOptions.addEventListener('change', updateAppearanceOptions);
backgroundUploadButton.addEventListener('click', async () => {
  const file = backgroundFileInput.files?.[0];
  if (!file) {
    backgroundUploadStatus.textContent = 'Selecciona primero una imagen.';
    return;
  }
  if (!backgroundUploadConfig?.allowedTypes.includes(file.type)) {
    backgroundUploadStatus.textContent = 'Elige una imagen JPEG, PNG o WebP.';
    return;
  }
  if (file.size === 0 || file.size > backgroundUploadConfig.maxBytes) {
    backgroundUploadStatus.textContent = 'La imagen debe ocupar entre 1 byte y 10 MB.';
    return;
  }
  const savedBackgroundCount = Array.from(
    backgroundOptions.querySelectorAll('input[name="backgroundId"]'),
  ).filter((input) => input.value.startsWith('user-')).length;
  if (savedBackgroundCount >= backgroundUploadConfig.maxCount) {
    backgroundUploadStatus.textContent = 'Has alcanzado el límite de fondos guardados.';
    return;
  }
  if (!backgroundNameInput.value.trim()) {
    backgroundUploadStatus.textContent = 'Escribe un nombre para el fondo.';
    backgroundNameInput.focus();
    return;
  }

  backgroundUploadButton.disabled = true;
  backgroundUploadStatus.textContent = 'Validando y guardando la imagen…';
  try {
    const background = await requestJson(
      `/api/backgrounds?label=${encodeURIComponent(backgroundNameInput.value)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': file.type },
        body: file,
      },
    );
    if (typeof background?.id !== 'string'
      || !/^user-[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i
        .test(background.id)) {
      throw new Error('El servidor no devolvió un identificador de fondo válido.');
    }
    const config = await requestJson('/api/config');
    renderBackgroundOptions(config.backgrounds, config.defaultBackgroundId, background.id);
    updateAppearanceOptions();
    clearPreview();
    backgroundFileInput.value = '';
    backgroundNameInput.value = '';
    backgroundUploadStatus.textContent = 'Fondo guardado y seleccionado.';
  } catch (error) {
    backgroundUploadStatus.textContent = `No se pudo guardar el fondo: ${error.message}`;
  } finally {
    backgroundUploadButton.disabled = false;
  }
});
primaryFontSelect.addEventListener('change', updateFontPreview);
secondaryFontSelect.addEventListener('change', updateFontPreview);
for (const select of [primaryFontWeightSelect, secondaryFontWeightSelect]) {
  select.addEventListener('change', () => {
    updateFontPreview();
    clearPreview();
  });
}
typographyPresetOptions.addEventListener('change', (event) => {
  if (event.target.matches('input[name="typographyPresetId"]')) {
    applyTypographyPreset(event.target.value);
  }
});
visualStyleOptions.addEventListener('change', () => {
  updateAppearanceOptions();
  updateVisualControls();
});
focusRingDiscTransparentInput.addEventListener('change', updateVisualControls);
workColorInput.addEventListener('input', updateAppearanceOptions);
breakColorInput.addEventListener('input', updateAppearanceOptions);
timerSizeInput.addEventListener('input', updateVisualControls);
showPhaseLabelsInput.addEventListener('change', updateVisualControls);
audioTrackSelect.addEventListener('change', updateAudioControls);
audioVolumeInput.addEventListener('input', updateAudioControls);
phaseChimesEnabledInput.addEventListener('change', updatePhaseChimeControls);
phaseChimeVolumeInput.addEventListener('input', updatePhaseChimeControls);

function updateRunningStatus(job) {
  const phase = job.phase === 'break' ? 'Descanso' : 'Trabajo';
  const elapsed = Math.max(0, Math.floor(Number(job.elapsedSeconds) || 0));
  const total = Math.max(0, Math.floor(Number(job.totalSeconds) || 0));
  const stage = job.stage === 'cycle'
    ? 'Preparando el ciclo base · '
    : job.stage === 'assembly'
      ? 'Ensamblando ciclos · '
      : job.stage === 'thumbnail'
        ? 'Generando miniatura de YouTube · '
        : '';
  const cycle = Number.isInteger(job.cycleIndex) && Number.isInteger(job.cycleCount)
    ? `Ciclo ${job.cycleIndex} de ${job.cycleCount} · `
    : '';
  setStatus(`Renderizando · ${stage}${cycle}${phase} · ${elapsed} / ${total} segundos`);
}

async function pollRender(jobId) {
  try {
    const job = await requestJson(`/api/renders/${encodeURIComponent(jobId)}`);
    setProgress(job.progressPercent);

    if (job.status === 'completed') {
      const expectedVideoUrl = `/api/renders/${encodeURIComponent(jobId)}/file`;
      const expectedThumbnailUrl = `/api/renders/${encodeURIComponent(jobId)}/thumbnail`;
      if (job.downloadUrl !== expectedVideoUrl) {
        setBusy(false);
        setStatus('El vídeo terminó, pero no se recibió un enlace de descarga válido.');
        return;
      }
      setProgress(100);
      downloadLink.href = job.downloadUrl;
      downloadLink.hidden = false;
      if (job.thumbnailUrl === expectedThumbnailUrl) {
        thumbnailLink.href = job.thumbnailUrl;
        thumbnailLink.hidden = false;
        setStatus('Vídeo y miniatura listos para descargar.');
      } else {
        thumbnailLink.hidden = true;
        setStatus('Vídeo listo. No se pudo generar la miniatura.');
        if (job.thumbnailError) showError(job.thumbnailError);
      }
      setBusy(false);
      return;
    }

    if (job.status === 'failed') {
      setStatus('No se pudo completar el render.');
      showError(job.error || 'El servidor informó de un error al generar el vídeo.');
      setBusy(false);
      return;
    }

    if (job.status !== 'running') {
      setStatus('El servidor devolvió un estado de render desconocido.');
      showError('No se pudo interpretar el estado del trabajo.');
      setBusy(false);
      return;
    }

    updateRunningStatus(job);
    setTimeout(() => pollRender(jobId), 1000);
  } catch (error) {
    if (error.status) {
      setStatus('Se interrumpió el seguimiento del render.');
      showError(error.message);
      setBusy(false);
      return;
    }
    showError(`No se pudo consultar el progreso. Se reintentará: ${error.message}`);
    setStatus('Conexión interrumpida; intentando reconectar…');
    setTimeout(() => pollRender(jobId), 2000);
  }
}

function buildRenderPayload() {
  const visualStyleId = visualStyleOptions
    .querySelector('input[name="visualStyleId"]:checked')?.value;
  const payload = {
    visualPresetId: visualPresetOptions.querySelector('input[name="visualPresetId"]:checked')?.value ?? 'custom',
    typographyPresetId: typographyPresetOptions.querySelector('input[name="typographyPresetId"]:checked')?.value ?? 'custom',
    workSeconds: Number(workMinutesInput.value) * 60,
    breakSeconds: Number(breakMinutesInput.value) * 60,
    cycleCount: Number(cycleCountInput.value),
    backgroundId: backgroundOptions.querySelector('input[name="backgroundId"]:checked')?.value,
    animationLevelId: animationLevelSelect.value,
    visualStyleId,
    timerSize: Number(timerSizeInput.value),
    timerPosition: timerPositionSelect.value,
    primaryFontId: primaryFontSelect.value,
    secondaryFontId: secondaryFontSelect.value,
    primaryFontWeightId: primaryFontWeightSelect.value,
    secondaryFontWeightId: secondaryFontWeightSelect.value,
    showPhaseLabels: showPhaseLabelsInput.checked,
    audioTrackId: audioTrackSelect.value,
    phaseChimesEnabled: phaseChimesEnabledInput.checked,
    phaseChimeVolume: Number(phaseChimeVolumeInput.value) / 100,
  };
  if (visualStyleId === 'focus-ring') {
    payload.focusRingColors = Object.fromEntries(
      Object.entries(focusRingColorInputs).map(([key, input]) => [key, input.value]),
    );
    payload.focusRingDiscTransparent = focusRingDiscTransparentInput.checked;
  }
  if (payload.backgroundId === 'solid') {
    payload.workColor = workColorInput.value;
    payload.breakColor = breakColorInput.value;
  }
  if (payload.audioTrackId !== 'none') {
    payload.audioVolume = Number(audioVolumeInput.value) / 100;
  }
  if (payload.showPhaseLabels) {
    payload.workLabel = workLabelInput.value;
    payload.breakLabel = breakLabelInput.value;
  }
  if (!Number.isSafeInteger(payload.workSeconds)
    || !Number.isSafeInteger(payload.breakSeconds)
    || !Number.isSafeInteger(payload.cycleCount)) {
    showError('Los tiempos y el número de ciclos deben ser enteros válidos.');
    return null;
  }
  return payload;
}

function finishPreview() {
  previewActive = false;
  fields.disabled = false;
  updateActionButtons();
}

async function pollPreview(previewId) {
  try {
    const preview = await requestJson(`/api/previews/${encodeURIComponent(previewId)}`);
    if (preview.status === 'completed') {
      const expectedUrl = `/api/previews/${encodeURIComponent(previewId)}/file`;
      if (preview.downloadUrl !== expectedUrl) {
        throw new Error('El servidor no devolvió un enlace de preview válido.');
      }
      previewVideo.src = expectedUrl;
      previewVideo.hidden = false;
      previewVideo.load();
      previewStatus.textContent = 'Vista previa lista. Pulsa reproducir para ver y oír la muestra.';
      previewReady = true;
      finishPreview();
      return;
    }
    if (preview.status === 'failed') {
      previewStatus.textContent = 'No se pudo generar la vista previa.';
      showError(preview.error || 'El servidor informó de un error al generar el preview.');
      finishPreview();
      return;
    }
    if (preview.status !== 'running') {
      previewStatus.textContent = 'El servidor devolvió un estado de preview desconocido.';
      finishPreview();
      return;
    }

    previewStatus.textContent = `Preparando la vista previa… ${Math.round(preview.progressPercent)}%`;
    setTimeout(() => pollPreview(previewId), 400);
  } catch (error) {
    if (error.status) {
      previewStatus.textContent = 'Se interrumpió la generación de la vista previa.';
      showError(error.message);
      finishPreview();
      return;
    }
    previewStatus.textContent = `Conexión interrumpida; reintentando… ${error.message}`;
    setTimeout(() => pollPreview(previewId), 1000);
  }
}

previewButton.addEventListener('click', async () => {
  if (renderActive || previewActive || !configLoaded || !form.reportValidity()) {
    return;
  }
  const payload = buildRenderPayload();
  if (!payload) return;

  showError();
  clearPreview();
  previewPanel.hidden = false;
  previewStatus.textContent = 'Generando un clip corto en el servidor local…';
  previewActive = true;
  fields.disabled = true;
  updateActionButtons();
  try {
    const preview = await requestJson('/api/previews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (typeof preview.id !== 'string') {
      throw new Error('El servidor no devolvió el identificador de preview.');
    }
    previewStatus.textContent = 'Preparando trabajo y descanso…';
    await pollPreview(preview.id);
  } catch (error) {
    previewStatus.textContent = 'No se pudo iniciar la vista previa.';
    showError(error.message);
    finishPreview();
  }
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (renderActive || previewActive || !configLoaded || !form.reportValidity()) {
    return;
  }
  const payload = buildRenderPayload();
  if (!payload) return;

  showError();
  downloadLink.hidden = true;
  thumbnailLink.hidden = true;
  setProgress(0);
  setStatus('Enviando la solicitud al servidor local…');
  setBusy(true);

  try {
    const job = await requestJson('/api/renders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (typeof job.id !== 'string') {
      throw new Error('El servidor no devolvió el identificador del render.');
    }
    setStatus('Render iniciado. Consultando el progreso…');
    await pollRender(job.id);
  } catch (error) {
    setStatus('No se pudo iniciar el render.');
    showError(error.message);
    setBusy(false);
  }
});

loadConfig();
