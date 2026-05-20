// controllers/imageController.js
const jobQueue = require("../services/jobQueue");
const resultCache = require("../services/resultCache");
const Image = require("../models/Image");
const log = require("../services/loggingService");

// POST /api/generate-image  — enqueue job, return jobId immediately
// POST /api/generate-identity-image — same (backward compat)
const createImage = async (req, res) => {
  const userInput = (req.body.prompt || req.body.name || "").trim();

  if (!userInput || userInput.length < 2) {
    return res.status(400).json({ success: false, error: "Prompt is required" });
  }

  try {
    // Check result cache first — instant response for repeated prompts
    const cached = await resultCache.get(userInput);
    if (cached) {
      log.success("Controller", `Cache hit for: "${userInput.slice(0, 40)}"`);
      return res.status(200).json({
        success: true,
        fromCache: true,
        data: {
          imageUrl: cached.imageUrl,
          isBase64: cached.isBase64,
          prompt: cached.prompt,
          identity: cached.identity,
          referenceCount: cached.referenceCount,
          generatedBy: cached.generatedBy,
        },
      });
    }

    // Enqueue job — returns immediately with jobId
    const jobId = jobQueue.enqueue(userInput);
    const stats = jobQueue.getStats();

    log.info("Controller", `Job ${jobId} enqueued. Queue: ${stats.queued} waiting, ${stats.processing} processing`);

    res.status(202).json({
      success: true,
      jobId,
      status: "queued",
      queuePosition: stats.queued,
      message: "Job queued. Poll /api/job/:jobId for status.",
    });
  } catch (err) {
    log.error("Controller", "Enqueue failed", err);
    res.status(500).json({ success: false, error: err.message });
  }
};

// GET /api/job/:jobId — poll job status and result
const getJobStatus = async (req, res) => {
  const { jobId } = req.params;
  const job = jobQueue.getJob(jobId);

  if (!job) {
    return res.status(404).json({ success: false, error: "Job not found" });
  }

  const response = {
    success: true,
    jobId: job.id,
    status: job.status,
    progress: job.progress,
    step: job.step,
    createdAt: job.createdAt,
    startedAt: job.startedAt,
  };

  if (job.status === "completed" && job.result) {
    // Save to MongoDB on first completion poll
    try {
      const existing = await Image.findOne({ jobId: job.id });
      if (!existing) {
        const cacheKey = resultCache.hashPrompt(job.userInput);
        await Image.create({
          jobId: job.id,
          prompt: job.result.prompt?.slice(0, 1000) || job.userInput,
          imageData: job.result.isBase64 ? job.result.imageUrl : "",
          imageUrl: job.result.isBase64 ? "" : job.result.imageUrl,
          generatedBy: job.result.generatedBy || "flux-pollinations",
          identityName: job.result.identity?.name || "",
          identityDescription: job.result.identity?.description || "",
          referenceCount: job.result.referenceCount || 0,
          cacheKey,
        });
      }
    } catch (err) {
      log.warn("Controller", `MongoDB save failed: ${err.message}`);
    }

    response.data = {
      imageUrl: job.result.imageUrl,
      isBase64: job.result.isBase64,
      prompt: job.result.prompt,
      identity: job.result.identity,
      referenceCount: job.result.referenceCount,
      generatedBy: job.result.generatedBy,
    };
  }

  if (job.status === "failed") {
    response.error = job.error;
  }

  res.status(200).json(response);
};

// GET /api/queue/stats — queue health
const getQueueStats = async (req, res) => {
  res.status(200).json({ success: true, stats: jobQueue.getStats() });
};

// GET /api/images
const getImages = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 12;
    const images = await Image.find({})
      .select("prompt imageData imageUrl identityName generatedBy createdAt referenceCount")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    const total = await Image.countDocuments();
    res.status(200).json({
      success: true,
      data: images,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: "Failed to retrieve images" });
  }
};

// DELETE /api/images/:id
const deleteImage = async (req, res) => {
  try {
    const image = await Image.findByIdAndDelete(req.params.id);
    if (!image) return res.status(404).json({ success: false, error: "Image not found" });
    res.status(200).json({ success: true, message: "Deleted" });
  } catch (err) {
    res.status(500).json({ success: false, error: "Failed to delete image" });
  }
};

const createIdentityImage = createImage;
module.exports = { createImage, createIdentityImage, getJobStatus, getQueueStats, getImages, deleteImage };
