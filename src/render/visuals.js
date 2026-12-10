const DEFAULT_VISUAL_PRESET_ID = 'custom';
const VISUAL_PRESETS = Object.freeze([
  { id: 'custom', label: 'Personalizado', description: 'Mantén tus ajustes actuales y crea tu propia combinación.', options: {} },
  { id: 'zen-minimal', label: 'Zen Minimal', description: 'Limpio, luminoso y sin distracciones.', options: {
    backgroundId: 'solid', workColor: '#E8EEE8', breakColor: '#DDE8E2', visualStyleId: 'classic',
    fontId: 'manrope', timerSize: 110, timerPosition: 'center', animationLevelId: 'none',
    showPhaseLabels: true, workLabel: 'FOCUS', breakLabel: 'REST', primaryFontWeightId: 'bold', secondaryFontWeightId: 'regular',
  } },
  { id: 'cozy-studio', label: 'Cozy Studio', description: 'Tonos cálidos, tipografía editorial y ambiente acogedor.', options: {
    backgroundId: 'sunset', visualStyleId: 'soft-card', fontId: 'lora', timerSize: 105,
    timerPosition: 'bottom', animationLevelId: 'subtle', showPhaseLabels: true,
    workLabel: 'FOCUS', breakLabel: 'REST', primaryFontWeightId: 'medium', secondaryFontWeightId: 'regular',
  } },
  { id: 'dark-premium', label: 'Dark Premium', description: 'Oscuro, elegante y con contraste cinematográfico.', options: {
    backgroundId: 'night', visualStyleId: 'editorial', fontId: 'montserrat', timerSize: 115,
    timerPosition: 'center', animationLevelId: 'subtle', showPhaseLabels: true,
    workLabel: 'DEEP WORK', breakLabel: 'RESET', primaryFontWeightId: 'medium', secondaryFontWeightId: 'medium',
  } },
  { id: 'japanese-zen', label: 'Japanese Zen', description: 'Serenidad natural y composición panorámica.', options: {
    backgroundId: 'alpine-mist', visualStyleId: 'horizon', fontId: 'lora', timerSize: 100,
    animationLevelId: 'subtle', showPhaseLabels: true, workLabel: 'FOCUS', breakLabel: 'BREATHE', primaryFontWeightId: 'regular', secondaryFontWeightId: 'medium',
  } },
  { id: 'deep-focus', label: 'Deep Focus', description: 'Anillo de progreso y estética técnica para sesiones intensas.', options: {
    backgroundId: 'night', visualStyleId: 'focus-ring', fontId: 'roboto-mono', timerSize: 100,
    animationLevelId: 'dynamic', showPhaseLabels: true, workLabel: 'FOCUS', breakLabel: 'BREAK',
    focusRingColors: { timer: '#F4F6FA', progress: '#F49443', track: '#354963',
      disc: '#1C3049', phaseLabel: '#A9C3E2', infoText: '#B8CBE2' },
    focusRingDiscTransparent: false,
    primaryFontWeightId: 'bold', secondaryFontWeightId: 'medium',
  } },
]);
const VISUAL_PRESET_BY_ID = new Map(VISUAL_PRESETS.map((preset) => [preset.id, preset]));
function isVisualPresetId(id) { return typeof id === 'string' && VISUAL_PRESET_BY_ID.has(id); }
function getVisualPreset(id) { return VISUAL_PRESET_BY_ID.get(id); }
function listVisualPresets() {
  return VISUAL_PRESETS.map(({ id, label, description, options }) => ({
    id, label, description, options: structuredClone(options),
  }));
}

