// services/loggingService.js
const log = {
  info: (step, msg) => console.log(`[INFO][${step}] ${msg}`),
  success: (step, msg) => console.log(`[OK][${step}] ${msg}`),
  warn: (step, msg) => console.warn(`[WARN][${step}] ${msg}`),
  error: (step, msg, err) => console.error(`[ERR][${step}] ${msg}`, err?.message || ""),
};

module.exports = log;
