class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function validateRenderRequest(value, config) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'Request body must be a JSON object');
  }

  const allowedKeys = new Set(['workSeconds', 'breakSeconds', 'workColor', 'breakColor']);
  for (const key of Object.keys(value)) {
    if (!allowedKeys.has(key)) {
      throw new HttpError(400, `Unsupported render option: ${key}`);
    }
  }

  const render = { ...config.render };
  for (const key of ['workSeconds', 'breakSeconds']) {
    if (Object.hasOwn(value, key)) {
      const maximum = key === 'workSeconds'
        ? config.limits.maxWorkSeconds
        : config.limits.maxBreakSeconds;
      if (!Number.isInteger(value[key]) || value[key] < 1 || value[key] > maximum) {
        throw new HttpError(400, `Invalid ${key}; expected an integer from 1 to ${maximum}`);
      }
      render[key] = value[key];
    }
  }

  for (const key of ['workColor', 'breakColor']) {
    if (Object.hasOwn(value, key)) {
      if (typeof value[key] !== 'string' || !/^#[\da-fA-F]{6}$/.test(value[key])) {
        throw new HttpError(400, `Invalid ${key}; expected a six-digit hexadecimal color`);
      }
      render[key] = value[key].toUpperCase();
    }
  }

  return render;
}

module.exports = { HttpError, validateRenderRequest };