const DEFAULT_TYPOGRAPHY_PRESET_ID = 'custom';
const DEFAULT_FONT_WEIGHT_ID = 'regular';
const FONT_WEIGHTS = Object.freeze([
  { id: 'regular', label: 'Regular', borderRatio: 0 },
  { id: 'medium', label: 'Medium', borderRatio: 0.018 },
  { id: 'bold', label: 'Bold', borderRatio: 0.04 },
]);
const FONT_WEIGHT_BY_ID = new Map(FONT_WEIGHTS.map((weight) => [weight.id, weight]));
function isFontWeightId(id) { return typeof id === 'string' && FONT_WEIGHT_BY_ID.has(id); }
function getFontWeight(id) { return FONT_WEIGHT_BY_ID.get(id); }
function listFontWeights() { return FONT_WEIGHTS.map(({ id, label }) => ({ id, label })); }
const TYPOGRAPHY_PRESETS = Object.freeze([
  { id: 'custom', label: 'Personalizado', description: 'Elige libremente las dos familias tipográficas.', options: {} },
  { id: 'modern', label: 'Modern', description: 'Manrope para el contador y Roboto Mono para las etiquetas.', options: { primaryFontId: 'manrope', secondaryFontId: 'roboto-mono', primaryFontWeightId: 'bold', secondaryFontWeightId: 'regular' } },
  { id: 'elegant', label: 'Elegant', description: 'Lora para el contador y Montserrat para las etiquetas.', options: { primaryFontId: 'lora', secondaryFontId: 'montserrat', primaryFontWeightId: 'regular', secondaryFontWeightId: 'medium' } },
  { id: 'cozy', label: 'Cozy', description: 'Lora para el contador y Manrope para las etiquetas.', options: { primaryFontId: 'lora', secondaryFontId: 'manrope', primaryFontWeightId: 'medium', secondaryFontWeightId: 'regular' } },
  { id: 'technical', label: 'Technical', description: 'Roboto Mono para el contador y Manrope para las etiquetas.', options: { primaryFontId: 'roboto-mono', secondaryFontId: 'manrope', primaryFontWeightId: 'bold', secondaryFontWeightId: 'medium' } },
]);
const TYPOGRAPHY_PRESET_BY_ID = new Map(TYPOGRAPHY_PRESETS.map((preset) => [preset.id, preset]));
function isTypographyPresetId(id) { return typeof id === 'string' && TYPOGRAPHY_PRESET_BY_ID.has(id); }
function getTypographyPreset(id) { return TYPOGRAPHY_PRESET_BY_ID.get(id); }
function listTypographyPresets() {
  return TYPOGRAPHY_PRESETS.map(({ id, label, description, options }) => ({ id, label, description, options: structuredClone(options) }));
}

const DEFAULT_VISUAL_STYLE_ID = 'classic';
const DEFAULT_FONT_ID = 'sans';
const DEFAULT_SECONDARY_FONT_ID = DEFAULT_FONT_ID;
const DEFAULT_TIMER_SIZE = 100;
const DEFAULT_TIMER_POSITION = 'center';
const DEFAULT_SHOW_PHASE_LABELS = true;
const DEFAULT_WORK_LABEL = 'WORK';
const DEFAULT_BREAK_LABEL = 'BREAK';
const MIN_TIMER_SIZE = 70;
const MAX_TIMER_SIZE = 150;
const DEFAULT_FOCUS_RING_COLORS = Object.freeze({
  timer: '#F4F6FA',
  progress: '#F49443',
  track: '#354963',
  disc: '#1C3049',
  phaseLabel: '#A9C3E2',
  infoText: '#B8CBE2',
});
const DEFAULT_FOCUS_RING_DISC_TRANSPARENT = false;

const VISUAL_STYLES = Object.freeze([
  {
    id: 'classic',
    label: 'Clásico',
    description: 'Composición centrada del generador original.',
    labelColor: 'white',
    timerColor: 'white',
    labelSizeRatio: 0.055,
    timerSizeRatio: 0.12,
    contrast: 'image',
  },
  {
    id: 'soft-card',
    label: 'Tarjeta suave',
    description: 'Texto claro sobre placas oscuras translúcidas.',
    labelColor: '0xDCEFE5',
    timerColor: 'white',
    labelSizeRatio: 0.05,
    timerSizeRatio: 0.12,
    contrast: 'card',
  },
  {
    id: 'editorial',
    label: 'Editorial',
    description: 'Etiqueta cálida y discreta con contador protagonista.',
    labelColor: '0xF3D9A5',
    timerColor: 'white',
    labelSizeRatio: 0.043,
    timerSizeRatio: 0.13,
    contrast: 'outline',
  },
  {
    id: 'focus-ring',
    label: 'Anillo de enfoque',
    description: 'Anillo que se vacía con cada cuenta atrás, sobre el fondo elegido.',
    labelColor: '0xA9C3E2',
    timerColor: '0xF4F6FA',
    labelSizeRatio: 0.04,
    timerSizeRatio: 0.135,
    contrast: 'progress-ring',
    layout: 'progress-ring',
    supportsTimerPosition: false,
  },
  {
    id: 'horizon',
    label: 'Horizonte',
    description: 'Contador, textos y progreso horizontal sobre una composición panorámica.',
    labelColor: '0x526860',
    timerColor: '0x1D2E28',
    labelSizeRatio: 0.019,
    timerSizeRatio: 0.252,
    contrast: 'horizon',
    layout: 'horizon',
    supportsTimerPosition: false,
    phaseColors: {
      work: {
        ink: '0x1D2E28',
        muted: '0x526860',
        accent: '0xB88B4A',
        track: '0x1D2E28',
        subtitle: 'Enfoque · Claridad mental',
      },
      break: {
        ink: '0x1A2B36',
        muted: '0x4D6878',
        accent: '0x5C8CA3',
        track: '0x1A2B36',
        subtitle: 'Descanso · Respira aire fresco',
      },
    },
  },
]);

