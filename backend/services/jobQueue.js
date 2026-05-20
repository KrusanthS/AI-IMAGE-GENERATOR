// services/jobQueue.js
// In-memory job queue — no Redis needed, works on any host
// Handles concurrency, retries, timeouts, progress tracking

const { EventEmitter } = require("events");
const log = require("./loggingService");

const MAX_CONCURRENT = 2;       // max parallel pipeline jobs
const JOB_TTL_MS = 30 * 60 * 1000; // keep job results 30 min

class JobQueue extends EventEmitter {
  constructor() {
    super();
    this.jobs = new Map();       // jobId → job object
    this.queue = [];             // pending job IDs
    this.running = 0;
    this._startCleanup();
  }

  // Create a new job and return its ID immediately
  enqueue(userInput) {
    const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const job = {
      id: jobId,
      userInput,
      status: "queued",          // queued | processing | completed | failed
      progress: 0,               // 0-100
      step: "Queued",
      result: null,
      error: null,
      createdAt: Date.now(),
      startedAt: null,
      completedAt: null,
      attempts: 0,
    };
    this.jobs.set(jobId, job);
    this.queue.push(jobId);
    log.info("Queue", `Job ${jobId} enqueued. Queue length: ${this.queue.length}`);
    this._tick();
    return jobId;
  }

  getJob(jobId) {
    return this.jobs.get(jobId) || null;
  }

  updateProgress(jobId, progress, step) {
    const job = this.jobs.get(jobId);
    if (!job) return;
    job.progress = progress;
    job.step = step;
    this.emit("progress", { jobId, progress, step });
  }

  _tick() {
    while (this.running < MAX_CONCURRENT && this.queue.length > 0) {
      const jobId = this.queue.shift();
      const job = this.jobs.get(jobId);
      if (!job || job.status !== "queued") continue;
      this._process(job);
    }
  }

  async _process(job) {
    this.running++;
    job.status = "processing";
    job.startedAt = Date.now();
    job.attempts++;
    log.info("Queue", `Processing job ${job.id} (attempt ${job.attempts})`);

    try {
      // Dynamically require to avoid circular deps
      const { runPipeline } = require("./workflowOrchestrator");
      const result = await runPipeline(job.userInput, (stepUpdate) => {
        this.updateProgress(job.id, stepUpdate.progress, stepUpdate.step);
      });
      job.status = "completed";
      job.result = result;
      job.progress = 100;
      job.step = "Complete";
      job.completedAt = Date.now();
      log.success("Queue", `Job ${job.id} completed in ${((job.completedAt - job.startedAt) / 1000).toFixed(1)}s`);
    } catch (err) {
      log.error("Queue", `Job ${job.id} failed: ${err.message}`);
      // Retry once on transient errors
      if (job.attempts < 2 && !err.message?.includes("timed out")) {
        job.status = "queued";
        job.progress = 0;
        job.step = "Retrying...";
        this.queue.unshift(job.id); // priority retry
        log.warn("Queue", `Job ${job.id} queued for retry`);
      } else {
        job.status = "failed";
        job.error = err.message;
        job.completedAt = Date.now();
      }
    } finally {
      this.running--;
      this._tick(); // process next job
    }
  }

  getStats() {
    const jobs = [...this.jobs.values()];
    return {
      queued: jobs.filter((j) => j.status === "queued").length,
      processing: jobs.filter((j) => j.status === "processing").length,
      completed: jobs.filter((j) => j.status === "completed").length,
      failed: jobs.filter((j) => j.status === "failed").length,
      total: jobs.length,
      running: this.running,
    };
  }

  // Clean up old completed/failed jobs every 10 minutes
  _startCleanup() {
    setInterval(() => {
      const now = Date.now();
      for (const [id, job] of this.jobs.entries()) {
        if (
          (job.status === "completed" || job.status === "failed") &&
          job.completedAt &&
          now - job.completedAt > JOB_TTL_MS
        ) {
          this.jobs.delete(id);
        }
      }
    }, 10 * 60 * 1000);
  }
}

// Singleton instance
const queue = new JobQueue();
module.exports = queue;
