const { DEFAULT_BACKGROUND_ID, isBackgroundId, resolveBackgroundPath } = require('./backgrounds');
const {
  DEFAULT_AUDIO_TRACK_ID,
  DEFAULT_AUDIO_VOLUME,
  DEFAULT_PHASE_CHIMES_ENABLED,
  DEFAULT_PHASE_CHIME_VOLUME,
  resolveAudioTrackPath,
} = require('./audio');
const {
  DEFAULT_ANIMATION_LEVEL_ID,
  getAnimationLevel,
  isAnimationLevelId,
} = require('./animations');
const { DEFAULT_API_CYCLE_COUNT } = require('./cycles');
const path = require('node:path');
const {
  DEFAULT_BREAK_LABEL,
  DEFAULT_FOCUS_RING_COLORS,
  DEFAULT_FOCUS_RING_DISC_TRANSPARENT,
  DEFAULT_FONT_ID,
  DEFAULT_FONT_WEIGHT_ID,
  getFontWeight,
  DEFAULT_SECONDARY_FONT_ID,
  DEFAULT_SHOW_PHASE_LABELS,
  DEFAULT_TIMER_POSITION,
  DEFAULT_TIMER_SIZE,
  DEFAULT_VISUAL_STYLE_ID,
  DEFAULT_WORK_LABEL,
  getFont,
  getTimerPosition,
  getVisualStyle,
} = require('./visuals');

const AUDIO_FADE_SECONDS = 5;
const PROGRESS_RING_SUPERSAMPLE = 2;
const MAX_PROGRESS_RING_SOURCE_SIZE = 1024;

function getFontOption(font) {
  if (!font.file) return `font='${font.family}'`;
  const fontPath = path.resolve(__dirname, '..', '..', font.file);
  const escapedPath = fontPath.replaceAll('\\', '\\\\').replaceAll(':', '\\:').replaceAll("'", "\\'").replaceAll(',', '\\,').replaceAll('[', '\\[').replaceAll(']', '\\]');
  return `fontfile='${escapedPath}'`;
}

function formatColor(color) {
  return `0x${color.slice(1)}`;
}

function colorToRgb(color) {
  return [
    Number.parseInt(color.slice(1, 3), 16),
    Number.parseInt(color.slice(3, 5), 16),
    Number.parseInt(color.slice(5, 7), 16),
  ];
}

function buildTimerText(durationSeconds) {
  const remaining = `(${durationSeconds}-floor(t))`;
  return `%{eif\\:floor(${remaining}/60)\\:d\\:2}\\:%{eif\\:mod(${remaining}\\,60)\\:d\\:2}`;
}

function buildBackgroundFilters({ imageBackground, animationLevel, width, height }) {
  if (!imageBackground) {
    return '';
  }
  if (animationLevel.backgroundScale === 1) {
    return `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1`;
  }

  const scaledWidth = Math.ceil(width * animationLevel.backgroundScale);
  const scaledHeight = Math.ceil(height * animationLevel.backgroundScale);
  const time = `t*${animationLevel.panFrequency}`;
  return [
    `scale=${scaledWidth}:${scaledHeight}:force_original_aspect_ratio=increase`,
    `crop=${width}:${height}:x='(in_w-out_w)/2*(1+sin(${time}))':y='(in_h-out_h)/2*(1+sin(${time}+3.1416))'`,
    'setsar=1',
  ].join(',');
}

function estimateTextWidth(text, fontId, fontSize) {
  const widthUnits = [...text].reduce((total, character) => {
    if (fontId === 'mono' || fontId === 'roboto-mono') return total + 0.602;
    if (character === ' ') return total + 0.35;
    if (character === '_') return total + 0.62;
    if (character === '-') return total + 0.4;
    if (character === ':') return total + 0.3;
    if ('ilI1'.includes(character)) return total + 0.32;
    if ('MW'.includes(character)) return total + 0.98;
    if ('mw'.includes(character)) return total + 0.9;
    if (/\p{N}/u.test(character)) return total + 0.64;
    if (/\p{Lu}/u.test(character)) return total + 0.68;
    if (/\p{L}/u.test(character)) return total + 0.58;
    return total + 0.85;
  }, 0);
  return Math.ceil(widthUnits * fontSize);
}

function buildRoundedRectangleExpression({ width, height, radius, centerY }) {
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const cornerX = halfWidth - radius;
  const cornerY = halfHeight - radius;
  const dx = 'abs(X-W/2)';
  const dy = `abs(Y-${centerY})`;
  const cornerDistance = `(${dx}-${cornerX})*(${dx}-${cornerX})+(${dy}-${cornerY})*(${dy}-${cornerY})`;

  return [
    `lte(${dx}\\,${cornerX})*lte(${dy}\\,${halfHeight})`,
    `lte(${dx}\\,${halfWidth})*lte(${dy}\\,${cornerY})`,
    `lte(${cornerDistance}\\,${radius * radius})`,
  ].join('+');
}

