const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { rename, stat, unlink } = require('node:fs/promises');
const { constants: osConstants, setPriority } = require('node:os');
const path = require('node:path');
const {
  buildCycleAssemblyArgs,
  buildCycleSegmentArgs,
  buildFfmpegArgs,
} = require('./ffmpeg');
const { DEFAULT_API_CYCLE_COUNT } = require('./cycles');

const STDERR_LIMIT = 8192;
const PREVIEW_RETENTION_MS = 10 * 60 * 1000;

class RenderJobs {
  constructor(config, logger, customBackgrounds = null) {
    this.config = config;
    this.logger = logger;
    this.customBackgrounds = customBackgrounds;
    this.jobs = new Map();
    this.activeJobId = null;
  }

  start(render, { preview = false } = {}) {
    if (this.activeJobId) {
      const error = new Error('A render is already running');
      error.statusCode = 409;
      throw error;
    }

    const id = randomUUID();
    const outputName = `${preview ? 'preview' : 'pomodoro'}-${id}.mp4`;
    const outputPrefix = outputName.slice(0, -'.mp4'.length);
    const temporaryPath = path.join(this.config.outputDir, `${outputPrefix}.partial.mp4`);
    const cyclePath = path.join(this.config.outputDir, `${outputPrefix}.cycle.mp4`);
    const outputPath = path.join(this.config.outputDir, outputName);
    const thumbnailName = `${outputName.slice(0, -'.mp4'.length)}-thumbnail.jpg`;
    const thumbnailPath = path.join(this.config.outputDir, thumbnailName);
    const thumbnailTemporaryPath = path.join(
      this.config.outputDir,
      `${outputName.slice(0, -'.mp4'.length)}-thumbnail.partial.jpg`,
    );
    const cycleCount = render.cycleCount ?? DEFAULT_API_CYCLE_COUNT;
    const cycleDurationSeconds = render.workSeconds + render.breakSeconds;
    const totalSeconds = cycleDurationSeconds * cycleCount;
    const job = {
      id,
      preview,
      outputName,
      outputPath,
      thumbnailName,
      thumbnailPath,
      thumbnailTemporaryPath,
      thumbnailError: null,
      temporaryPath,
      cyclePath,
      status: 'running',
      progressPercent: 0,
      elapsedSeconds: 0,
      totalSeconds,
      workSeconds: render.workSeconds,
      breakSeconds: render.breakSeconds,
      cycleDurationSeconds,
      cycleCount,
      cycleIndex: 1,
      render,
      phase: 'work',
      stage: cycleCount > 1 ? 'cycle' : 'render',
      createdAt: new Date().toISOString(),
      completedAt: null,
      error: null,
      process: null,
      progressEnded: false,
      progressBuffer: '',
      stderrTail: '',
    };

    this.jobs.set(id, job);
    this.activeJobId = id;
    this.logger.log('info', preview ? 'preview_started' : 'render_started', {
      jobId: id,
      workSeconds: render.workSeconds,
      breakSeconds: render.breakSeconds,
      cycleCount,
      totalSeconds,
      width: render.width,
      height: render.height,
      fps: render.fps,
    });

    try {
      const args = cycleCount > 1
        ? buildCycleSegmentArgs(render, cyclePath, this.customBackgrounds)
        : buildFfmpegArgs(render, temporaryPath, this.customBackgrounds);
      this.spawnStage(job, job.stage, args);
    } catch (error) {
      this.fail(job, 'Unable to start FFmpeg', error);
      void this.removeTemporary(job);
      void this.removeCycle(job);
    }

    return this.snapshot(job);
  }

  get(id) {
    const job = this.jobs.get(id);
    return job ? this.snapshot(job) : null;
  }

  getOutputPath(id) {
    const job = this.jobs.get(id);
    return job?.status === 'completed' && !job.preview ? job.outputPath : null;
  }

  getThumbnailPath(id) {
    const job = this.jobs.get(id);
    return job?.status === 'completed' && !job.preview && !job.thumbnailError
      ? job.thumbnailPath
      : null;
  }

  getThumbnailName(id) {
    const job = this.jobs.get(id);
    return job?.status === 'completed' && !job.preview && !job.thumbnailError
      ? job.thumbnailName
      : null;
  }

  getPreviewOutputPath(id) {
    const job = this.jobs.get(id);
    return job?.status === 'completed' && job.preview ? job.outputPath : null;
  }

  getPreview(id) {
    const job = this.jobs.get(id);
    return job?.preview ? this.snapshot(job) : null;
  }

  startPreview(render) {
    return this.start(render, { preview: true });
  }

  getDownloadName(id) {
    const job = this.jobs.get(id);
    return job?.status === 'completed' ? job.outputName : null;
  }

