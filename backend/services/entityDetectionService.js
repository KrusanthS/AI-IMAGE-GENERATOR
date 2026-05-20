// services/entityDetectionService.js
const { GoogleGenerativeAI } = require("@google/generative-ai");
const log = require("./loggingService");

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const MODELS = ["gemini-2.0-flash-lite", "gemini-2.0-flash", "gemini-flash-latest"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Analyzes the user prompt and returns:
 *  - type: "celebrity" | "person" | "scene" | "object" | "animal" | "abstract"
 *  - name: person name if type is celebrity/person, otherwise null
 *  - subject: main subject of the image
 *  - style: detected art style (or null)
 *  - found: true if a real named person was detected
 */
const detectEntity = async (userInput) => {
  log.info("NER", `Analyzing prompt: "${userInput}"`);

  const prompt = `Analyze this image generation request and return ONLY a JSON object.

Input: "${userInput}"

Classify the prompt into one of these types:
- "celebrity": a real famous/public person by name (e.g. Elon Musk, Virat Kohli, Taylor Swift)
- "person": a generic human (e.g. a boy, old man, businesswoman, anime girl)
- "scene": landscape, environment, nature, cityscape, fantasy world
- "object": product, vehicle, gadget, furniture, food
- "animal": any animal or creature
- "abstract": abstract art, patterns, concepts

Return JSON:
{
  "type": "<type>",
  "name": "<full person name if celebrity, else null>",
  "subject": "<main subject in 3-5 words>",
  "style": "<art style if mentioned, else null>",
  "found": <true if real named person, else false>
}

Raw JSON only, no explanation.`;

  for (const modelName of MODELS) {
    try {
      const model = genAI.getGenerativeModel({ model: modelName });
      const result = await model.generateContent(prompt);
      const text = result.response.text().trim().replace(/```json|```/g, "");
      const parsed = JSON.parse(text);
      log.success("NER", `Type: ${parsed.type}, Subject: ${parsed.subject}`);
      return parsed;
    } catch (err) {
      const is429 = err.message?.includes("429");
      const is404 = err.message?.includes("404");
      if (is429 || is404) {
        log.warn("NER", `${modelName} unavailable, trying next...`);
        if (is429) await sleep(3000);
        continue;
      }
      break;
    }
  }

  // Fallback: treat as general scene
  log.warn("NER", "Gemini unavailable, defaulting to scene type");
  return { type: "scene", name: null, subject: userInput.trim(), style: null, found: false };
};

module.exports = { detectEntity };
