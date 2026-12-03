const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const BASE_URL = 'http://127.0.0.1:4173';

async function readOptions(configPath) {
  if (!configPath) {
    return {};
  }

  const absolutePath = path.resolve(configPath);
  const contents = await readFile(absolutePath, 'utf8');
  return JSON.parse(contents);
}

async function main() {
  const configPath = process.argv[2];
  if (process.argv.length > 3) {
    throw new Error('Usage: node scripts/render.js [render-config.json]');
  }

  const options = await readOptions(configPath);
  const startResponse = await fetch(`${BASE_URL}/api/renders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
  });
  const job = await startResponse.json();
  if (!startResponse.ok) {
    throw new Error(job.error ?? `Render request failed (${startResponse.status})`);
  }

  console.log(`Render started: ${job.id}`);
  let lastProgress = -1;
  while (true) {
    await delay(1000);
    const statusResponse = await fetch(`${BASE_URL}/api/renders/${job.id}`);
    const status = await statusResponse.json();
    if (!statusResponse.ok) {
      throw new Error(status.error ?? `Status request failed (${statusResponse.status})`);
    }

    if (status.progressPercent !== lastProgress) {
      const cycle = Number.isInteger(status.cycleIndex) && Number.isInteger(status.cycleCount)
        ? `CYCLE ${status.cycleIndex}/${status.cycleCount} | `
        : '';
      const stage = status.stage === 'cycle'
        ? 'PREPARING BASE CYCLE | '
        : status.stage === 'assembly'
          ? 'ASSEMBLING CYCLES | '
          : '';
      process.stdout.write(
        `\r${status.progressPercent.toFixed(1)}% | ${stage}${cycle}${status.phase.toUpperCase()} | ${status.elapsedSeconds}s / ${status.totalSeconds}s`,
      );
      lastProgress = status.progressPercent;
    }

    if (status.status === 'failed') {
      process.stdout.write('\n');
      throw new Error(status.error);
    }
    if (status.status === 'completed') {
      process.stdout.write(`\nVideo saved to output/pomodoro-${job.id}.mp4\n`);
      return;
    }
  }
}

main().catch((error) => {
  console.error(`Render failed: ${error.message}`);
  process.exitCode = 1;
});
