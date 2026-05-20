// routes/imageRoutes.js
const express = require("express");
const router = express.Router();
const {
  createImage,
  createIdentityImage,
  getJobStatus,
  getQueueStats,
  getImages,
  deleteImage,
} = require("../controllers/imageController");

// Image generation — returns jobId immediately (async)
router.post("/generate-image", createImage);
router.post("/generate-identity-image", createIdentityImage);

// Job status polling
router.get("/job/:jobId", getJobStatus);

// Queue health
router.get("/queue/stats", getQueueStats);

// Gallery
router.get("/images", getImages);
router.delete("/images/:id", deleteImage);

module.exports = router;
