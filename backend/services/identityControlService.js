// services/identityControlService.js
// Multi-image face profile averaging:
// Analyzes up to 5 reference images with Gemini Vision
// Averages the facial descriptors to build a consensus face profile
// This is the text-based equivalent of ArcFace embedding averaging

const { GoogleGenerativeAI } = require("@google/generative-ai");
const axios = require("axios");
const log = require("./loggingService");

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const MODELS = ["gemini-2.0-flash-lite", "gemini-2.0-flash", "gemini-flash-latest"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const FACE_EXTRACTION_PROMPT = `You are a facial feature extraction specialist for AI image generation.
Analyze this photo and extract a PRECISE facial feature profile.

Return ONLY a comma-separated descriptor string covering:
- Face shape (oval face, square face, round face, strong jawline, sharp chin, etc.)
- Skin tone (warm brown skin, olive complexion, fair skin, dark skin, etc.)
- Eyes (dark brown almond eyes, deep-set blue eyes, hooded eyes, etc.)
- Eyebrows (thick dark eyebrows, thin arched brows, bushy brows, etc.)
- Nose (broad nose, sharp nose bridge, button nose, wide nostrils, etc.)
- Lips (full lips, thin lips, wide mouth, etc.)
- Hair (short black hair, curly dark hair, bald, salt-pepper hair, etc.)
- Facial hair (clean shaven, short trimmed beard, stubble, full beard, etc.)
- Distinctive features (prominent cheekbones, wide forehead, deep-set eyes, etc.)

Example: oval face, warm brown skin tone, dark brown almond eyes, thick dark eyebrows, broad nose, full lips, short black hair, short trimmed beard, prominent cheekbones

Return ONLY the descriptor string, nothing else.`;

// Extract face profile from a single image using Gemini Vision
const extractFaceProfile = async (imageData, mimeType) => {
  for (const modelName of MODELS) {
    try {
      const model = genAI.getGenerativeModel({ model: modelName });
      const result = await model.generateContent([
        { inlineData: { data: imageData, mimeType } },
        FACE_EXTRACTION_PROMPT,
      ]);
      return result.response.text().trim();
    } catch (err) {
      const is429 = err.message?.includes("429");
      const is404 = err.message?.includes("404");
      if (is429 || is404) {
        log.warn("IdentityControl", `${modelName} unavailable, trying next...`);
        if (is429) await sleep(3000);
        continue;
      }
      throw err;
    }
  }
  throw new Error("All Gemini models unavailable");
};

// Average multiple face profiles into a consensus descriptor
// Uses Gemini to intelligently merge descriptors from multiple images
const averageFaceProfiles = async (profiles) => {
  if (profiles.length === 1) return profiles[0];

  const profileList = profiles.map((p, i) => `Image ${i + 1}: ${p}`).join("\n");

  for (const modelName of MODELS) {
    try {
      const model = genAI.getGenerativeModel({ model: modelName });
      const result = await model.generateContent(
        `You are a facial feature consensus builder for AI image generation.

Below are facial feature profiles extracted from ${profiles.length} different photos of the SAME person.
Build a single CONSENSUS profile that represents the most consistent and accurate features across all images.

${profileList}

Rules:
- Keep features that appear consistently across multiple images
- For conflicting features, choose the most commonly mentioned
- Return ONLY a comma-separated descriptor string
- Same format as input: feature1, feature2, feature3...
- No labels, no JSON, no explanation

Return the consensus descriptor string:`
      );
      return result.response.text().trim();
    } catch (err) {
      const is429 = err.message?.includes("429");
      const is404 = err.message?.includes("404");
      if (is429 || is404) {
        log.warn("IdentityControl", `${modelName} unavailable for averaging...`);
        if (is429) await sleep(3000);
        continue;
      }
      break;
    }
  }

  // Fallback: use first profile
  return profiles[0];
};

const applyIdentityControl = async (prompt, validatedImages) => {
  if (!validatedImages || validatedImages.length === 0) {
    log.warn("IdentityControl", "No reference images — skipping identity control");
    return prompt;
  }

  log.info("IdentityControl", `Multi-image face averaging across ${Math.min(validatedImages.length, 5)} images`);

  // Use up to 5 best images for averaging
  const imagesToAnalyze = validatedImages.slice(0, 5);
  const profiles = [];

  for (const img of imagesToAnalyze) {
    try {
      let base64, mimeType;

      // Use cached base64 if available from validator
      if (img.base64) {
        base64 = img.base64;
        mimeType = img.type || "image/jpeg";
      } else {
        const imgRes = await axios.get(img.url, {
          responseType: "arraybuffer",
          timeout: 10000,
          headers: { "User-Agent": "Mozilla/5.0" },
        });
        base64 = Buffer.from(imgRes.data).toString("base64");
        mimeType = (img.type || "image/jpeg").split(";")[0];
      }

      const profile = await extractFaceProfile(base64, mimeType);
      if (profile && profile.length > 10) {
        profiles.push(profile);
        log.info("IdentityControl", `Profile ${profiles.length}: ${profile.slice(0, 60)}...`);
      }
    } catch (err) {
      log.warn("IdentityControl", `Skipping image: ${err.message}`);
    }
  }

  if (profiles.length === 0) {
    log.warn("IdentityControl", "No profiles extracted, using original prompt");
    return prompt;
  }

  // Average all profiles into consensus
  log.info("IdentityControl", `Averaging ${profiles.length} face profiles...`);
  const consensusProfile = await averageFaceProfiles(profiles).catch(() => profiles[0]);

  log.success("IdentityControl", `Consensus face profile: ${consensusProfile.slice(0, 80)}...`);

  // Inject as front-loaded weighted block
  const weightedBlock = `((${consensusProfile})), ((consistent facial identity)), ((accurate facial proportions)), ((photorealistic face))`;

  // Insert after celebrity name anchors if present, otherwise prepend
  const injected = prompt.replace(
    /^(\(\([^)]+\)\),?\s*){1,4}/,
    (match) => `${match} ${weightedBlock}, `
  );

  return injected === prompt ? `${weightedBlock}, ${prompt}` : injected;
};

module.exports = { applyIdentityControl };
