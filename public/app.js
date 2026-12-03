const form = document.querySelector('#render-form');
const fields = document.querySelector('#render-fields');
const submitButton = document.querySelector('#submit-button');
const loadMessage = document.querySelector('#load-message');
const statusMessage = document.querySelector('#status-message');
const errorMessage = document.querySelector('#error-message');
const progress = document.querySelector('#render-progress');
const progressPercent = document.querySelector('#progress-percent');
const downloadLink = document.querySelector('#download-link');
const workMinutesInput = document.querySelector('#work-minutes');
const breakMinutesInput = document.querySelector('#break-minutes');
const cycleCountInput = document.querySelector('#cycle-count');
const workColorInput = document.querySelector('#work-color');
const breakColorInput = document.querySelector('#break-color');
const backgroundSection = document.querySelector('#background-section');
const backgroundOptions = document.querySelector('#background-options');
const colorOptions = document.querySelector('#color-options');
const animationLevelSelect = document.querySelector('#animation-level');
const visualStyleOptions = document.querySelector('#visual-style-options');
const fontSelect = document.querySelector('#font-id');
const timerPositionSelect = document.querySelector('#timer-position');
const timerPositionField = document.querySelector('#timer-position-field');
const timerSizeInput = document.querySelector('#timer-size');
const timerSizeValue = document.querySelector('#timer-size-value');
const showPhaseLabelsInput = document.querySelector('#show-phase-labels');
const phaseLabelFields = document.querySelector('#phase-label-fields');
const workLabelInput = document.querySelector('#work-label');
const breakLabelInput = document.querySelector('#break-label');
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

function setStatus(message) {
  statusMessage.textContent = message;
}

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

function setBusy(busy) {
  renderActive = busy;
  submitButton.disabled = busy || !configLoaded;
  submitButton.querySelector('span').textContent = busy
    ? 'Renderizando…'
    : progress.value > 0
      ? 'Generar otro vídeo'
      : 'Generar vídeo';
}

function renderBackgroundOptions(backgrounds, defaultBackgroundId) {
  if (!Array.isArray(backgrounds) || backgrounds.length === 0) {
    throw new Error('El servidor no proporcionó fondos disponibles.');
  }

  backgroundOptions.replaceChildren();
  for (const background of backgrounds) {
    if (typeof background?.id !== 'string'
      || typeof background.label !== 'string'
      || typeof background.description !== 'string'
      || (background.previewUrl !== null
        && (typeof background.previewUrl !== 'string'
          || !background.previewUrl.startsWith('/backgrounds/')
          || background.previewUrl.includes('..')))) {
      throw new Error('El catálogo de fondos recibido no tiene el formato esperado.');
    }

    const label = document.createElement('label');
    label.className = 'background-card';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'backgroundId';
    input.value = background.id;
    input.checked = background.id === defaultBackgroundId;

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

  const hasDefaultBackground = Array.from(
    backgroundOptions.querySelectorAll('input[name="backgroundId"]'),
  ).some((input) => input.value === defaultBackgroundId);
  if (!hasDefaultBackground) {
    throw new Error('El fondo predeterminado no está disponible.');
  }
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
      || typeof style.description !== 'string') {
      throw new Error('El catálogo de estilos visuales recibido no tiene el formato esperado.');
    }

    const label = document.createElement('label');
    label.className = 'visual-style-card';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'visualStyleId';
    input.value = style.id;
    input.checked = style.id === defaultVisualStyleId;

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
  const progressRingSelected = visualStyleOptions
    .querySelector('input[name="visualStyleId"]:checked')?.value === 'focus-ring';
  backgroundSection.hidden = progressRingSelected;
  colorOptions.hidden = progressRingSelected || selectedBackground?.value !== 'solid';

  const solidPreview = backgroundOptions.querySelector('[data-solid-preview]');
  if (solidPreview) {
    solidPreview.style.background = `linear-gradient(90deg, ${workColorInput.value} 0 50%, ${breakColorInput.value} 50% 100%)`;
  }
}

function updateVisualControls() {
  timerSizeValue.textContent = `${timerSizeInput.value}%`;
  const showLabels = showPhaseLabelsInput.checked;
  const progressRingSelected = visualStyleOptions
    .querySelector('input[name="visualStyleId"]:checked')?.value === 'focus-ring';
  timerPositionField.hidden = progressRingSelected;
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
    ];
    if (requiredNumbers.some((key) => !Number.isInteger(config[key]))
      || config.maxCycleCount < 1
      || config.maxCycleCount > 12
      || config.defaultCycleCount < 1
      || config.defaultCycleCount > config.maxCycleCount
      || typeof config.workColor !== 'string'
      || typeof config.breakColor !== 'string'
      || typeof config.defaultBackgroundId !== 'string'
      || !Array.isArray(config.backgrounds)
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
      || typeof config.defaultFontId !== 'string'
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
      || typeof config.defaultWorkLabel !== 'string'
      || typeof config.defaultBreakLabel !== 'string') {
      throw new Error('La configuración recibida no tiene el formato esperado.');
    }

    renderBackgroundOptions(config.backgrounds, config.defaultBackgroundId);
    renderSelectOptions(
      animationLevelSelect,
      config.animationLevels,
      config.defaultAnimationLevelId,
      'El catálogo de animaciones recibido no tiene el formato esperado.',
    );
    renderVisualStyles(config.visualStyles, config.defaultVisualStyleId);
    renderSelectOptions(
      fontSelect,
      config.fonts,
      config.defaultFontId,
      'El catálogo de tipografías recibido no tiene el formato esperado.',
    );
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

backgroundOptions.addEventListener('change', updateAppearanceOptions);
visualStyleOptions.addEventListener('change', () => {
  updateAppearanceOptions();
  updateVisualControls();
});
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
      if (typeof job.downloadUrl !== 'string'
        || !job.downloadUrl.startsWith(`/api/renders/${encodeURIComponent(jobId)}/file`)) {
        setBusy(false);
        setStatus('El vídeo terminó, pero no se recibió un enlace de descarga válido.');
        return;
      }
      setProgress(100);
      setStatus('Vídeo listo para descargar.');
      downloadLink.href = job.downloadUrl;
      downloadLink.hidden = false;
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

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (renderActive || !configLoaded || !form.reportValidity()) {
    return;
  }

  const payload = {
    workSeconds: Number(workMinutesInput.value) * 60,
    breakSeconds: Number(breakMinutesInput.value) * 60,
    cycleCount: Number(cycleCountInput.value),
    backgroundId: backgroundOptions.querySelector('input[name="backgroundId"]:checked')?.value,
    animationLevelId: animationLevelSelect.value,
    visualStyleId: visualStyleOptions.querySelector('input[name="visualStyleId"]:checked')?.value,
    timerSize: Number(timerSizeInput.value),
    timerPosition: timerPositionSelect.value,
    fontId: fontSelect.value,
    showPhaseLabels: showPhaseLabelsInput.checked,
    audioTrackId: audioTrackSelect.value,
    phaseChimesEnabled: phaseChimesEnabledInput.checked,
    phaseChimeVolume: Number(phaseChimeVolumeInput.value) / 100,
  };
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
    return;
  }

  showError();
  downloadLink.hidden = true;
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
