// services/identityCache.js
// Caches celebrity identity data: face profile, reference images, Wikipedia data
// Avoids re-fetching Wikipedia + re-downloading reference images on repeat requests

const log = require("./loggingService");

// In-memory cache — persists for server lifetime
// Key: normalized celebrity name (lowercase, trimmed)
// Value: { identity, validImages, faceProfile, cachedAt }
const cache = new Map();
const TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

const normalizeKey = (name) => name.toLowerCase().trim().replace(/\s+/g, "_");

const get = (name) => {
  const key = normalizeKey(name);
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > TTL_MS) {
    cache.delete(key);
    return null;
  }
  log.success("IdentityCache", `Cache hit for: ${name}`);
  return entry;
};

const set = (name, data) => {
  const key = normalizeKey(name);
  cache.set(key, { ...data, cachedAt: Date.now() });
  log.info("IdentityCache", `Cached identity for: ${name}`);
};

const has = (name) => get(name) !== null;

const stats = () => ({
  size: cache.size,
  keys: [...cache.keys()],
});

module.exports = { get, set, has, stats };
