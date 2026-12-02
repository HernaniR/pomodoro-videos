const { appendFile, mkdir } = require('node:fs/promises');
const path = require('node:path');

async function createLogger(logsDir) {
  await mkdir(logsDir, { recursive: true });
  const logPath = path.join(logsDir, 'server.log');

  return {
    log(level, event, details = {}) {
      const entry = JSON.stringify({
        timestamp: new Date().toISOString(),
        level,
        event,
        ...details,
      });

      appendFile(logPath, `${entry}\n`, 'utf8').catch((error) => {
        console.error(`Unable to append to server log: ${error.message}`);
      });
    },
  };
}

module.exports = { createLogger };