  spawnStage(job, stage, args) {
    job.stage = stage;
    job.progressBuffer = '';
    job.progressEnded = false;
    const child = spawn(this.config.ffmpegPath, args, {
      cwd: this.config.projectRoot,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    job.process = child;
    try {
      setPriority(child.pid, osConstants.priority.PRIORITY_LOW);
    } catch (error) {
      this.logger.log('warn', 'render_priority_lowering_failed', {
        jobId: job.id,
        message: error.message,
      });
    }
    this.consumeProgress(job, child.stdout);
    this.consumeDiagnostics(job, child.stderr);
    child.once('error', (error) => this.handleSpawnError(job, error));
    child.once('close', (code, signal) => this.handleClose(job, code, signal));
  }

  stopActive() {
    const job = this.jobs.get(this.activeJobId);
    if (job?.process && job.status === 'running') {
      job.process.kill('SIGTERM');
      job.killTimer = setTimeout(() => {
        if (job.status === 'running') {
          job.process?.kill('SIGKILL');
        }
      }, 5000);
      job.killTimer.unref();
    }
  }

  consumeProgress(job, stream) {
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => {
      job.progressBuffer += chunk;
      if (job.progressBuffer.length > 65536) {
        job.progressBuffer = job.progressBuffer.slice(-65536);
      }

      let lineEnd;
      while ((lineEnd = job.progressBuffer.indexOf('\n')) !== -1) {
        const line = job.progressBuffer.slice(0, lineEnd).trim();
        job.progressBuffer = job.progressBuffer.slice(lineEnd + 1);
        this.consumeProgressLine(job, line);
      }
    });
  }

  consumeProgressLine(job, line) {
    if (line === 'progress=end') {
      job.progressEnded = true;
      return;
    }

    if (!line.startsWith('out_time_us=')) {
      return;
    }

    const microseconds = Number(line.slice('out_time_us='.length));
    if (!Number.isFinite(microseconds) || microseconds < 0) {
      return;
    }

    const stageDuration = job.stage === 'cycle'
      ? job.cycleDurationSeconds
      : job.totalSeconds;
    const elapsedSeconds = Math.min(stageDuration, microseconds / 1_000_000);
    job.elapsedSeconds = Math.round(elapsedSeconds * 10) / 10;
    const elapsedInCycle = elapsedSeconds % job.cycleDurationSeconds;
    job.phase = elapsedSeconds === job.totalSeconds
      ? 'break'
      : elapsedInCycle < job.workSeconds
        ? 'work'
        : 'break';
    job.cycleIndex = job.stage === 'cycle'
      ? 1
      : Math.min(
        job.cycleCount,
        Math.floor(elapsedSeconds / job.cycleDurationSeconds) + 1,
      );
    const stageProgress = elapsedSeconds / stageDuration;
    const progressPercent = job.stage === 'cycle'
      ? stageProgress * (100 / job.cycleCount)
      : job.stage === 'assembly'
        ? (100 / job.cycleCount)
          + stageProgress * (100 - (100 / job.cycleCount))
        : stageProgress * 100;
    job.progressPercent = Math.min(99.9, Math.round(progressPercent * 10) / 10);
  }

  consumeDiagnostics(job, stream) {
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => {
      job.stderrTail = `${job.stderrTail}${chunk}`.slice(-STDERR_LIMIT);
    });
  }

  async handleClose(job, code, signal) {
    if (job.settled) {
      return;
    }
    clearTimeout(job.killTimer);

    try {
      if (code !== 0 || (job.stage !== 'thumbnail' && !job.progressEnded)) {
        const reason = code === 0
          ? 'FFmpeg ended without a final progress event'
          : `FFmpeg exited with code ${code}${signal ? ` (${signal})` : ''}`;
        throw new Error(reason);
      }

      if (job.stage === 'thumbnail') {
        const thumbnail = await stat(job.thumbnailTemporaryPath);
        if (!thumbnail.isFile() || thumbnail.size === 0) {
          throw new Error('FFmpeg produced an empty thumbnail');
        }
        await rename(job.thumbnailTemporaryPath, job.thumbnailPath);
        await this.complete(job);
        return;
      }

      if (job.stage === 'cycle') {
        const cycle = await stat(job.cyclePath);
        if (!cycle.isFile() || cycle.size === 0) {
          throw new Error('FFmpeg produced an empty cycle segment');
        }

        this.logger.log('info', 'render_cycle_prepared', {
          jobId: job.id,
          outputBytes: cycle.size,
        });
        job.elapsedSeconds = job.cycleDurationSeconds;
        job.phase = 'break';
        job.cycleIndex = 1;
        job.progressPercent = 100 / job.cycleCount;
        this.spawnStage(
          job,
          'assembly',
          buildCycleAssemblyArgs(job.render, job.cyclePath, job.temporaryPath),
        );
        return;
      }

      await rename(job.temporaryPath, job.outputPath);
      const output = await stat(job.outputPath);
      if (!output.isFile() || output.size === 0) {
        throw new Error('FFmpeg produced an empty output file');
      }

      if (job.preview) {
        await this.complete(job, output.size);
        this.schedulePreviewCleanup(job);
        await this.removeCycle(job);
        return;
      }

      job.progressPercent = 99;
      this.spawnStage(job, 'thumbnail', [
        '-hide_banner',
        '-loglevel', 'error',
        '-y',
        '-ss', String(Math.min(5, Math.max(0, Math.floor(job.workSeconds / 2)))),
        '-i', job.outputPath,
        '-map', '0:v:0',
        '-frames:v', '1',
        '-vf', 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1',
        '-q:v', '2',
        '-f', 'image2',
        '-update', '1',
        job.thumbnailTemporaryPath,
      ]);
      await this.removeCycle(job);
      return;
    } catch (error) {
      if (job.stage === 'thumbnail') {
        job.thumbnailError = 'No se pudo generar la miniatura.';
        this.logger.log('error', 'thumbnail_generation_failed', {
          jobId: job.id,
          message: error.message,
          stderr: job.stderrTail,
        });
        await this.removeThumbnailTemporary(job);
        await this.complete(job);
      } else {
        job.settled = true;
        this.fail(job, 'Render failed. Check the local log for details.', error);
        await this.removeTemporary(job);
        await this.removeCycle(job);
        await this.removeOutput(job);
      }
    } finally {
      if (job.settled) {
        job.process = null;
        if (this.activeJobId === job.id) {
          this.activeJobId = null;
        }
      }
    }
  }