function buildCardAlphaExpression({
  width,
  height,
  primaryFontId,
  secondaryFontId,
  showPhaseLabels,
  phaseLabel,
  labelSize,
  labelBorder,
  timerText,
  timerFontSize,
  timerBorder,
  position,
}) {
  const panels = [];
  const addPanel = (text, fontSize, border, y, fontId) => {
    const radius = Math.max(2, Math.round(height * 0.014));
    const panelWidth = Math.min(
      width - radius * 2,
      estimateTextWidth(text, fontId, fontSize) + border * 2,
    );
    const panelHeight = fontSize + border * 2;
    const panelRadius = Math.min(radius, Math.floor(panelWidth / 2), Math.floor(panelHeight / 2));
    const yRatio = Number(y.match(/^h\*([0-9.]+)$/)?.[1]);
    if (!Number.isFinite(yRatio)) {
      throw new Error('Unsupported timer position');
    }

    const top = yRatio * height - border;
    panels.push({
      top,
      bottom: top + panelHeight,
      width: panelWidth,
      height: panelHeight,
      radius: panelRadius,
      centerY: top + panelHeight / 2,
    });
  };

  if (showPhaseLabels) {
    addPanel(phaseLabel, labelSize, labelBorder, position.labelY, secondaryFontId);
  }
  addPanel(timerText, timerFontSize, timerBorder, position.timerY, primaryFontId);

  const top = Math.floor(Math.min(...panels.map((panel) => panel.top)));
  const bottom = Math.ceil(Math.max(...panels.map((panel) => panel.bottom)));
  return {
    alpha: `gt(${panels.map((panel) => buildRoundedRectangleExpression({
      width: panel.width,
      height: panel.height,
      radius: panel.radius,
      centerY: panel.centerY - top,
    })).join('+')}\\,0)*148`,
    height: bottom - top,
    top,
    width: Math.max(...panels.map((panel) => panel.width)),
  };
}

function getDrawtextParts({
  phase,
  durationSeconds,
  timerSeconds = durationSeconds,
  width,
  height,
  fps,
  imageBackground = false,
  visualStyleId = DEFAULT_VISUAL_STYLE_ID,
  animationLevelId = DEFAULT_ANIMATION_LEVEL_ID,
  timerSize = DEFAULT_TIMER_SIZE,
  timerPosition = DEFAULT_TIMER_POSITION,
  fontId = DEFAULT_FONT_ID,
  primaryFontId = fontId,
  secondaryFontId = fontId ?? DEFAULT_SECONDARY_FONT_ID,
  primaryFontWeightId = DEFAULT_FONT_WEIGHT_ID,
  secondaryFontWeightId = DEFAULT_FONT_WEIGHT_ID,
  showPhaseLabels = DEFAULT_SHOW_PHASE_LABELS,
  workLabel = DEFAULT_WORK_LABEL,
  breakLabel = DEFAULT_BREAK_LABEL,
}, roundedCards = false) {
  const visualStyle = getVisualStyle(visualStyleId);
  const animationLevel = getAnimationLevel(animationLevelId);
  const primaryFont = getFont(primaryFontId);
  const secondaryFont = getFont(secondaryFontId);
  const primaryFontWeight = getFontWeight(primaryFontWeightId);
  const secondaryFontWeight = getFontWeight(secondaryFontWeightId);
  const position = getTimerPosition(timerPosition);
  if (!visualStyle || !animationLevel || !primaryFont || !secondaryFont || !primaryFontWeight || !secondaryFontWeight || !position) {
    throw new Error('Unsupported visual render option');
  }

  const labelSize = Math.round(height * visualStyle.labelSizeRatio);
  const timerFontSize = Math.round(height * visualStyle.timerSizeRatio * timerSize / 100);
  const labelWeightBorder = secondaryFontWeight.borderRatio === 0 ? 0
    : Math.max(1, Math.round(labelSize * secondaryFontWeight.borderRatio));
  const timerWeightBorder = primaryFontWeight.borderRatio === 0 ? 0
    : Math.max(1, Math.round(timerFontSize * primaryFontWeight.borderRatio));
  const phaseLabel = phase === 'work' ? workLabel : breakLabel;
  const timer = buildTimerText(timerSeconds);
  const primaryFontOption = getFontOption(primaryFont);
  const secondaryFontOption = getFontOption(secondaryFont);
  const weightEffect = (borderWidth, color) => borderWidth > 0
    ? `:borderw=${borderWidth}:bordercolor=${color}`
    : '';
  const softLabelBorder = Math.max(4, Math.round(height * 0.025));
  const softTimerBorder = Math.max(5, Math.round(height * 0.03));
  const editorialLabelBorder = Math.max(1, Math.round(height * 0.002));
  const editorialTimerBorder = Math.max(2, Math.round(height * 0.003));
  const labelEffects = visualStyle.contrast === 'image' && imageBackground
    ? ':box=1:boxcolor=black@0.52:boxborderw=10:shadowcolor=black@0.9:shadowx=2:shadowy=2'
    : visualStyle.contrast === 'card'
      ? `${roundedCards ? '' : `:box=1:boxcolor=black@0.58:boxborderw=${softLabelBorder}`}:shadowcolor=black@0.85:shadowx=2:shadowy=2`
      : visualStyle.contrast === 'outline'
        ? `:borderw=${editorialLabelBorder}:bordercolor=black@0.88:shadowcolor=black@0.9:shadowx=2:shadowy=2`
        : '';
  const timerEffects = visualStyle.contrast === 'image' && imageBackground
    ? ':box=1:boxcolor=black@0.52:boxborderw=10:shadowcolor=black@0.9:shadowx=2:shadowy=2'
    : visualStyle.contrast === 'card'
      ? `${roundedCards ? '' : `:box=1:boxcolor=black@0.58:boxborderw=${softTimerBorder}`}:shadowcolor=black@0.85:shadowx=2:shadowy=2`
      : visualStyle.contrast === 'outline'
        ? `:borderw=${editorialTimerBorder}:bordercolor=black@0.88:shadowcolor=black@0.9:shadowx=3:shadowy=3`
        : '';
  const scaleFilters = buildBackgroundFilters({
    imageBackground,
    animationLevel,
    width,
    height,
  });
  const outputFilters = imageBackground
    ? 'format=yuv420p'
    : `scale=${width}:${height},format=yuv420p`;
  const transitionFilter = animationLevel.transitionSeconds === 0
    ? null
    : phase === 'work'
      ? `fade=t=out:st=${durationSeconds - animationLevel.transitionSeconds}:d=${animationLevel.transitionSeconds}`
      : `fade=t=in:st=0:d=${animationLevel.transitionSeconds}`;

  const textFilters = [];
  if (showPhaseLabels) {
    textFilters.push(
      `drawtext=${secondaryFontOption}:text='${phaseLabel}':fontcolor=${visualStyle.labelColor}:fontsize=${labelSize}:x=(w-text_w)/2:y=${position.labelY}${labelEffects}${weightEffect(labelWeightBorder, visualStyle.labelColor)}`,
    );
  }
  textFilters.push(
    `drawtext=${primaryFontOption}:text='${timer}':fontcolor=${visualStyle.timerColor}:fontsize=${timerFontSize}:x=(w-text_w)/2:y=${position.timerY}${timerEffects}${weightEffect(timerWeightBorder, visualStyle.timerColor)}`,
  );

  return {
    scaleFilters,
    outputFilters,
    textFilters,
    transitionFilter,
    cardOverlay: visualStyle.contrast === 'card' && roundedCards
      ? buildCardAlphaExpression({
        width,
        height,
        primaryFontId,
        secondaryFontId,
        showPhaseLabels,
        phaseLabel,
        labelSize,
        labelBorder: softLabelBorder,
        timerText: '00:00',
        timerFontSize,
        timerBorder: softTimerBorder,
        position,
      })
      : null,
  };
}

