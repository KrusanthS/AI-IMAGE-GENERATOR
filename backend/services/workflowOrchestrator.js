// services/workflowOrchestrator.js
const { detectEntity } = require("./entityDetectionService");
const { resolveIdentity } = require("./identityResolverService");
const { fetchReferenceImages } = require("./internetImageFetcher");
const { validateReferenceImages } = require("./referenceImageValidator");
const { generatePrompt, generateCelebrityPrompt } = require("./promptGeneratorService");
const { generateImage, generateCelebrityImage } = require("./imageGenerationService");
const { applyIdentityControl } = require("./identityControlService");
const { refineFace } = require("./faceRefinementService");
const { uploadImage } = require("./cloudStorageService");
const { retry } = require("./retryHandler");
const identityCache = require("./identityCache");
const resultCache = require("./resultCache");
const log = require("./loggingService");

const withTimeout = (fn, ms, label) =>
  Promise.race([
    fn(),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000}s`)), ms)
    ),
  ]);

// Emit progress update to job queue
const progress = (onStep, pct, step) => {
  log.info("Pipeline", `[${pct}%] ${step}`);
  if (onStep) onStep({ progress: pct, step });
};

// Basic output validation — check image is not corrupted/empty
const validateOutput = (imageData) => {
  if (!imageData || typeof imageData !== "string") return false;
  if (imageData.length < 1000) return false; // too small = corrupted
  if (!imageData.startsWith("data:image/")) return false;
  return true;
};

// ─── GENERAL PIPELINE ─────────────────────────────────────────────────────────
const runGeneralPipeline = async (entity, userInput, onStep) => {
  progress(onStep, 20, "Enhancing prompt...");
  const enhancedPrompt = await withTimeout(
    () => generatePrompt(entity, userInput),
    30000, "PromptGeneration"
  ).catch(() => `${userInput}, highly detailed, ultra quality, cinematic, 4K`);

  progress(onStep, 50, "Generating image...");
  const { imageData, generatedBy } = await retry(
    () => withTimeout(() => generateImage(enhancedPrompt), 150000, "ImageGeneration"),
    { label: "ImageGen", retries: 2, delay: 3000 }
  );

  if (!validateOutput(imageData)) throw new Error("Generated image failed quality validation");

  progress(onStep, 85, "Uploading to cloud...");
  const { url: imageUrl, isBase64 } = await withTimeout(
    () => uploadImage(imageData), 30000, "CloudStorage"
  ).catch(() => ({ url: imageData, isBase64: true }));

  progress(onStep, 100, "Complete");
  return {
    imageUrl, isBase64,
    prompt: enhancedPrompt,
    identity: { name: entity.subject, found: false },
    generatedBy, referenceCount: 0,
  };
};

// ─── CELEBRITY PIPELINE ───────────────────────────────────────────────────────
const runCelebrityPipeline = async (entity, userInput, onStep) => {
  const name = entity.name;

  // Check identity cache first
  let identity, validImages, cachedFaceProfile;
  const cached = identityCache.get(name);

  if (cached) {
    progress(onStep, 15, `Identity loaded from cache: ${name}`);
    identity = cached.identity;
    validImages = cached.validImages;
    cachedFaceProfile = cached.faceProfile;
    log.success("Pipeline", `[CACHE HIT] Identity cache for: ${name}`);
  } else {
    // Step 1: Identity Resolution
    progress(onStep, 10, "Resolving identity...");
    identity = await withTimeout(
      () => resolveIdentity(name), 15000, "IdentityResolution"
    ).catch(() => ({ name, description: "", profession: "public figure", nationality: "", extract: "", found: false }));

    // Step 2: Reference Image Fetch
    progress(onStep, 20, "Fetching reference images...");
    const rawImages = await withTimeout(
      () => fetchReferenceImages(identity), 25000, "ImageFetch"
    ).catch(() => []);

    // Step 3: Validate + Quality Score
    progress(onStep, 30, `Validating ${rawImages.length} reference images...`);
    validImages = await withTimeout(
      () => validateReferenceImages(rawImages), 30000, "ImageValidation"
    ).catch(() => []);

    // Cache identity data for future requests
    identityCache.set(name, { identity, validImages, faceProfile: null });
  }

  // Step 4: Prompt Generation
  progress(onStep, 40, "Generating cinematic prompt...");
  const basePrompt = await withTimeout(
    () => generateCelebrityPrompt(entity, userInput, identity),
    30000, "PromptGeneration"
  ).catch(() => `${name}, ${userInput}, photorealistic, cinematic lighting, 85mm lens, 8K`);

  // Step 5: Multi-image Identity Control (face averaging)
  progress(onStep, 55, `Applying identity control (${validImages.length} reference images)...`);
  const enrichedPrompt = await withTimeout(
    () => applyIdentityControl(basePrompt, validImages),
    60000, "IdentityControl"
  ).catch(() => basePrompt);

  // Update cache with face profile
  if (!cached) {
    const currentCache = identityCache.get(name);
    if (currentCache) identityCache.set(name, { ...currentCache, faceProfile: enrichedPrompt });
  }

  // Step 6: Image Generation with multi-sampler retry
  const bestReferenceUrl = validImages.length > 0 ? validImages[0].url : null;
  progress(onStep, 65, `Generating image${bestReferenceUrl ? " with InstantID" : " with FLUX"}...`);

  let imageData, generatedBy;
  // Multi-sampler retry: if first attempt fails, try again with different approach
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const result = await withTimeout(
        () => generateCelebrityImage(enrichedPrompt, bestReferenceUrl),
        200000, "ImageGeneration"
      );
      imageData = result.imageData;
      generatedBy = result.generatedBy;

      if (!validateOutput(imageData)) throw new Error("Output failed quality validation");
      break;
    } catch (err) {
      log.warn("Pipeline", `Generation attempt ${attempt}/3 failed: ${err.message}`);
      if (attempt === 3) throw err;
      progress(onStep, 65, `Retrying generation (attempt ${attempt + 1}/3)...`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }

  // Step 7: Face Refinement (CodeFormer)
  progress(onStep, 82, "Refining face with CodeFormer...");
  const refinedImage = await withTimeout(
    () => refineFace(imageData, { identityWeight: 0.8 }),
    90000, "FaceRefinement"
  ).catch(() => {
    log.warn("Pipeline", "CodeFormer unavailable, using original");
    return imageData;
  });

  // Step 8: Upload
  progress(onStep, 92, "Uploading to cloud...");
  const { url: imageUrl, isBase64 } = await withTimeout(
    () => uploadImage(refinedImage), 30000, "CloudStorage"
  ).catch(() => ({ url: refinedImage, isBase64: true }));

  progress(onStep, 100, "Complete");
  log.success("Pipeline", `Celebrity pipeline done! generatedBy=${generatedBy}`);

  return {
    imageUrl, isBase64,
    prompt: enrichedPrompt,
    identity, generatedBy,
    referenceCount: validImages.length,
  };
};

// ─── MAIN ENTRY ───────────────────────────────────────────────────────────────
const runPipeline = async (userInput, onStep) => {
  log.info("Pipeline", `Starting: "${userInput}"`);

  // Check result cache first
  const cachedResult = await resultCache.get(userInput);
  if (cachedResult) {
    progress(onStep, 100, "Loaded from cache");
    return cachedResult;
  }

  // Detect entity type
  progress(onStep, 5, "Analyzing prompt...");
  const entity = await withTimeout(
    () => detectEntity(userInput), 15000, "EntityDetection"
  ).catch(() => ({ type: "scene", name: null, subject: userInput.trim(), style: null, found: false }));

  log.info("Pipeline", `Detected: type=${entity.type}, name=${entity.name || "none"}`);

  let result;
  if (entity.type === "celebrity" && entity.name) {
    log.info("Pipeline", "→ Celebrity Pipeline");
    result = await runCelebrityPipeline(entity, userInput, onStep);
  } else {
    log.info("Pipeline", "→ General Pipeline");
    result = await runGeneralPipeline(entity, userInput, onStep);
  }

  // Cache the result
  resultCache.set(userInput, result);
  return result;
};

module.exports = { runPipeline };
