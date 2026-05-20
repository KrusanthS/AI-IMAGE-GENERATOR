// services/faceRefinementService.js
const axios = require("axios");
const log = require("./loggingService");

// CodeFormer via HuggingFace Space — preserves identity, restores quality
// Unlike GFPGAN which beautifies faces (altering identity), CodeFormer
// uses a codebook-based approach that maintains the person's actual features
const CODEFORMER_URL = "https://sczhou-codeformer.hf.space/run/predict";

/**
 * Refines a generated face image using CodeFormer.
 *
 * @param {string} base64ImageData - base64 data URI of the generated image
 * @param {object} options
 * @param {number} options.identityWeight - 0.0 to 1.0, higher = more identity preservation (default 0.8)
 *   0.0 = maximum quality enhancement (may alter identity)
 *   1.0 = maximum identity preservation (less enhancement)
 *   0.8 = best balance for celebrity face accuracy
 */
const refineFace = async (base64ImageData, options = {}) => {
  const identityWeight = options.identityWeight ?? 0.8;
  log.info("FaceRefine", `Sending to CodeFormer (identity_weight=${identityWeight})...`);

  try {
    const base64 = base64ImageData.replace(/^data:image\/\w+;base64,/, "");

    const res = await axios.post(
      CODEFORMER_URL,
      {
        data: [
          `data:image/png;base64,${base64}`,
          identityWeight,  // fidelity_weight: controls identity vs quality tradeoff
          true,            // background_enhance
          true,            // face_upsample
          2,               // upscale factor
        ],
      },
      {
        headers: { "Content-Type": "application/json" },
        timeout: 90000,
      }
    );

    const refined = res.data?.data?.[0];
    if (!refined || typeof refined !== "string") {
      throw new Error("Invalid CodeFormer output");
    }

    log.success("FaceRefine", `CodeFormer complete (identity_weight=${identityWeight})`);
    return refined;
  } catch (err) {
    log.warn("FaceRefine", `CodeFormer unavailable (${err.message}), using original image`);
    return base64ImageData;
  }
};

module.exports = { refineFace };
