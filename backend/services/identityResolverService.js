// services/identityResolverService.js
const axios = require("axios");
const log = require("./loggingService");

const WIKI_HEADERS = {
  "User-Agent": "AIImageAgent/1.0 (educational project; contact@example.com)",
  "Accept": "application/json",
};

const resolveIdentity = async (name) => {
  log.info("Identity", `Resolving identity for: ${name}`);

  try {
    // Step 1: Search Wikipedia
    const searchRes = await axios.get("https://en.wikipedia.org/w/api.php", {
      params: {
        action: "query",
        list: "search",
        srsearch: name,
        format: "json",
        srlimit: 1,
        origin: "*",
      },
      headers: WIKI_HEADERS,
      timeout: 10000,
    });

    const results = searchRes.data?.query?.search;
    if (!results || results.length === 0) {
      log.warn("Identity", `No Wikipedia result for: ${name}`);
      return { name, description: "", profession: "public figure", nationality: "", extract: "", found: false };
    }

    const title = results[0].title;

    // Step 2: Get page summary
    const summaryRes = await axios.get(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
      { headers: WIKI_HEADERS, timeout: 10000 }
    );

    const data = summaryRes.data;
    const description = data.description || "";
    const extract = (data.extract || "").slice(0, 400);
    const profession = description.split(",")[0]?.trim() || "public figure";
    const nationality = description.split(",")[1]?.trim() || "";

    log.success("Identity", `Resolved: ${title} — ${description}`);

    return { name: title, originalName: name, description, extract, profession, nationality, found: true };
  } catch (err) {
    log.error("Identity", `Wikipedia failed (${err.message}), using name only`);
    return { name, description: "", profession: "public figure", nationality: "", extract: "", found: false };
  }
};

module.exports = { resolveIdentity };