function buildDrawtext(options) {
  const {
    scaleFilters,
    outputFilters,
    textFilters,
    transitionFilter,
  } = getDrawtextParts(options);
  return [scaleFilters, ...textFilters, transitionFilter, outputFilters].filter(Boolean).join(',');
}

function buildPhaseGraph(inputLabel, outputName, options) {
  const parts = getDrawtextParts(options, true);
  const visualStyle = getVisualStyle(options.visualStyleId ?? DEFAULT_VISUAL_STYLE_ID);
  const layoutRenderer = visualStyle.layout
    ? PHASE_LAYOUT_RENDERERS.get(visualStyle.layout)
    : null;
  if (layoutRenderer) {
    return layoutRenderer(inputLabel, outputName, options, parts.transitionFilter);
  }

  if (!parts.cardOverlay) {
    return [`[${inputLabel}]${[
      parts.scaleFilters,
      ...parts.textFilters,
      parts.transitionFilter,
      parts.outputFilters,
    ].filter(Boolean).join(',')}[${outputName}]`];
  }

  const baseName = `${outputName}base`;
  const cardsName = `${outputName}cards`;
  const overlayName = `${outputName}overlay`;
  return [
    `[${inputLabel}]${parts.scaleFilters || 'null'}[${baseName}]`,
    `color=c=black@0:s=${parts.cardOverlay.width}x${parts.cardOverlay.height}:r=${options.fps}:d=${options.durationSeconds},format=rgba,geq=r=0:g=0:b=0:a='${parts.cardOverlay.alpha}'[${cardsName}]`,
    `[${baseName}][${cardsName}]overlay=x=(main_w-overlay_w)/2:y=${parts.cardOverlay.top}:shortest=1:format=auto[${overlayName}]`,
    `[${overlayName}]${[
      ...parts.textFilters,
      parts.transitionFilter,
      parts.outputFilters,
    ].filter(Boolean).join(',')}[${outputName}]`,
  ];
}

