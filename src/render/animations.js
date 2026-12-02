const DEFAULT_ANIMATION_LEVEL_ID = 'none';

const ANIMATION_LEVELS = Object.freeze([
  {
    id: 'none',
    label: 'Sin animaciones',
    description: 'Mantiene los fondos y cortes actuales.',
    backgroundScale: 1,
    panFrequency: 0,
    transitionSeconds: 0,
  },
  {
    id: 'subtle',
    label: 'Sutil',
    description: 'Paneo lento y fundido breve entre fases.',
    backgroundScale: 1.06,
    panFrequency: 0.045,
    transitionSeconds: 0.35,
  },
  {
    id: 'dynamic',
    label: 'Dinámico',
    description: 'Paneo algo más visible y fundido suave entre fases.',
    backgroundScale: 1.12,
    panFrequency: 0.085,
    transitionSeconds: 0.55,
  },
]);

const ANIMATION_LEVEL_BY_ID = new Map(
  ANIMATION_LEVELS.map((level) => [level.id, level]),
);

function isAnimationLevelId(id) {
  return typeof id === 'string' && ANIMATION_LEVEL_BY_ID.has(id);
}

function getAnimationLevel(id) {
  return ANIMATION_LEVEL_BY_ID.get(id);
}

function listAnimationLevels() {
  return ANIMATION_LEVELS.map(({ id, label, description }) => ({
    id,
    label,
    description,
  }));
}

module.exports = {
  DEFAULT_ANIMATION_LEVEL_ID,
  getAnimationLevel,
  isAnimationLevelId,
  listAnimationLevels,
};
