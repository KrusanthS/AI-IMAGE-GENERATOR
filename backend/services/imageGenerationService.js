// services/imageGenerationService.js
const axios = require("axios");
const log = require("./loggingService");

const NEGATIVE_PROMPT =
  "blurry face, wrong face, distorted face, deformed face, bad anatomy, extra eyes, asymmetrical face, " +
  "mutated features, generic face, cartoonish face, unrealistic skin, duplicate face, melted face, " +
  "wrong person, different person, blurry eyes, crossed eyes, watermark, text, cropped, low quality, " +
  "pixelated, oversaturated, plastic skin, CGI face, painting, illustration, anime";

// ─── POLLINATIONS.AI — Free, no key, FLUX-based ───────────────────────────────
// Multi-model retry: flux → flux-realism → flux-pro
const POLLINATIONS_MODELS = [
  { model: "flux",         width: 1024, height: 1024, tag: "flux-pollinations" },
  { model: "flux-realism", width: 1024, height: 1024, tag: "flux-realism-pollinations" },
  { model: "flux-pro",     width: 896,  height: 1152, tag: "flux-pro-pollinations" },
];

const generateViaPollinationsAI = async (prompt, modelIndex = 0) => {
  const cfg = POLLINATIONS_MODELS[Math.min(modelIndex, POLLINATIONS_MODELS.length - 1)];
  const encoded = encodeURIComponent(prompt);
  const seed = Math.floor(Math.random() * 999999);
  const url = `https://image.pollinations.ai/prompt/${encoded}?width=${cfg.width}&height=${cfg.height}&nologo=true&enhance=true&seed=${seed}&model=${cfg.model}`;

  log.info("ImageGen", `Pollinations [${cfg.model}] generating...`);
  const response = await axios.get(url, {
    responseType: "arraybuffer",
    timeout: 150000,
    headers: { "User-Agent": "Mozilla/5.0" },
  });

  const contentType = response.headers["content-type"] || "image/jpeg";
  if (!contentType.startsWith("image/")) throw new Error(`Non-image response: ${contentType}`);

  const ext = contentType.includes("png") ? "png" : "jpeg";
  const base64 = Buffer.from(response.data).toString("base64");
  return { imageData: `data:image/${ext};base64,${base64}`, generatedBy: cfg.tag };
};

// ─── HUGGINGFACE — SDXL / FLUX via router ────────────────────────────────────
const generateViaHuggingFace = async (prompt, faceMode = false) => {
  const token = process.env.HUGGINGFACE_API_KEY;
  if (!token) throw new Error("No HF token");

  const modelUrl = faceMode
    ? "https://router.huggingface.co/hf-inference/models/stabilityai/stable-diffusion-xl-base-1.0"
    : "https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell";

  const body = faceMode
    ? { inputs: prompt, parameters: { num_inference_steps: 40, guidance_scale: 7.5, width: 1024, height: 1024 } }
    : { inputs: prompt, parameters: { num_inference_steps: 4, width: 1024, height: 1024 } };

  const response = await axios.post(modelUrl, body, {
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "image/png" },
    responseType: "arraybuffer",
    timeout: 120000,
  });

  const contentType = response.headers["content-type"] || "";
  if (contentType.includes("json") || contentType.includes("text")) {
    const msg = Buffer.from(response.data).toString().slice(0, 200);
    throw new Error(`HF error: ${msg}`);
  }

  const base64 = Buffer.from(response.data).toString("base64");
  return { imageData: `data:image/png;base64,${base64}`, generatedBy: faceMode ? "sdxl-hf" : "flux-hf" };
};