function buildHorizonPhaseGraph(inputLabel, outputName, options, transitionFilter) {
  const {
    phase,
    durationSeconds,
    timerSeconds = durationSeconds,
    width,
    height,
    fontId = DEFAULT_FONT_ID,
    primaryFontId = fontId,
    secondaryFontId = fontId ?? DEFAULT_SECONDARY_FONT_ID,
    primaryFontWeightId = DEFAULT_FONT_WEIGHT_ID,
    secondaryFontWeightId = DEFAULT_FONT_WEIGHT_ID,
    timerSize = DEFAULT_TIMER_SIZE,
    showPhaseLabels = DEFAULT_SHOW_PHASE_LABELS,
    workLabel = DEFAULT_WORK_LABEL,
    breakLabel = DEFAULT_BREAK_LABEL,
  } = options;
  const visualStyle = getVisualStyle(options.visualStyleId ?? DEFAULT_VISUAL_STYLE_ID);
  const primaryFont = getFont(primaryFontId);
  const secondaryFont = getFont(secondaryFontId);
  const primaryFontWeight = getFontWeight(primaryFontWeightId);
  const secondaryFontWeight = getFontWeight(secondaryFontWeightId);
  const phaseColors = visualStyle.phaseColors[phase];
  const phaseLabel = phase === 'work' ? workLabel : breakLabel;
  const timerFontSize = Math.round(height * visualStyle.timerSizeRatio * timerSize / 100);
  const metadataFontSize = Math.max(1, Math.round(height * 0.017));
  const weightEffect = (fontSize, color, weight) => {
    const borderWidth = weight.borderRatio === 0 ? 0
      : Math.max(1, Math.round(fontSize * weight.borderRatio));
    return borderWidth > 0 ? `:borderw=${borderWidth}:bordercolor=${color}` : '';
  };
  const subtitleFontSize = Math.max(1, Math.round(height * 0.02));
  const progressWidth = Math.round(width * 560 / 1920);
  const progressHeight = Math.max(2, Math.round(height * 4 / 1080));
  const progressY = Math.round(height * 0.449);
  const progressX = `(iw-${progressWidth})/2`;
  const timerText = buildTimerText(timerSeconds);
  const filters = [];

  if (showPhaseLabels) {
    filters.push(
      `drawtext=${getFontOption(secondaryFont)}:text='${phaseLabel}':fontcolor=${phaseColors.ink}:fontsize=${metadataFontSize}:x=w*0.16:y=h*0.09${weightEffect(metadataFontSize, phaseColors.ink, secondaryFontWeight)}`,
    );
  }
  filters.push(
    `drawtext=${getFontOption(secondaryFont)}:text='POMODORO STUDIO':fontcolor=${phaseColors.muted}:fontsize=${metadataFontSize}:x=(w-text_w)/2:y=h*0.09${weightEffect(metadataFontSize, phaseColors.muted, secondaryFontWeight)}`,
    `drawtext=${getFontOption(secondaryFont)}:text='FOCUS SESSION':fontcolor=${phaseColors.muted}:fontsize=${metadataFontSize}:x=w*0.75:y=h*0.09${weightEffect(metadataFontSize, phaseColors.muted, secondaryFontWeight)}`,
    `drawtext=${getFontOption(primaryFont)}:text='${timerText}':fontcolor=${phaseColors.ink}:fontsize=${timerFontSize}:x=(w-text_w)/2:y=h*0.16${weightEffect(timerFontSize, phaseColors.ink, primaryFontWeight)}`,
    `drawbox=x=${progressX}:y=${progressY}:w=${progressWidth}:h=${progressHeight}:color=${phaseColors.track}@0.14:t=fill`,
    `drawbox=x=${progressX}:y=${progressY}:w='${progressWidth}*(1-t/${durationSeconds})':h=${progressHeight}:color=${phaseColors.accent}:t=fill`,
    `drawtext=${getFontOption(secondaryFont)}:text='${phaseColors.subtitle}':fontcolor=${phaseColors.muted}:fontsize=${subtitleFontSize}:x=(w-text_w)/2:y=h*0.48${weightEffect(subtitleFontSize, phaseColors.muted, secondaryFontWeight)}`,
  );

  return [
    `[${inputLabel}]${[
      buildBackgroundFilters({
        imageBackground: options.imageBackground,
        animationLevel: getAnimationLevel(options.animationLevelId ?? DEFAULT_ANIMATION_LEVEL_ID),
        width,
        height,
      }),
      ...filters,
      transitionFilter,
      options.imageBackground ? 'format=yuv420p' : `scale=${width}:${height},format=yuv420p`,
    ].filter(Boolean).join(',')}[${outputName}]`,
  ];
}

const PHASE_LAYOUT_RENDERERS = new Map([
  ['progress-ring', buildProgressRingPhaseGraph],
  ['horizon', buildHorizonPhaseGraph],
]);

function formatSessionDuration(seconds) {
  if (seconds % 60 === 0) {
    return String(seconds / 60);
  }
  const minutes = Math.floor(seconds / 60);
  const remainder = String(seconds % 60).padStart(2, '0');
  return `${minutes}:${remainder}`;
}

