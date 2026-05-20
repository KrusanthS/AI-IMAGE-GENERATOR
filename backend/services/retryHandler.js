// services/retryHandler.js
const log = require("./loggingService");

const retry = async (fn, { retries = 3, delay = 1500, label = "task" } = {}) => {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      log.warn("retry", `${label} attempt ${attempt}/${retries} failed: ${err.message}`);
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, delay * attempt));
    }
  }
};

module.exports = { retry };