// ─── REPLICATE INSTANTID — Best identity accuracy ────────────────────────────
const generateViaReplicateInstantID = async (prompt, referenceImageUrl) => {
  const token = process.env.REPLICATE_API_KEY;
  if (!token) throw new Error("No Replicate API key");

  log.info("ImageGen", "[InstantID] Submitting to Replicate...");

  const submitRes = await axios.post(
    "https://api.replicate.com/v1/predictions",
    {
      version: "2e4785a4d80dadf580077b2244c8d7c05d8e3faac04a04c02d8e099dd2876789",
      input: {
        image: referenceImageUrl,
        prompt,
        negative_prompt: NEGATIVE_PROMPT,
        num_inference_steps: 35,
        guidance_scale: 7.5,
        ip_adapter_scale: 0.8,
        controlnet_conditioning_scale: 0.8,
        enable_pose_controlnet: true,
        pose_strength: 0.4,
        enhance_nonface_region: true,
        output_format: "png",
        output_quality: 100,
        disable_safety_checker: false,
        face_detection_input_width: 640,
        face_detection_input_height: 640,
      },
    },
    {
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: "wait" },
      timeout: 65000,
    }
  );

  if (submitRes.data?.status === "succeeded" && submitRes.data?.output?.length) {
    return downloadReplicateOutput(submitRes.data.output[0]);
  }

  const predictionId = submitRes.data?.id;
  if (!predictionId) throw new Error("Replicate did not return prediction ID");

  log.info("ImageGen", `[InstantID] Polling: ${predictionId}`);
  const pollUrl = `https://api.replicate.com/v1/predictions/${predictionId}`;

  for (let i = 0; i < 48; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const poll = await axios.get(pollUrl, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 15000,
    });
    const { status, output, error } = poll.data;
    log.info("ImageGen", `[InstantID] ${status} (${i + 1}/48)`);
    if (status === "succeeded" && output?.length) return downloadReplicateOutput(output[0]);
    if (status === "failed") throw new Error(`InstantID failed: ${error || "unknown"}`);
  }
  throw new Error("InstantID timed out after 4 minutes");
};

const downloadReplicateOutput = async (outputUrl) => {
  const res = await axios.get(outputUrl, {
    responseType: "arraybuffer",
    timeout: 30000,
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  const base64 = Buffer.from(res.data).toString("base64");
  const ct = res.headers["content-type"] || "image/png";
  const ext = ct.includes("webp") ? "webp" : ct.includes("jpeg") ? "jpeg" : "png";
  log.success("ImageGen", "[InstantID] Done ✓");
  return { imageData: `data:image/${ext};base64,${base64}`, generatedBy: "instantid-replicate" };
};

// ─── GENERAL IMAGE GENERATION ─────────────────────────────────────────────────
const generateImage = async (prompt) => {
  // Try HF first, then Pollinations with multi-model retry
  try {
    const result = await generateViaHuggingFace(prompt, false);
    log.success("ImageGen", "HF FLUX succeeded");
    return result;
  } catch (err) {
    log.warn("ImageGen", `HF failed (${err.message})`);
  }

  // Multi-sampler retry: try each Pollinations model
  for (let i = 0; i < POLLINATIONS_MODELS.length; i++) {
    try {
      const result = await generateViaPollinationsAI(prompt, i);
      log.success("ImageGen", `Pollinations [${POLLINATIONS_MODELS[i].model}] succeeded`);
      return result;
    } catch (err) {
      log.warn("ImageGen", `Pollinations model ${i} failed: ${err.message}`);
    }
  }

  throw new Error("All image generation methods failed");
};

// ─── CELEBRITY IMAGE GENERATION ───────────────────────────────────────────────
const generateCelebrityImage = async (prompt, referenceImageUrl = null) => {
  log.info("ImageGen", "[CELEBRITY] Starting identity-embedding pipeline...");

  // 1. Replicate InstantID (best identity accuracy)
  if (process.env.REPLICATE_API_KEY && referenceImageUrl) {
    try {
      const result = await generateViaReplicateInstantID(prompt, referenceImageUrl);
      log.success("ImageGen", "[CELEBRITY] InstantID succeeded");
      return result;
    } catch (err) {
      log.warn("ImageGen", `[CELEBRITY] InstantID failed: ${err.message}`);
    }
  }

  // 2. HF SDXL (good celebrity knowledge)
  try {
    const result = await generateViaHuggingFace(prompt, true);
    log.success("ImageGen", "[CELEBRITY] SDXL succeeded");
    return result;
  } catch (err) {
    log.warn("ImageGen", `[CELEBRITY] SDXL failed: ${err.message}`);
  }

  // 3. Multi-sampler Pollinations retry
  for (let i = 0; i < POLLINATIONS_MODELS.length; i++) {
    try {
      const result = await generateViaPollinationsAI(prompt, i);
      log.success("ImageGen", `[CELEBRITY] Pollinations [${POLLINATIONS_MODELS[i].model}] succeeded`);
      return result;
    } catch (err) {
      log.warn("ImageGen", `[CELEBRITY] Pollinations model ${i} failed: ${err.message}`);
    }
  }

  throw new Error("All celebrity generation methods failed");
};

module.exports = { generateImage, generateCelebrityImage, NEGATIVE_PROMPT };
