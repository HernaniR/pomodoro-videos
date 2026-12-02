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
const workColorInput = document.querySelector('#work-color');
const breakColorInput = document.querySelector('#break-color');
const backgroundOptions = document.querySelector('#background-options');
const colorOptions = document.querySelector('#color-options');
const audioTrackSelect = document.querySelector('#audio-track');
const audioVolumeInput = document.querySelector('#audio-volume');
const audioVolumeValue = document.querySelector('#audio-volume-value');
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

function updateAppearanceOptions() {
  const selectedBackground = backgroundOptions.querySelector('input[name="backgroundId"]:checked');
  colorOptions.hidden = selectedBackground?.value !== 'solid';

  const solidPreview = backgroundOptions.querySelector('[data-solid-preview]');
  if (solidPreview) {
    solidPreview.style.background = `linear-gradient(90deg, ${workColorInput.value} 0 50%, ${breakColorInput.value} 50% 100%)`;
  }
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
    const requiredNumbers = ['workSeconds', 'breakSeconds', 'width', 'height', 'fps'];
    if (requiredNumbers.some((key) => !Number.isInteger(config[key]))
      || typeof config.workColor !== 'string'
      || typeof config.breakColor !== 'string'
      || typeof config.defaultBackgroundId !== 'string'
      || !Array.isArray(config.backgrounds)
      || typeof config.defaultAudioTrackId !== 'string'
      || !Number.isFinite(config.defaultAudioVolume)
      || config.defaultAudioVolume < 0
      || config.defaultAudioVolume > 1
      || !Array.isArray(config.audioTracks)) {
      throw new Error('La configuración recibida no tiene el formato esperado.');
    }

    renderBackgroundOptions(config.backgrounds, config.defaultBackgroundId);
    renderAudioTracks(config.audioTracks, config.defaultAudioTrackId);
    workMinutesInput.value = String(config.workSeconds / 60);
    breakMinutesInput.value = String(config.breakSeconds / 60);
    workColorInput.value = config.workColor;
    breakColorInput.value = config.breakColor;
    audioVolumeInput.value = String(Math.round(config.defaultAudioVolume * 100));
    updateAppearanceOptions();
    updateAudioControls();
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
workColorInput.addEventListener('input', updateAppearanceOptions);
breakColorInput.addEventListener('input', updateAppearanceOptions);
audioTrackSelect.addEventListener('change', updateAudioControls);
audioVolumeInput.addEventListener('input', updateAudioControls);

function updateRunningStatus(job) {
  const phase = job.phase === 'break' ? 'Descanso' : 'Trabajo';
  const elapsed = Math.max(0, Math.floor(Number(job.elapsedSeconds) || 0));
  const total = Math.max(0, Math.floor(Number(job.totalSeconds) || 0));
  setStatus(`Renderizando · ${phase} · ${elapsed} / ${total} segundos`);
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
    backgroundId: backgroundOptions.querySelector('input[name="backgroundId"]:checked')?.value,
    audioTrackId: audioTrackSelect.value,
  };
  if (payload.backgroundId === 'solid') {
    payload.workColor = workColorInput.value;
    payload.breakColor = breakColorInput.value;
  }
  if (payload.audioTrackId !== 'none') {
    payload.audioVolume = Number(audioVolumeInput.value) / 100;
  }
  if (!Number.isSafeInteger(payload.workSeconds) || !Number.isSafeInteger(payload.breakSeconds)) {
    showError('Los tiempos deben ser números enteros de minutos.');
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