function buildProgressRingPhaseGraph(inputLabel, outputName, options, transitionFilter) {
  const {
    phase,
    durationSeconds,
    timerSeconds = durationSeconds,
    width,
    height,
    fps,
    timerSize = DEFAULT_TIMER_SIZE,
    fontId = DEFAULT_FONT_ID,
    primaryFontId = fontId,
    secondaryFontId = fontId ?? DEFAULT_SECONDARY_FONT_ID,
    primaryFontWeightId = DEFAULT_FONT_WEIGHT_ID,
    secondaryFontWeightId = DEFAULT_FONT_WEIGHT_ID,
    showPhaseLabels = DEFAULT_SHOW_PHASE_LABELS,
    imageBackground = false,
    animationLevelId = DEFAULT_ANIMATION_LEVEL_ID,
    workSeconds,
    breakSeconds,
    previewWorkSeconds = workSeconds,
    previewBreakSeconds = breakSeconds,
    workLabel = DEFAULT_WORK_LABEL,
    breakLabel = DEFAULT_BREAK_LABEL,
  } = options;
  const primaryFont = getFont(primaryFontId);
  const secondaryFont = getFont(secondaryFontId);
  const primaryFontWeight = getFontWeight(primaryFontWeightId);
  const secondaryFontWeight = getFontWeight(secondaryFontWeightId);
  const focusRingColors = {
    ...DEFAULT_FOCUS_RING_COLORS,
    ...(options.focusRingColors ?? {}),
  };
  const focusRingDiscTransparent = options.focusRingDiscTransparent
    ?? DEFAULT_FOCUS_RING_DISC_TRANSPARENT;
  const discColor = colorToRgb(focusRingColors.disc);
  const trackColor = colorToRgb(focusRingColors.track);
  const progressColor = colorToRgb(focusRingColors.progress);
  const ringSize = Math.max(
    2,
    Math.floor(Math.min(height * 0.64, width * 0.4) / 2) * 2,
  );
  const ringSourceSize = Math.min(
    ringSize * PROGRESS_RING_SUPERSAMPLE,
    MAX_PROGRESS_RING_SOURCE_SIZE,
  );
  const ringScale = ringSize / ringSourceSize;
  const center = (ringSourceSize - 1) / 2;
  const outerRadius = ringSourceSize / 2 - 1;
  const strokeWidth = Math.max(2, Math.round(ringSourceSize * 0.03));
  const innerRadius = outerRadius - strokeWidth;
  const centerlineRadius = (outerRadius + innerRadius) / 2;
  // Keep the arc movement under roughly two output pixels per generated frame.
  const ringFps = Math.min(
    fps,
    Math.max(1, Math.ceil(
      (2 * Math.PI * centerlineRadius * ringScale) / (2 * durationSeconds),
    )),
  );
  const ringX = Math.round(width * 0.265 - ringSize / 2);
  const ringY = Math.round((height - ringSize) / 2);
  const radiusSquared = `(X-${center})*(X-${center})+(Y-${center})*(Y-${center})`;
  const innerRadiusSquared = innerRadius * innerRadius;
  const outerRadiusSquared = outerRadius * outerRadius;
  const ringMask = `gte(${radiusSquared}\\,${innerRadiusSquared})*lte(${radiusSquared}\\,${outerRadiusSquared})`;
  const discMask = `lt(${radiusSquared}\\,${innerRadiusSquared})`;
  const progressAngle = `2*PI*(1-T/${durationSeconds})`;
  const angle = `mod(atan2(X-${center}\\,${center}-Y)+2*PI\\,2*PI)`;
  const progressMask = `lt(${angle}\\,${progressAngle})`;
  const channelExpression = (discChannel, trackChannel, progressChannel) => (
    `${discChannel}*${discMask}+(${trackChannel}+(${progressChannel}-${trackChannel})*${progressMask})*${ringMask}`
  );
  const ringRed = channelExpression(
    discColor[0],
    trackColor[0],
    progressColor[0],
  );
  const ringGreen = channelExpression(
    discColor[1],
    trackColor[1],
    progressColor[1],
  );
  const ringBlue = channelExpression(
    discColor[2],
    trackColor[2],
    progressColor[2],
  );
  const ringAlpha = focusRingDiscTransparent
    ? `${ringMask}*255`
    : `lte(${radiusSquared}\\,${outerRadiusSquared})*255`;
  const ringName = `${outputName}ring`;
  const baseName = `${outputName}base`;
  const sceneName = `${outputName}scene`;
  const backgroundFilters = buildBackgroundFilters({
    imageBackground,
    animationLevel: getAnimationLevel(animationLevelId),
    width,
    height,
  });
  const timerText = buildTimerText(timerSeconds);
  const phaseLabel = phase === 'work' ? workLabel : breakLabel;
  const timerFontSize = Math.min(
    Math.round(height * 0.135 * timerSize / 100),
    Math.floor(ringSize * 0.29),
  );
  const workDurationText = formatSessionDuration(previewWorkSeconds).replaceAll(':', '\\:');
  const breakDurationText = formatSessionDuration(previewBreakSeconds).replaceAll(':', '\\:');
  const durationText = `${workDurationText} / ${breakDurationText}`;
  const durationTextX = Math.round(width * 0.515);
  const durationTextFontSize = Math.max(1, Math.min(
    Math.round(height * 0.145),
    Math.floor(
      (width - durationTextX - Math.round(width * 0.035))
        / estimateTextWidth(durationText, primaryFontId, 1),
    ),
  ));
  const timerY = ringY + ringSize * 0.35;
  const workInfoText = `${workDurationText}${workSeconds % 60 === 0 ? ' min' : ''} focus`;
  const breakInfoText = `${breakDurationText}${breakSeconds % 60 === 0 ? ' min' : ''} break`;
  const infoTextGap = Math.round(width * 0.045);
  const infoTextLeft = durationTextX;
  const infoTextRight = width - Math.round(width * 0.035);
  const infoTextAvailableWidth = infoTextRight - infoTextLeft;
  const infoTextFontSize = Math.max(1, Math.min(
    Math.round(height * 0.044),
    Math.floor(
      (infoTextAvailableWidth - infoTextGap)
        / (
          estimateTextWidth(workInfoText, secondaryFontId, 1)
          + estimateTextWidth(breakInfoText, secondaryFontId, 1)
        ),
    ),
  ));
  const workInfoTextWidth = estimateTextWidth(workInfoText, secondaryFontId, infoTextFontSize);
  const breakInfoTextWidth = estimateTextWidth(breakInfoText, secondaryFontId, infoTextFontSize);
  const infoTextGroupWidth = workInfoTextWidth + infoTextGap + breakInfoTextWidth;
  const infoTextStartX = infoTextLeft;
  const infoTextY = Math.round(height * 0.61);
  const textFilters = [];
  const weightEffect = (fontSize, color, weight) => {
    const borderWidth = weight.borderRatio === 0 ? 0
      : Math.max(1, Math.round(fontSize * weight.borderRatio));
    return borderWidth > 0 ? `:borderw=${borderWidth}:bordercolor=${formatColor(color)}` : '';
  };

  if (showPhaseLabels) {
    textFilters.push(
      `drawtext=${getFontOption(secondaryFont)}:text='${phaseLabel}':fontcolor=${formatColor(focusRingColors.phaseLabel)}:fontsize=${Math.max(1, Math.round(height * 0.04))}:x=${ringX + ringSize / 2}-text_w/2:y=${ringY + ringSize * 0.62}${weightEffect(Math.max(1, Math.round(height * 0.04)), focusRingColors.phaseLabel, secondaryFontWeight)}`,
    );
  }
  textFilters.push(
    `drawtext=${getFontOption(primaryFont)}:text='${timerText}':fontcolor=${formatColor(focusRingColors.timer)}:fontsize=${timerFontSize}:x=${ringX + ringSize / 2}-text_w/2:y=${timerY}${weightEffect(timerFontSize, focusRingColors.timer, primaryFontWeight)}`,
    `drawtext=${getFontOption(secondaryFont)}:text='P O M O D O R O':fontcolor=${formatColor(focusRingColors.progress)}:fontsize=${Math.max(1, Math.round(height * 0.04))}:x=${durationTextX}:y=${Math.round(height * 0.31)}${weightEffect(Math.max(1, Math.round(height * 0.04)), focusRingColors.progress, secondaryFontWeight)}`,
    `drawtext=${getFontOption(primaryFont)}:text='${durationText}':fontcolor=${formatColor(focusRingColors.timer)}:fontsize=${durationTextFontSize}:x=${durationTextX}:y=${Math.round(height * 0.405)}${weightEffect(durationTextFontSize, focusRingColors.timer, primaryFontWeight)}`,
    `drawtext=${getFontOption(secondaryFont)}:text='${workInfoText}':fontcolor=${formatColor(focusRingColors.infoText)}:fontsize=${infoTextFontSize}:x=${infoTextStartX}:y=${infoTextY}${weightEffect(infoTextFontSize, focusRingColors.infoText, secondaryFontWeight)}`,
    `drawtext=${getFontOption(secondaryFont)}:text='${breakInfoText}':fontcolor=${formatColor(focusRingColors.infoText)}:fontsize=${infoTextFontSize}:x=${infoTextStartX + workInfoTextWidth + infoTextGap}:y=${infoTextY}${weightEffect(infoTextFontSize, focusRingColors.infoText, secondaryFontWeight)}`,
  );

  return [
    `[${inputLabel}]${[backgroundFilters, 'format=rgba'].filter(Boolean).join(',')}[${baseName}]`,
    `color=c=black@0:s=${ringSourceSize}x${ringSourceSize}:r=${ringFps}:d=${durationSeconds},format=rgba,geq=r='${ringRed}':g='${ringGreen}':b='${ringBlue}':a='${ringAlpha}',scale=${ringSize}:${ringSize}:flags=lanczos[${ringName}]`,
    `[${baseName}][${ringName}]overlay=x=${ringX}:y=${ringY}:eof_action=repeat:shortest=1:format=auto[${sceneName}]`,
    `[${sceneName}]${[
      ...textFilters,
      transitionFilter,
      'format=yuv420p',
    ].filter(Boolean).join(',')}[${outputName}]`,
  ];
}

