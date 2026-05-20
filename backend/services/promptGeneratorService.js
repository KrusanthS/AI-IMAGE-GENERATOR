// services/promptGeneratorService.js
const { GoogleGenerativeAI } = require("@google/generative-ai");
const log = require("./loggingService");

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const MODELS = ["gemini-2.0-flash-lite", "gemini-2.0-flash", "gemini-flash-latest"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ─── NEGATIVE PROMPTS ─────────────────────────────────────────────────────────
const NEGATIVE_PROMPT =
  "blurry, low quality, distorted face, extra fingers, duplicate objects, bad anatomy, " +
  "cropped, watermark, text overlay, noisy, pixelated, oversaturated, deformed, " +
  "cartoon, illustration, painting, CGI, 3D render, anime";

const CELEBRITY_NEGATIVE_PROMPT =
  "blurry face, wrong face, inaccurate face, distorted face, deformed face, bad anatomy, " +
  "extra eyes, extra nose, asymmetrical face, mutated features, low facial similarity, " +
  "generic face, cartoonish face, unrealistic skin, low detail skin, duplicate face, " +
  "melted face, morphed identity, wrong person, different person, face swap, blurry eyes, " +
  "crossed eyes, bad proportions, watermark, text, cropped, low quality, pixelated, " +
  "oversaturated, plastic skin, incorrect beard, CGI face, painting, illustration, anime";

// ─── CINEMATIC ENHANCEMENT LAYER ─────────────────────────────────────────────
// Automatically appended to all prompts for maximum realism
const CINEMATIC_BOOSTERS = {
  celebrity:
    "RAW photo, DSLR, 85mm portrait lens, f/1.8 aperture, shallow depth of field, " +
    "natural skin texture, subsurface scattering, realistic pores, cinematic color grading, " +
    "Rembrandt lighting, professional studio photography, 8K resolution, ultra sharp",
  person:
    "RAW photo, DSLR, natural lighting, realistic skin texture, cinematic composition, " +
    "professional photography, 8K resolution, ultra detailed",
  scene:
    "RAW photo, wide angle lens, volumetric lighting, atmospheric perspective, " +
    "cinematic color grading, ultra detailed, 4K resolution, professional photography",
  object:
    "studio photography, product shot, clean background, sharp focus, " +
    "professional lighting, 4K resolution, ultra detailed",
  animal:
    "wildlife photography, natural environment, telephoto lens, sharp focus, " +
    "cinematic lighting, 4K resolution, ultra detailed",
  abstract:
    "digital art, vibrant colors, highly detailed, artistic composition, 4K resolution",
};

const callGemini = async (prompt) => {
  for (const modelName of MODELS) {
    try {
      const model = genAI.getGenerativeModel({ model: modelName });
      const result = await model.generateContent(prompt);
      return result.response.text().trim().replace(/^[\"']|[\"']$/g, "");
    } catch (err) {
      const is429 = err.message?.includes("429");
      const is404 = err.message?.includes("404");
      if (is429 || is404) {
        log.warn("Prompt", `${modelName} unavailable, trying next...`);
        if (is429) await sleep(3000);
        continue;
      }
      break;
    }
  }
  return null;
};

// ─── CELEBRITY PROMPT ─────────────────────────────────────────────────────────
const generateCelebrityPrompt = async (entity, userInput, identityContext = null) => {
  const name = entity.name;
  log.info("Prompt", `[CELEBRITY] Building minimal identity prompt for: ${name}`);

  const professionHint = identityContext?.found
    ? `${identityContext.name} is a ${identityContext.profession}.`
    : "";

  const geminiPrompt = `You are an AI image prompt engineer for InstantID and SDXL diffusion models.

Celebrity: "${name}"
User request: "${userInput}"
${professionHint}

Generate a SHORT, MINIMAL image generation prompt.

STRICT RULES:
1. Include: celebrity name, action (from user request), scene/environment, lighting, camera style
2. DO NOT describe facial features — no face shape, eye color, skin tone, beard, hair
3. DO NOT add "accurate face", "identity preserving", "realistic face"
4. Identity comes from the model's embedding — your job is ONLY scene + action + style
5. Keep under 40 words
6. Format: "[Name] [action], [scene], [lighting], [camera], photorealistic, 8K"
7. Return ONLY the prompt, no explanation

Example: "Virat Kohli playing elegant cover drive in a cricket stadium, dramatic stadium lighting, 85mm lens, cinematic sports photography, photorealistic, 8K"`;

  const text = await callGemini(geminiPrompt);
  if (text) {
    const boosted = `${text}, ${CINEMATIC_BOOSTERS.celebrity}`;
    log.success("Prompt", `[CELEBRITY] Prompt ready: ${boosted.slice(0, 80)}...`);
    return boosted;
  }

  // Fallback
  const fallback = `${name}, ${userInput}, ${CINEMATIC_BOOSTERS.celebrity}`;
  log.warn("Prompt", "[CELEBRITY] Using fallback prompt");
  return fallback;
};

// ─── GENERAL PROMPT ───────────────────────────────────────────────────────────
const generatePrompt = async (entity, userInput) => {
  log.info("Prompt", `Enhancing prompt for type: ${entity.type}`);

  const styleHint = entity.style ? `Preferred style: ${entity.style}.` : "";
  const booster = CINEMATIC_BOOSTERS[entity.type] || CINEMATIC_BOOSTERS.scene;

  const geminiPrompt = `You are a professional AI image prompt engineer for FLUX and SDXL models.

User request: "${userInput}"
Prompt type: ${entity.type}
${styleHint}

Convert the user request into a single highly detailed image generation prompt.

Rules:
1. Include: main subject, action/pose, environment, lighting, mood, art style, camera angle
2. Default style: high quality realistic cinematic
3. End with quality terms: highly detailed, ultra quality, cinematic composition, professional lighting
4. For scenes: include atmosphere, time of day, weather, colors
5. For objects: include material, texture, environment, lighting
6. Max 120 words
7. Return ONLY the enhanced prompt, no explanation, no quotes`;

  const text = await callGemini(geminiPrompt);
  if (text) {
    const boosted = `${text}, ${booster}`;
    log.success("Prompt", `Enhanced prompt ready (${boosted.length} chars)`);
    return boosted;
  }

  const fallback = `${userInput}, ${booster}, ultra detailed, professional composition`;
  log.warn("Prompt", "Using fallback prompt");
  return fallback;
};

module.exports = {
  generatePrompt,
  generateCelebrityPrompt,
  NEGATIVE_PROMPT,
  CELEBRITY_NEGATIVE_PROMPT,
};
