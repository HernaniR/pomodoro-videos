const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { rename, stat, unlink } = require('node:fs/promises');
const path = require('node:path');
const { buildFfmpegArgs } = require('./ffmpeg');

const STDERR_LIMIT = 8192;

class RenderJobs {
  constructor(config, logger) {
    this.config = config;
    this.logger = logger;
    this.jobs = new Map();
    this.activeJobId = null;
  }

  start(render) {
    if (this.activeJobId) {
      const error = new Error('A render is already running');
      error.statusCode = 409;
      throw error;
    }

    const id = randomUUID();
    const outputName = `pomodoro-${id}.mp4`;
    const temporaryPath = path.join(this.config.outputDir, `pomodoro-${id}.partial.mp4`);
    const outputPath = path.join(this.config.outputDir, outputName);
    const totalSeconds = render.workSeconds + render.breakSeconds;
    const job = {
      id,
      outputName,
      outputPath,
      temporaryPath,
      status: 'running',
      progressPercent: 0,
      elapsedSeconds: 0,
      totalSeconds,
      workSeconds: render.workSeconds,
      phase: 'work',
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
    this.logger.log('info', 'render_started', {
      jobId: id,
      workSeconds: render.workSeconds,
      breakSeconds: render.breakSeconds,
      width: render.width,
      height: render.height,
      fps: render.fps,
    });

    try {
      const child = spawn(
        this.config.ffmpegPath,
        buildFfmpegArgs(render, temporaryPath),
        {
          cwd: this.config.projectRoot,
          shell: false,
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );
      job.process = child;
      this.consumeProgress(job, child.stdout);
      this.consumeDiagnostics(job, child.stderr);
      child.once('error', (error) => this.handleSpawnError(job, error));
      child.once('close', (code, signal) => this.handleClose(job, code, signal));
    } catch (error) {
      this.fail(job, 'Unable to start FFmpeg', error);
      void this.removeTemporary(job);
    }

    return this.snapshot(job);
  }

  get(id) {
    const job = this.jobs.get(id);
    return job ? this.snapshot(job) : null;
  }

  getOutputPath(id) {
    const job = this.jobs.get(id);
    return job?.status === 'completed' ? job.outputPath : null;
  }

  getDownloadName(id) {
    const job = this.jobs.get(id);
    return job?.status === 'completed' ? job.outputName : null;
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

    const elapsedSeconds = Math.min(job.totalSeconds, microseconds / 1_000_000);
    job.elapsedSeconds = Math.round(elapsedSeconds * 10) / 10;
    job.phase = elapsedSeconds < job.workSeconds ? 'work' : 'break';
    job.progressPercent = Math.min(
      99.9,
      Math.round((elapsedSeconds / job.totalSeconds) * 1000) / 10,
    );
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
    job.settled = true;
    clearTimeout(job.killTimer);

    try {
      if (code !== 0 || !job.progressEnded) {
        const reason = code === 0
          ? 'FFmpeg ended without a final progress event'
          : `FFmpeg exited with code ${code}${signal ? ` (${signal})` : ''}`;
        throw new Error(reason);
      }

      await rename(job.temporaryPath, job.outputPath);
      const output = await stat(job.outputPath);
      if (!output.isFile() || output.size === 0) {
        throw new Error('FFmpeg produced an empty output file');
      }

      job.status = 'completed';
      job.progressPercent = 100;
      job.elapsedSeconds = job.totalSeconds;
      job.phase = 'break';
      job.completedAt = new Date().toISOString();
      this.logger.log('info', 'render_completed', {
        jobId: job.id,
        outputBytes: output.size,
      });
    } catch (error) {
      this.fail(job, 'Render failed. Check the local log for details.', error);
      await this.removeTemporary(job);
      await this.removeOutput(job);
    } finally {
      job.process = null;
      if (this.activeJobId === job.id) {
        this.activeJobId = null;
      }
    }
  }

  handleSpawnError(job, error) {
    if (job.settled) {
      return;
    }
    job.settled = true;
    clearTimeout(job.killTimer);
    this.fail(job, 'Unable to start FFmpeg', error);
    if (this.activeJobId === job.id) {
      this.activeJobId = null;
    }
    void this.removeTemporary(job);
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
      status: job.status,
      progressPercent: job.progressPercent,
      elapsedSeconds: job.elapsedSeconds,
      totalSeconds: job.totalSeconds,
      phase: job.phase,
      createdAt: job.createdAt,
      completedAt: job.completedAt,
      error: job.error,
      downloadUrl: job.status === 'completed' ? `/api/renders/${job.id}/file` : null,
    };
  }
}

module.exports = { RenderJobs };
