const { DEFAULT_BACKGROUND_ID, isBackgroundId, resolveBackgroundPath } = require('./backgrounds');
const {
  DEFAULT_AUDIO_TRACK_ID,
  DEFAULT_AUDIO_VOLUME,
  resolveAudioTrackPath,
} = require('./audio');

const AUDIO_FADE_SECONDS = 5;

function formatColor(color) {
  return `0x${color.slice(1)}`;
}

function buildTimerText(durationSeconds) {
  const remaining = `(${durationSeconds}-floor(t))`;
  return `%{eif\\:floor(${remaining}/60)\\:d\\:2}\\:%{eif\\:mod(${remaining}\\,60)\\:d\\:2}`;
}

function buildDrawtext({
  phase,
  durationSeconds,
  width,
  height,
  imageBackground = false,
}) {
  const labelSize = Math.round(height * 0.055);
  const timerSize = Math.round(height * 0.12);
  const phaseLabel = phase === 'work' ? 'WORK' : 'BREAK';
  const timer = buildTimerText(durationSeconds);
  const contrastStyle = imageBackground
    ? ':box=1:boxcolor=black@0.52:boxborderw=10:shadowcolor=black@0.9:shadowx=2:shadowy=2'
    : '';
  const scaleFilters = imageBackground
    ? `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1`
    : '';
  const outputFilters = imageBackground
    ? 'format=yuv420p'
    : `scale=${width}:${height},format=yuv420p`;

  return [
    scaleFilters,
    `drawtext=font='DejaVu Sans':text='${phaseLabel}':fontcolor=white:fontsize=${labelSize}:x=(w-text_w)/2:y=h*0.32${contrastStyle}`,
    `drawtext=font='DejaVu Sans':text='${timer}':fontcolor=white:fontsize=${timerSize}:x=(w-text_w)/2:y=h*0.48${contrastStyle}`,
    outputFilters,
  ].filter(Boolean).join(',');
}

function buildFilterGraph(render) {
  const backgroundId = render.backgroundId ?? DEFAULT_BACKGROUND_ID;
  if (!isBackgroundId(backgroundId)) {
    throw new Error(`Unsupported background ID: ${backgroundId}`);
  }
  const imageBackground = resolveBackgroundPath(backgroundId) !== null;

  const graph = [
    `[0:v]${buildDrawtext({
      phase: 'work',
      durationSeconds: render.workSeconds,
      width: render.width,
      height: render.height,
      imageBackground,
    })}[work]`,
    `[1:v]${buildDrawtext({
      phase: 'break',
      durationSeconds: render.breakSeconds,
      width: render.width,
      height: render.height,
      imageBackground,
    })}[break]`,
    '[work][break]concat=n=2:v=1:a=0[outv]',
  ];

  const audioTrackId = render.audioTrackId ?? DEFAULT_AUDIO_TRACK_ID;
  const audioPath = resolveAudioTrackPath(audioTrackId);
  if (audioPath) {
    const audioVolume = render.audioVolume ?? DEFAULT_AUDIO_VOLUME;
    if (typeof audioVolume !== 'number' || !Number.isFinite(audioVolume)
      || audioVolume < 0 || audioVolume > 1) {
      throw new Error('Invalid audio volume');
    }

    const totalSeconds = render.workSeconds + render.breakSeconds;
    const fadeDuration = Math.min(AUDIO_FADE_SECONDS, totalSeconds);
    const fadeStart = totalSeconds - fadeDuration;
    graph.push(
      `[2:a]atrim=duration=${totalSeconds},asetpts=PTS-STARTPTS,volume=${audioVolume},afade=t=out:st=${fadeStart}:d=${fadeDuration}[outa]`,
    );
  }

  return graph.join(';');
}

function buildFfmpegArgs(render, temporaryPath) {
  const totalSeconds = render.workSeconds + render.breakSeconds;
  const graph = buildFilterGraph(render);
  const backgroundId = render.backgroundId ?? DEFAULT_BACKGROUND_ID;
  const backgroundPath = resolveBackgroundPath(backgroundId);
  const audioTrackId = render.audioTrackId ?? DEFAULT_AUDIO_TRACK_ID;
  const audioPath = resolveAudioTrackPath(audioTrackId);
  const inputs = backgroundPath
    ? [
      '-loop', '1',
      '-framerate', String(render.fps),
      '-t', String(render.workSeconds),
      '-i', backgroundPath,
      '-loop', '1',
      '-framerate', String(render.fps),
      '-t', String(render.breakSeconds),
      '-i', backgroundPath,
    ]
    : [
      '-f', 'lavfi',
      '-i', `color=c=${formatColor(render.workColor)}:s=${render.width}x${render.height}:r=${render.fps}:d=${render.workSeconds}`,
      '-f', 'lavfi',
      '-i', `color=c=${formatColor(render.breakColor)}:s=${render.width}x${render.height}:r=${render.fps}:d=${render.breakSeconds}`,
    ];
  if (audioPath) {
    inputs.push('-stream_loop', '-1', '-i', audioPath);
  }

  return [
    '-hide_banner',
    '-nostdin',
    '-y',
    '-v', 'error',
    ...inputs,
    '-filter_complex', graph,
    '-map', '[outv]',
    ...(audioPath ? ['-map', '[outa]'] : ['-an']),
    '-c:v', 'libx264',
    '-preset', render.preset,
    '-crf', String(render.crf),
    '-pix_fmt', 'yuv420p',
    '-r', String(render.fps),
    ...(audioPath
      ? ['-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2']
      : []),
    '-movflags', '+faststart',
    '-progress', 'pipe:1',
    '-nostats',
    '-t', String(totalSeconds),
    '-f', 'mp4',
    temporaryPath,
  ];
}

module.exports = { buildDrawtext, buildFfmpegArgs, buildFilterGraph, buildTimerText };
