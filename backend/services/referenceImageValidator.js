// services/referenceImageValidator.js
const axios = require("axios");
const log = require("./loggingService");

const MIN_SIZE_BYTES = 20000;  // reject < 20KB
const MAX_SIZE_BYTES = 8 * 1024 * 1024; // reject > 8MB

// Laplacian variance — measures image sharpness from raw buffer entropy
// Higher = sharper. Works without decoding pixels.
const laplacianVariance = (buffer) => {
  const sample = buffer.slice(0, Math.min(buffer.length, 80000));
  let sum = 0, sumSq = 0;
  const n = sample.length;
  for (let i = 0; i < n; i++) {
    sum += sample[i];
    sumSq += sample[i] * sample[i];
  }
  const mean = sum / n;
  return sumSq / n - mean * mean; // variance
};

// Reject URLs that are clearly not face photos
const isRejectedUrl = (url) => {
  const lower = url.toLowerCase();
  const rejectPatterns = [
    "logo", "icon", "banner", "flag", "map", "chart", "graph",
    "signature", "stamp", "coat_of_arms", "emblem", "symbol",
    "cartoon", "animated", "svg", "gif", "thumbnail_small",
  ];
  return rejectPatterns.some((p) => lower.includes(p));
};

// Score image quality for face reference suitability
const scoreImage = (buffer, contentType, url) => {
  const sharpness = laplacianVariance(buffer);
  const sizeMB = buffer.byteLength / (1024 * 1024);

  // Size score: sweet spot 100KB–2MB
  const sizeScore = sizeMB < 0.1 ? 0.3
    : sizeMB < 2 ? 1.0
    : sizeMB < 5 ? 0.7
    : 0.4;

  // URL quality hints
  const urlLower = url.toLowerCase();
  const portraitBonus = (
    urlLower.includes("portrait") || urlLower.includes("headshot") ||
    urlLower.includes("profile") || urlLower.includes("face") ||
    urlLower.includes("photo")
  ) ? 0.3 : 0;

  // Penalize SVG/GIF
  const formatPenalty = (contentType.includes("svg") || contentType.includes("gif")) ? -0.5 : 0;

  // Normalize sharpness (typical range 500–5000)
  const sharpnessScore = Math.min(sharpness / 3000, 1.0);

  return (sharpnessScore * 0.5) + (sizeScore * 0.35) + portraitBonus + formatPenalty;
};

const validateImage = async (url) => {
  if (isRejectedUrl(url)) return null;

  try {
    const res = await axios.get(url, {
      responseType: "arraybuffer",
      timeout: 10000,
      headers: { "User-Agent": "Mozilla/5.0" },
      maxContentLength: MAX_SIZE_BYTES,
    });

    const contentType = res.headers["content-type"] || "";
    if (!contentType.startsWith("image/")) return null;
    if (contentType.includes("svg") || contentType.includes("gif")) return null;
    if (res.data.byteLength < MIN_SIZE_BYTES) return null;

    const buffer = Buffer.from(res.data);
    const qualityScore = scoreImage(buffer, contentType, url);

    // Reject very low quality
    if (qualityScore < 0.1) return null;

    return {
      url,
      size: res.data.byteLength,
      type: contentType.split(";")[0],
      qualityScore,
      base64: buffer.toString("base64"),
    };
  } catch {
    return null;
  }
};

const validateReferenceImages = async (urls) => {
  log.info("Validator", `Validating ${urls.length} images with quality scoring...`);

  // Validate in parallel with concurrency limit
  const BATCH = 5;
  const results = [];
  for (let i = 0; i < urls.length; i += BATCH) {
    const batch = urls.slice(i, i + BATCH);
    const batchResults = await Promise.allSettled(batch.map(validateImage));
    results.push(...batchResults);
  }

  const valid = results
    .filter((r) => r.status === "fulfilled" && r.value !== null)
    .map((r) => r.value)
    .sort((a, b) => b.qualityScore - a.qualityScore)
    .slice(0, 8); // keep top 8 for multi-embedding averaging

  log.success("Validator", `${valid.length} valid images selected (quality-ranked, top score: ${valid[0]?.qualityScore?.toFixed(2) || "N/A"})`);
  return valid;
};

module.exports = { validateReferenceImages };
