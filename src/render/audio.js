const path = require('node:path');

const DEFAULT_AUDIO_TRACK_ID = 'none';
const DEFAULT_AUDIO_VOLUME = 0.6;
const DEFAULT_PHASE_CHIMES_ENABLED = false;
const DEFAULT_PHASE_CHIME_VOLUME = 0.35;
const AUDIO_TRACKS = Object.freeze([
  {
    id: 'none',
    label: 'Sin audio',
    description: 'Genera el vídeo sin pista de sonido.',
    fileName: null,
  },
  {
    id: 'soft-ambience',
    label: 'Brisa ambiental',
    description: 'Textura ambiental original, sintetizada localmente.',
    fileName: 'soft-ambience.wav',
  },
]);

const AUDIO_TRACK_BY_ID = new Map(AUDIO_TRACKS.map((track) => [track.id, track]));
const AUDIO_DIR = path.resolve(__dirname, '..', '..', 'assets', 'audio');

function isAudioTrackId(id) {
  return typeof id === 'string' && AUDIO_TRACK_BY_ID.has(id);
}

function listAudioTracks() {
  return AUDIO_TRACKS.map(({ id, label, description }) => ({ id, label, description }));
}

function resolveAudioTrackPath(id) {
  if (!isAudioTrackId(id)) {
    throw new Error(`Unsupported audio track ID: ${id}`);
  }

  const fileName = AUDIO_TRACK_BY_ID.get(id).fileName;
  return fileName ? path.join(AUDIO_DIR, fileName) : null;
}

module.exports = {
  DEFAULT_AUDIO_TRACK_ID,
  DEFAULT_AUDIO_VOLUME,
  DEFAULT_PHASE_CHIMES_ENABLED,
  DEFAULT_PHASE_CHIME_VOLUME,
  isAudioTrackId,
  listAudioTracks,
  resolveAudioTrackPath,
};