function buildPhaseChimeExpression(workSeconds, breakSeconds, cycleCount) {
  const cycleDuration = workSeconds + breakSeconds;
  const chimeDurationSeconds = 0.75;
  const makeTone = (frequency, startSeconds) => {
    const endSeconds = startSeconds + chimeDurationSeconds;
    const transitionOffset = `(t-${startSeconds})`;
    const amplitude = `0.18*sin(2*PI*${frequency}*${transitionOffset})*exp(-5*${transitionOffset})*min(1\\,(${endSeconds}-t)/0.25)`;
    return `if(between(t\\,${startSeconds}\\,${endSeconds})\\,${amplitude}\\,0)`;
  };
  const expressions = [];
  for (let cycle = 0; cycle < cycleCount; cycle += 1) {
    expressions.push(makeTone(660, cycle * cycleDuration + workSeconds));
    if (cycle < cycleCount - 1) {
      expressions.push(makeTone(880, (cycle + 1) * cycleDuration));
    }
  }
  return expressions.join('+');
}

function buildAudioFilterGraph(render, audioInputIndex = 2) {
  const cycleCount = render.cycleCount ?? DEFAULT_API_CYCLE_COUNT;
  const totalSeconds = (render.workSeconds + render.breakSeconds) * cycleCount;
  const graph = [];
  const audioTrackId = render.audioTrackId ?? DEFAULT_AUDIO_TRACK_ID;
  const audioPath = resolveAudioTrackPath(audioTrackId);
  const phaseChimesEnabled = render.phaseChimesEnabled ?? DEFAULT_PHASE_CHIMES_ENABLED;
  if (typeof phaseChimesEnabled !== 'boolean') {
    throw new Error('Invalid phase chime setting');
  }
  const phaseChimeVolume = render.phaseChimeVolume ?? DEFAULT_PHASE_CHIME_VOLUME;
  if (typeof phaseChimeVolume !== 'number' || !Number.isFinite(phaseChimeVolume)
    || phaseChimeVolume < 0 || phaseChimeVolume > 1) {
    throw new Error('Invalid phase chime volume');
  }

  if (audioPath) {
    const audioVolume = render.audioVolume ?? DEFAULT_AUDIO_VOLUME;
    if (typeof audioVolume !== 'number' || !Number.isFinite(audioVolume)
      || audioVolume < 0 || audioVolume > 1) {
      throw new Error('Invalid audio volume');
    }

    const fadeDuration = Math.min(
      render.audioFadeSeconds ?? AUDIO_FADE_SECONDS,
      totalSeconds,
    );
    const fadeStart = totalSeconds - fadeDuration;
    const outputLabel = phaseChimesEnabled ? 'ambience' : 'outa';
    graph.push(
      `[${audioInputIndex}:a]atrim=duration=${totalSeconds},asetpts=PTS-STARTPTS,volume=${audioVolume},afade=t=out:st=${fadeStart}:d=${fadeDuration}[${outputLabel}]`,
    );
  }

  if (phaseChimesEnabled) {
    const chimeExpression = buildPhaseChimeExpression(
      render.workSeconds,
      render.breakSeconds,
      cycleCount,
    );
    graph.push(
      `aevalsrc=${chimeExpression}|${chimeExpression}:s=44100:d=${totalSeconds},volume=${phaseChimeVolume}[phasechime]`,
    );
  }

  if (audioPath && phaseChimesEnabled) {
    graph.push(
      '[ambience][phasechime]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[outa]',
    );
  } else if (phaseChimesEnabled) {
    graph.push('[phasechime]anull[outa]');
  }

  return graph.join(';');
}

