// services/geminiService.js
const { GoogleGenerativeAI } = require("@google/generative-ai");

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Model fallback chain — tries each in order
const MODELS = ["gemini-2.0-flash-lite", "gemini-2.0-flash", "gemini-flash-latest"];

const generateChatResponse = async (messages) => {
  const history = messages.slice(0, -1).map((msg) => ({
    role: msg.role === "user" ? "user" : "model",
    parts: [{ text: msg.content }],
  }));
  const lastMessage = messages[messages.length - 1];

  for (const modelName of MODELS) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const model = genAI.getGenerativeModel({
          model: modelName,
          generationConfig: { maxOutputTokens: 2048, temperature: 0.7 },
        });
        const chat = model.startChat({ history });
        const result = await chat.sendMessage(lastMessage.content);
        return result.response.text();
      } catch (err) {
        const is429 = err.message?.includes("429");
        const is404 = err.message?.includes("404");

        if (is404) break; // try next model immediately

        if (is429 && attempt < 2) {
          // Extract retry delay from error message if available
          const delayMatch = err.message?.match(/retryDelay.*?(\d+)s/);
          const waitSec = delayMatch ? parseInt(delayMatch[1]) + 2 : 15;
          console.warn(`[Chat] 429 on ${modelName}, waiting ${waitSec}s (attempt ${attempt + 1})`);
          await sleep(waitSec * 1000);
          continue;
        }

        if (!is429) throw err; // non-quota error, throw immediately
      }
    }
  }

  // All models exhausted — return a helpful fallback instead of crashing
  return "I'm temporarily unavailable due to API rate limits. Please try again in a minute.";
};

module.exports = { generateChatResponse };