  handleSpawnError(job, error) {
    if (job.settled) {
      return;
    }
    if (job.stage === 'thumbnail') {
      job.thumbnailError = 'No se pudo generar la miniatura.';
      this.logger.log('error', 'thumbnail_generation_failed', {
        jobId: job.id,
        message: error.message,
      });
      job.settled = true;
      void this.removeThumbnailTemporary(job);
      void this.complete(job);
      return;
    }
    job.settled = true;
    clearTimeout(job.killTimer);
    this.fail(job, 'Unable to start FFmpeg', error);
    if (this.activeJobId === job.id) {
      this.activeJobId = null;
    }
    void this.removeTemporary(job);
    void this.removeCycle(job);
  }

  async complete(job, outputBytes = null) {
    job.settled = true;
    job.process = null;
    job.status = 'completed';
    job.progressPercent = 100;
    job.elapsedSeconds = job.totalSeconds;
    job.phase = 'break';
    job.cycleIndex = job.cycleCount;
    job.completedAt = new Date().toISOString();
    this.logger.log('info', 'render_completed', {
      jobId: job.id,
      ...(outputBytes === null ? {} : { outputBytes }),
      thumbnailReady: !job.preview && !job.thumbnailError,
      ...(job.thumbnailError ? { thumbnailError: job.thumbnailError } : {}),
    });
    if (this.activeJobId === job.id) {
      this.activeJobId = null;
    }
  }

  async removeThumbnailTemporary(job) {
    try {
      await unlink(job.thumbnailTemporaryPath);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        this.logger.log('error', 'thumbnail_temporary_cleanup_failed', {
          jobId: job.id,
          message: error.message,
        });
      }
    }
  }

  fail(job, publicMessage, error) {
    job.status = 'failed';
    job.error = publicMessage;
    job.completedAt = new Date().toISOString();
    job.process = null;
    if (this.activeJobId === job.id) {
      this.activeJobId = null;
    }
    this.logger.log('error', 'render_failed', {
      jobId: job.id,
      message: error.message,
      stderr: job.stderrTail,
    });
    if (job.preview) {
      this.schedulePreviewCleanup(job);
    }
  }

  schedulePreviewCleanup(job) {
    clearTimeout(job.previewCleanupTimer);
    job.previewCleanupTimer = setTimeout(() => {
      void this.removePreview(job);
    }, PREVIEW_RETENTION_MS);
    job.previewCleanupTimer.unref();
  }

  async removePreview(job) {
    clearTimeout(job.previewCleanupTimer);
    if (job.status !== 'running') {
      await this.removeOutput(job);
      this.jobs.delete(job.id);
    }
  }

  async removeTemporary(job) {
    try {
      await unlink(job.temporaryPath);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        this.logger.log('error', 'temporary_output_cleanup_failed', {
          jobId: job.id,
          message: error.message,
        });
      }
    }
  }

  async removeCycle(job) {
    try {
      await unlink(job.cyclePath);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        this.logger.log('error', 'cycle_output_cleanup_failed', {
          jobId: job.id,
          message: error.message,
        });
      }
    }
  }

  async removeOutput(job) {
    try {
      await unlink(job.outputPath);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        this.logger.log('error', 'output_cleanup_failed', {
          jobId: job.id,
          message: error.message,
        });
      }
    }
  }

  snapshot(job) {
    return {
      id: job.id,
      preview: job.preview,
      status: job.status,
      progressPercent: job.progressPercent,
      elapsedSeconds: job.elapsedSeconds,
      totalSeconds: job.totalSeconds,
      phase: job.phase,
      stage: job.stage,
      cycleIndex: job.cycleIndex,
      cycleCount: job.cycleCount,
      createdAt: job.createdAt,
      completedAt: job.completedAt,
      error: job.error,
      thumbnailError: job.thumbnailError,
      thumbnailUrl: job.status === 'completed' && !job.preview && !job.thumbnailError
        ? `/api/renders/${job.id}/thumbnail`
        : null,
      downloadUrl: job.status === 'completed'
        ? job.preview
          ? `/api/previews/${job.id}/file`
          : `/api/renders/${job.id}/file`
        : null,
    };
  }
}

module.exports = { RenderJobs };