function buildFilterGraph(render, customBackgrounds = null) {
  const backgroundId = render.backgroundId ?? DEFAULT_BACKGROUND_ID;
  if (!isBackgroundId(backgroundId, customBackgrounds)) {
    throw new Error(`Unsupported background ID: ${backgroundId}`);
  }
  const animationLevelId = render.animationLevelId ?? DEFAULT_ANIMATION_LEVEL_ID;
  if (!isAnimationLevelId(animationLevelId)) {
    throw new Error(`Unsupported animation level ID: ${animationLevelId}`);
  }
  const workImageBackground = resolveBackgroundPath(backgroundId, customBackgrounds, 'work') !== null;
  const breakImageBackground = resolveBackgroundPath(backgroundId, customBackgrounds, 'break') !== null;
  if ((render.cycleCount ?? DEFAULT_API_CYCLE_COUNT) !== 1) {
    throw new Error('Multi-cycle renders require cycle assembly');
  }

  const phaseOptions = {
    workSeconds: render.workSeconds,
    breakSeconds: render.breakSeconds,
    previewWorkSeconds: render.previewWorkSeconds ?? render.workSeconds,
    previewBreakSeconds: render.previewBreakSeconds ?? render.breakSeconds,
    width: render.width,
    height: render.height,
    fps: render.fps,
    animationLevelId,
    visualStyleId: render.visualStyleId,
    focusRingColors: render.focusRingColors,
    focusRingDiscTransparent: render.focusRingDiscTransparent,
    timerSize: render.timerSize,
    timerPosition: render.timerPosition,
    fontId: render.fontId,
    primaryFontId: render.primaryFontId ?? render.fontId,
    secondaryFontId: render.secondaryFontId ?? render.fontId,
    primaryFontWeightId: render.primaryFontWeightId ?? render.fontWeightId ?? DEFAULT_FONT_WEIGHT_ID,
    secondaryFontWeightId: render.secondaryFontWeightId ?? render.fontWeightId ?? DEFAULT_FONT_WEIGHT_ID,
    showPhaseLabels: render.showPhaseLabels,
    workLabel: render.workLabel,
    breakLabel: render.breakLabel,
  };
  const graph = [
    ...buildPhaseGraph('0:v', 'work', {
      ...phaseOptions,
      imageBackground: workImageBackground,
      phase: 'work',
      durationSeconds: render.workSeconds,
      timerSeconds: render.workTimerSeconds ?? render.workSeconds,
    }),
    ...buildPhaseGraph('1:v', 'break', {
      ...phaseOptions,
      imageBackground: breakImageBackground,
      phase: 'break',
      durationSeconds: render.breakSeconds,
      timerSeconds: render.breakTimerSeconds ?? render.breakSeconds,
    }),
    '[work][break]concat=n=2:v=1:a=0[outv]',
  ];
  const audioGraph = buildAudioFilterGraph({
    ...render,
    cycleCount: DEFAULT_API_CYCLE_COUNT,
  });
  if (audioGraph) {
    graph.push(audioGraph);
  }
  return graph.join(';');
}

