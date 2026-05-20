// services/internetImageFetcher.js
const axios = require("axios");
const log = require("./loggingService");

const WIKI_HEADERS = {
  "User-Agent": "AIImageAgent/1.0 (educational project; contact@example.com)",
  "Accept": "application/json",
};

// Source 1: Wikipedia page images
const fetchFromWikipedia = async (name) => {
  try {
    const res = await axios.get("https://en.wikipedia.org/w/api.php", {
      params: {
        action: "query",
        titles: name,
        prop: "pageimages",
        piprop: "thumbnail|original",
        pithumbsize: 800,
        format: "json",
        origin: "*",
      },
      headers: WIKI_HEADERS,
      timeout: 10000,
    });
    const pages = res.data?.query?.pages || {};
    const page = Object.values(pages)[0];
    const urls = [];
    if (page?.original?.source) urls.push(page.original.source);
    if (page?.thumbnail?.source) urls.push(page.thumbnail.source);
    return urls;
  } catch (err) {
    log.warn("ImageFetch", `Wikipedia failed: ${err.message}`);
    return [];
  }
};

// Source 2: Wikimedia Commons — portrait search
const fetchFromWikimedia = async (name) => {
  try {
    const res = await axios.get("https://commons.wikimedia.org/w/api.php", {
      params: {
        action: "query",
        generator: "search",
        gsrsearch: `${name} portrait face`,
        gsrnamespace: 6,
        prop: "imageinfo",
        iiprop: "url|size|mime",
        gsrlimit: 8,
        format: "json",
        origin: "*",
      },
      headers: WIKI_HEADERS,
      timeout: 10000,
    });
    const pages = res.data?.query?.pages || {};
    return Object.values(pages)
      .map((p) => p?.imageinfo?.[0])
      .filter((info) => info?.url && info?.mime?.startsWith("image/") &&
        (info.url.endsWith(".jpg") || info.url.endsWith(".jpeg") || info.url.endsWith(".png")))
      .map((info) => info.url);
  } catch (err) {
    log.warn("ImageFetch", `Wikimedia failed: ${err.message}`);
    return [];
  }
};

// Source 3: Wikimedia Commons — headshot search
const fetchFromWikimediaHeadshot = async (name) => {
  try {
    const res = await axios.get("https://commons.wikimedia.org/w/api.php", {
      params: {
        action: "query",
        generator: "search",
        gsrsearch: `${name} headshot photo`,
        gsrnamespace: 6,
        prop: "imageinfo",
        iiprop: "url|size|mime",
        gsrlimit: 6,
        format: "json",
        origin: "*",
      },
      headers: WIKI_HEADERS,
      timeout: 10000,
    });
    const pages = res.data?.query?.pages || {};
    return Object.values(pages)
      .map((p) => p?.imageinfo?.[0])
      .filter((info) => info?.url && info?.mime?.startsWith("image/"))
      .map((info) => info.url);
  } catch (err) {
    log.warn("ImageFetch", `Wikimedia headshot failed: ${err.message}`);
    return [];
  }
};

// Source 4: OpenVerse (open-licensed images) — free, no key
const fetchFromOpenVerse = async (name) => {
  try {
    const res = await axios.get("https://api.openverse.org/v1/images/", {
      params: {
        q: `${name} portrait`,
        license_type: "commercial,modification",
        mature: false,
        page_size: 5,
      },
      headers: { "User-Agent": "AIImageAgent/1.0" },
      timeout: 10000,
    });
    return (res.data?.results || [])
      .map((r) => r.url)
      .filter(Boolean);
  } catch (err) {
    log.warn("ImageFetch", `OpenVerse failed: ${err.message}`);
    return [];
  }
};

// Source 5: Wikidata image property
const fetchFromWikidata = async (name) => {
  try {
    // Search Wikidata for the entity
    const searchRes = await axios.get("https://www.wikidata.org/w/api.php", {
      params: {
        action: "wbsearchentities",
        search: name,
        language: "en",
        type: "item",
        limit: 1,
        format: "json",
        origin: "*",
      },
      headers: WIKI_HEADERS,
      timeout: 8000,
    });
    const entityId = searchRes.data?.search?.[0]?.id;
    if (!entityId) return [];

    // Get image property (P18)
    const entityRes = await axios.get("https://www.wikidata.org/w/api.php", {
      params: {
        action: "wbgetclaims",
        entity: entityId,
        property: "P18",
        format: "json",
        origin: "*",
      },
      headers: WIKI_HEADERS,
      timeout: 8000,
    });

    const claims = entityRes.data?.claims?.P18 || [];
    const filenames = claims
      .map((c) => c?.mainsnak?.datavalue?.value)
      .filter(Boolean);

    // Convert Wikimedia filenames to URLs
    return filenames.map((fn) => {
      const encoded = encodeURIComponent(fn.replace(/ /g, "_"));
      return `https://commons.wikimedia.org/wiki/Special:FilePath/${encoded}?width=600`;
    });
  } catch (err) {
    log.warn("ImageFetch", `Wikidata failed: ${err.message}`);
    return [];
  }
};

const fetchReferenceImages = async (identity) => {
  log.info("ImageFetch", `Fetching 10-15 reference images for: ${identity.name}`);

  // Run all sources in parallel
  const [wiki, commons, commonsHead, openverse, wikidata] = await Promise.all([
    fetchFromWikipedia(identity.name),
    fetchFromWikimedia(identity.name),
    fetchFromWikimediaHeadshot(identity.name),
    fetchFromOpenVerse(identity.name),
    fetchFromWikidata(identity.name),
  ]);

  // Deduplicate
  const all = [...new Set([...wiki, ...wikidata, ...commons, ...commonsHead, ...openverse])];
  log.success("ImageFetch", `Found ${all.length} raw reference images from ${5} sources`);
  return all;
};

module.exports = { fetchReferenceImages };