const FONTS = Object.freeze([
  { id: 'sans', label: 'DejaVu Sans', family: 'DejaVu Sans' },
  { id: 'serif', label: 'DejaVu Serif', family: 'DejaVu Serif' },
  { id: 'mono', label: 'DejaVu Sans Mono', family: 'DejaVu Sans Mono' },
  { id: 'manrope', label: 'Manrope', file: 'assets/fonts/manrope/Manrope.ttf' },
  { id: 'montserrat', label: 'Montserrat', file: 'assets/fonts/montserrat/Montserrat.ttf' },
  { id: 'lora', label: 'Lora', file: 'assets/fonts/lora/Lora.ttf' },
  { id: 'roboto-mono', label: 'Roboto Mono', file: 'assets/fonts/roboto-mono/RobotoMono.ttf' },
]);

const TIMER_POSITIONS = Object.freeze([
  { id: 'center', label: 'Centro', timerY: 'h*0.48', labelY: 'h*0.32' },
  { id: 'top', label: 'Zona superior', timerY: 'h*0.20', labelY: 'h*0.04' },
  { id: 'bottom', label: 'Zona inferior', timerY: 'h*0.68', labelY: 'h*0.52' },
]);

const VISUAL_STYLE_BY_ID = new Map(VISUAL_STYLES.map((style) => [style.id, style]));
const FONT_BY_ID = new Map(FONTS.map((font) => [font.id, font]));
const TIMER_POSITION_BY_ID = new Map(TIMER_POSITIONS.map((position) => [position.id, position]));

function isVisualStyleId(id) {
  return typeof id === 'string' && VISUAL_STYLE_BY_ID.has(id);
}

function isFontId(id) {
  return typeof id === 'string' && FONT_BY_ID.has(id);
}

function isTimerPosition(id) {
  return typeof id === 'string' && TIMER_POSITION_BY_ID.has(id);
}

function getVisualStyle(id) {
  return VISUAL_STYLE_BY_ID.get(id);
}

function getFont(id) {
  return FONT_BY_ID.get(id);
}

function getTimerPosition(id) {
  return TIMER_POSITION_BY_ID.get(id);
}

function listVisualStyles() {
  return VISUAL_STYLES.map(({ id, label, description, supportsTimerPosition }) => ({
    id,
    label,
    description,
    supportsTimerPosition: supportsTimerPosition !== false,
  }));
}

function listFonts() {
  return FONTS.map(({ id, label }) => ({ id, label }));
}

function listTimerPositions() {
  return TIMER_POSITIONS.map(({ id, label }) => ({ id, label }));
}

module.exports = {
  DEFAULT_VISUAL_PRESET_ID,
  DEFAULT_BREAK_LABEL,
  DEFAULT_FOCUS_RING_COLORS,
  DEFAULT_FOCUS_RING_DISC_TRANSPARENT,
  DEFAULT_FONT_ID,
  DEFAULT_FONT_WEIGHT_ID,
  DEFAULT_SECONDARY_FONT_ID,
  DEFAULT_TYPOGRAPHY_PRESET_ID,
  DEFAULT_SHOW_PHASE_LABELS,
  DEFAULT_TIMER_POSITION,
  DEFAULT_TIMER_SIZE,
  DEFAULT_VISUAL_STYLE_ID,
  DEFAULT_WORK_LABEL,
  MAX_TIMER_SIZE,
  MIN_TIMER_SIZE,
  getFont,
  getFontWeight,
  getTypographyPreset,
  getVisualPreset,
  getTimerPosition,
  getVisualStyle,
  isFontId,
  isFontWeightId,
  isTypographyPresetId,
  isVisualPresetId,
  isTimerPosition,
  isVisualStyleId,
  listFonts,
  listFontWeights,
  listTypographyPresets,
  listVisualPresets,
  listTimerPositions,
  listVisualStyles,
};