function buildFfmpegArgs(render, temporaryPath, customBackgrounds = null) {
  const cycleCount = render.cycleCount ?? DEFAULT_API_CYCLE_COUNT;
  if (cycleCount !== 1) {
    throw new Error('Multi-cycle renders require cycle assembly');
  }
  const totalSeconds = (render.workSeconds + render.breakSeconds) * cycleCount;
  const graph = buildFilterGraph(render, customBackgrounds);
  const backgroundId = render.backgroundId ?? DEFAULT_BACKGROUND_ID;
  const workBackgroundPath = resolveBackgroundPath(backgroundId, customBackgrounds, 'work');
  const breakBackgroundPath = resolveBackgroundPath(backgroundId, customBackgrounds, 'break');
  const audioTrackId = render.audioTrackId ?? DEFAULT_AUDIO_TRACK_ID;
  const audioPath = resolveAudioTrackPath(audioTrackId);
  const phaseChimesEnabled = render.phaseChimesEnabled ?? DEFAULT_PHASE_CHIMES_ENABLED;
  const hasAudioOutput = Boolean(audioPath || phaseChimesEnabled);
  const backgroundInput = (backgroundPath, durationSeconds, color) => (
    backgroundPath
      ? [
        '-loop', '1',
        '-framerate', String(render.fps),
        '-t', String(durationSeconds),
        '-i', backgroundPath,
      ]
      : [
        '-f', 'lavfi',
        '-i', `color=c=${formatColor(color)}:s=${render.width}x${render.height}:r=${render.fps}:d=${durationSeconds}`,
      ]
  );
  const inputs = [
    ...backgroundInput(workBackgroundPath, render.workSeconds, render.workColor),
    ...backgroundInput(breakBackgroundPath, render.breakSeconds, render.breakColor),
  ];
  if (audioPath) {
    inputs.push('-stream_loop', '-1', '-i', audioPath);
  }

  return [
    '-hide_banner',
    '-nostdin',
    '-y',
    '-v', 'error',
    '-filter_complex_threads', '1',
    ...inputs,
    '-filter_complex', graph,
    '-map', '[outv]',
    ...(hasAudioOutput ? ['-map', '[outa]'] : ['-an']),
    '-threads', '1',
    '-c:v', 'libx264',
    '-preset', render.preset,
    '-crf', String(render.crf),
    '-pix_fmt', 'yuv420p',
    '-r', String(render.fps),
    ...(hasAudioOutput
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

function buildCycleSegmentArgs(render, cyclePath, customBackgrounds = null) {
  return buildFfmpegArgs({
    ...render,
    cycleCount: DEFAULT_API_CYCLE_COUNT,
    audioTrackId: 'none',
    phaseChimesEnabled: false,
  }, cyclePath, customBackgrounds);
}

function buildCycleAssemblyArgs(render, cyclePath, outputPath) {
  const cycleCount = render.cycleCount;
  if (!Number.isInteger(cycleCount) || cycleCount < 2) {
    throw new Error('Cycle assembly requires at least two cycles');
  }

  const cycleSeconds = render.workSeconds + render.breakSeconds;
  const totalSeconds = cycleSeconds * cycleCount;
  const audioTrackId = render.audioTrackId ?? DEFAULT_AUDIO_TRACK_ID;
  const audioPath = resolveAudioTrackPath(audioTrackId);
  const phaseChimesEnabled = render.phaseChimesEnabled ?? DEFAULT_PHASE_CHIMES_ENABLED;
  const hasAudioOutput = Boolean(audioPath || phaseChimesEnabled);
  const inputs = ['-stream_loop', '-1', '-i', cyclePath];
  if (audioPath) {
    inputs.push('-stream_loop', '-1', '-i', audioPath);
  }
  const audioGraph = buildAudioFilterGraph(render, 1);

  return [
    '-hide_banner',
    '-nostdin',
    '-y',
    '-v', 'error',
    '-filter_complex_threads', '1',
    ...inputs,
    ...(audioGraph ? ['-filter_complex', audioGraph] : []),
    '-map', '0:v:0',
    ...(hasAudioOutput ? ['-map', '[outa]'] : ['-an']),
    '-threads', '1',
    '-c:v', 'copy',
    ...(hasAudioOutput
      ? ['-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2']
      : []),
    '-movflags', '+faststart',
    '-progress', 'pipe:1',
    '-nostats',
    '-t', String(totalSeconds),
    '-f', 'mp4',
    outputPath,
  ];
}

module.exports = {
  buildCycleAssemblyArgs,
  buildCycleSegmentArgs,
  buildDrawtext,
  buildFfmpegArgs,
  buildFilterGraph,
  buildTimerText,
};
