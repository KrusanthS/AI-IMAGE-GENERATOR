// services/resultCache.js
// Caches generated image results by prompt hash in MongoDB
// Same prompt + same celebrity = instant cached response

const crypto = require("crypto");
const log = require("./loggingService");

// In-memory L1 cache (fastest — avoids DB round trip)
const memCache = new Map();
const MEM_TTL_MS = 60 * 60 * 1000; // 1 hour in memory

const hashPrompt = (userInput) =>
  crypto.createHash("sha256").update(userInput.toLowerCase().trim()).digest("hex").slice(0, 16);

const get = async (userInput) => {
  const key = hashPrompt(userInput);

  // L1: memory
  const mem = memCache.get(key);
  if (mem && Date.now() - mem.ts < MEM_TTL_MS) {
    log.success("Cache", `L1 memory hit for: "${userInput.slice(0, 40)}"`);
    return mem.data;
  }

  // L2: MongoDB
  try {
    const Image = require("../models/Image");
    const cached = await Image.findOne({ cacheKey: key }).sort({ createdAt: -1 }).lean();
    if (cached && (cached.imageUrl || cached.imageData)) {
      const result = {
        imageUrl: cached.imageUrl || cached.imageData,
        isBase64: !cached.imageUrl,
        prompt: cached.prompt,
        identity: { name: cached.identityName, description: cached.identityDescription, found: !!cached.identityName },
        referenceCount: cached.referenceCount || 0,
        generatedBy: cached.generatedBy,
        fromCache: true,
      };
      // Promote to L1
      memCache.set(key, { data: result, ts: Date.now() });
      log.success("Cache", `L2 MongoDB hit for: "${userInput.slice(0, 40)}"`);
      return result;
    }
  } catch (err) {
    log.warn("Cache", `MongoDB cache lookup failed: ${err.message}`);
  }

  return null;
};

const set = (userInput, result) => {
  const key = hashPrompt(userInput);
  memCache.set(key, { data: result, ts: Date.now() });
  // MongoDB write happens in imageController after save
  return key;
};

const invalidate = (userInput) => {
  const key = hashPrompt(userInput);
  memCache.delete(key);
};

module.exports = { get, set, hashPrompt, invalidate };
