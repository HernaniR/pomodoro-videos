const path = require('node:path');

const DEFAULT_BACKGROUND_ID = 'solid';
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const BACKGROUNDS = Object.freeze([
  {
    id: 'solid',
    label: 'Colores originales',
    description: 'Los colores configurables de trabajo y descanso.',
    previewUrl: null,
  },
  {
    id: 'forest',
    label: 'Bosque',
    description: 'Montañas y árboles al amanecer.',
    previewUrl: '/backgrounds/forest.jpg',
    filePath: path.join(PROJECT_ROOT, 'public', 'backgrounds', 'forest.jpg'),
  },
  {
    id: 'sunset',
    label: 'Atardecer',
    description: 'Un sol cálido sobre colinas.',
    previewUrl: '/backgrounds/sunset.jpg',
    filePath: path.join(PROJECT_ROOT, 'public', 'backgrounds', 'sunset.jpg'),
  },
  {
    id: 'night',
    label: 'Noche',
    description: 'Cielo estrellado y montañas.',
    previewUrl: '/backgrounds/night.jpg',
    filePath: path.join(PROJECT_ROOT, 'public', 'backgrounds', 'night.jpg'),
  },
  {
    id: 'alpine-mist',
    label: 'Alpine Mist',
    description: 'Cielo suave y montañas en capas, con paleta propia para cada fase.',
    previewUrl: '/backgrounds/alpine-mist-work.png',
    filePath: path.join(PROJECT_ROOT, 'public', 'backgrounds', 'alpine-mist-work.png'),
    breakFilePath: path.join(PROJECT_ROOT, 'public', 'backgrounds', 'alpine-mist-break.png'),
  },
]);

const BACKGROUND_BY_ID = new Map(BACKGROUNDS.map((background) => [
  background.id,
  background,
]));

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

function resolveBackgroundPath(id, customBackgrounds = null, phase = 'work') {
  if (BACKGROUND_BY_ID.has(id)) {
    const background = BACKGROUND_BY_ID.get(id);
    if (!background.filePath) {
      return null;
    }
    return phase === 'break'
      ? background.breakFilePath ?? background.filePath
      : background.filePath;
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
