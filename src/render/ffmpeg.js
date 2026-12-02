function formatColor(color) {
  return `0x${color.slice(1)}`;
}

function buildTimerText(durationSeconds) {
  const remaining = `(${durationSeconds}-floor(t))`;
  return `%{eif\\:floor(${remaining}/60)\\:d\\:2}\\:%{eif\\:mod(${remaining}\\,60)\\:d\\:2}`;
}

function buildDrawtext({ phase, durationSeconds, width, height }) {
  const labelSize = Math.round(height * 0.055);
  const timerSize = Math.round(height * 0.12);
  const phaseLabel = phase === 'work' ? 'WORK' : 'BREAK';
  const timer = buildTimerText(durationSeconds);

  return [
    `drawtext=font='DejaVu Sans':text='${phaseLabel}':fontcolor=white:fontsize=${labelSize}:x=(w-text_w)/2:y=h*0.32`,
    `drawtext=font='DejaVu Sans':text='${timer}':fontcolor=white:fontsize=${timerSize}:x=(w-text_w)/2:y=h*0.48`,
    `scale=${width}:${height},format=yuv420p`,
  ].join(',');
}

function buildFilterGraph(render) {
  return [
    `[0:v]${buildDrawtext({
      phase: 'work',
      durationSeconds: render.workSeconds,
      width: render.width,
      height: render.height,
    })}[work]`,
    `[1:v]${buildDrawtext({
      phase: 'break',
      durationSeconds: render.breakSeconds,
      width: render.width,
      height: render.height,
    })}[break]`,
    '[work][break]concat=n=2:v=1:a=0[outv]',
  ].join(';');
}

function buildFfmpegArgs(render, temporaryPath) {
  const totalSeconds = render.workSeconds + render.breakSeconds;
  const graph = buildFilterGraph(render);

  return [
    '-hide_banner',
    '-nostdin',
    '-y',
    '-v', 'error',
    '-f', 'lavfi',
    '-i', `color=c=${formatColor(render.workColor)}:s=${render.width}x${render.height}:r=${render.fps}:d=${render.workSeconds}`,
    '-f', 'lavfi',
    '-i', `color=c=${formatColor(render.breakColor)}:s=${render.width}x${render.height}:r=${render.fps}:d=${render.breakSeconds}`,
    '-filter_complex', graph,
    '-map', '[outv]',
    '-an',
    '-c:v', 'libx264',
    '-preset', render.preset,
    '-crf', String(render.crf),
    '-pix_fmt', 'yuv420p',
    '-r', String(render.fps),
    '-movflags', '+faststart',
    '-progress', 'pipe:1',
    '-nostats',
    '-t', String(totalSeconds),
    '-f', 'mp4',
    temporaryPath,
  ];
}

module.exports = { buildDrawtext, buildFfmpegArgs, buildFilterGraph, buildTimerText };
