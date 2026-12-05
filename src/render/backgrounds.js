const path = require('node:path');

const DEFAULT_BACKGROUND_ID = 'solid';
const BACKGROUNDS = Object.freeze([
  {
    id: 'solid',
    label: 'Colores originales',
    description: 'Los colores configurables de trabajo y descanso.',
    previewUrl: null,
    fileName: null,
  },
  {
    id: 'forest',
    label: 'Bosque',
    description: 'Montañas y árboles al amanecer.',
    previewUrl: '/backgrounds/forest.jpg',
    fileName: 'forest.jpg',
  },
  {
    id: 'sunset',
    label: 'Atardecer',
    description: 'Un sol cálido sobre colinas.',
    previewUrl: '/backgrounds/sunset.jpg',
    fileName: 'sunset.jpg',
  },
  {
    id: 'night',
    label: 'Noche',
    description: 'Cielo estrellado y montañas.',
    previewUrl: '/backgrounds/night.jpg',
    fileName: 'night.jpg',
  },
]);

const BACKGROUND_BY_ID = new Map(BACKGROUNDS.map((background) => [
  background.id,
  background,
]));
const PUBLIC_DIR = path.resolve(__dirname, '..', '..', 'public');

function isBackgroundId(id, customBackgrounds = null) {
  return typeof id === 'string'
    && (BACKGROUND_BY_ID.has(id) || Boolean(customBackgrounds?.has(id)));
}

function listBackgrounds(customBackgrounds = null) {
  return [
    ...BACKGROUNDS.map(({ id, label, description, previewUrl }) => ({
      id,
      label,
      description,
      previewUrl,
    })),
    ...(customBackgrounds?.list() ?? []),
  ];
}

function resolveBackgroundPath(id, customBackgrounds = null) {
  if (BACKGROUND_BY_ID.has(id)) {
    const fileName = BACKGROUND_BY_ID.get(id).fileName;
    return fileName ? path.join(PUBLIC_DIR, 'backgrounds', fileName) : null;
  }
  if (customBackgrounds?.has(id)) {
    return customBackgrounds.resolvePath(id);
  }
  throw new Error(`Unsupported background ID: ${id}`);
}

module.exports = {
  DEFAULT_BACKGROUND_ID,
  isBackgroundId,
  listBackgrounds,
  resolveBackgroundPath,
};
