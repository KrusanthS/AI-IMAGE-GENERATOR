// services/cloudStorageService.js
const axios = require("axios");
const FormData = require("form-data");
const log = require("./loggingService");

const uploadImage = async (base64ImageData) => {
  log.info("Storage", "Uploading image to ImgBB...");

  try {
    const IMGBB_KEY = process.env.IMGBB_API_KEY;

    if (!IMGBB_KEY) {
      log.warn("Storage", "No IMGBB_API_KEY — returning base64 as fallback");
      return { url: base64ImageData, isBase64: true };
    }

    // Strip data URI prefix
    const base64 = base64ImageData.replace(/^data:image\/\w+;base64,/, "");

    const form = new FormData();
    form.append("image", base64);

    const res = await axios.post(
      `https://api.imgbb.com/1/upload?key=${IMGBB_KEY}`,
      form,
      { headers: form.getHeaders(), timeout: 30000 }
    );

    const url = res.data?.data?.url;
    if (!url) throw new Error("No URL in ImgBB response");

    log.success("Storage", `Image uploaded: ${url}`);
    return { url, isBase64: false };
  } catch (err) {
    log.error("Storage", "ImgBB upload failed, returning base64", err);
    return { url: base64ImageData, isBase64: true };
  }
};

module.exports = { uploadImage };
