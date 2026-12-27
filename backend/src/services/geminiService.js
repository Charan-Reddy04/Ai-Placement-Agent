import { GoogleGenAI } from '@google/genai';
import env from '../config/env.js';

let geminiClient = null;

function initGeminiClient() {
  if (
    env.GEMINI_API_KEY &&
    env.GEMINI_API_KEY.trim() !== '' &&
    !env.GEMINI_API_KEY.includes('your_')
  ) {
    try {
      geminiClient = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY.trim() });
    } catch (err) {
      console.warn('[GeminiService]: Could not initialize GoogleGenAI SDK:', err.message);
      geminiClient = null;
    }
  } else {
    geminiClient = null;
  }
}

initGeminiClient();

export const hasLiveGeminiKey = () => {
  if (!geminiClient) {
    initGeminiClient();
  }
  return (
    !!geminiClient &&
    !!env.GEMINI_API_KEY &&
    env.GEMINI_API_KEY.trim() !== '' &&
    !env.GEMINI_API_KEY.includes('your_')
  );
};

function buildGeminiRequest({ messages = [], temperature = 0.2, max_tokens = 800, responseFormat = null }) {
  const systemParts = [];
  const contents = [];

  for (const msg of messages) {
    if (!msg || !msg.content) continue;
    if (msg.role === 'system') {
      systemParts.push(String(msg.content));
    } else {
      contents.push({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(msg.content) }],
      });
    }
  }

  const config = {
    temperature,
    maxOutputTokens: max_tokens,
  };

  if (systemParts.length > 0) {
    config.systemInstruction = systemParts.join('\n\n');
  }

  if (responseFormat && responseFormat.type === 'json_object') {
    config.responseMimeType = 'application/json';
  }

  return { contents, config };
}

// Generic LLM completion with automatic fallback across Gemini models
export const callGeminiChat = async ({
  messages,
  temperature = 0.2,
  max_tokens = 800,
  responseFormat = null,
}) => {
  if (!hasLiveGeminiKey()) {
    return null;
  }

  const candidateModels = Array.from(
    new Set([
      env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-3.5-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
    ].filter(Boolean))
  );

  const { contents, config } = buildGeminiRequest({
    messages,
    temperature,
    max_tokens,
    responseFormat,
  });

  for (const modelToUse of candidateModels) {
    try {
      const response = await geminiClient.models.generateContent({
        model: modelToUse,
        contents,
        config,
      });

      const text = response?.text;
      if (text && text.trim() !== '') {
        return { content: text };
      }
    } catch (err) {
      console.warn(
        `[GeminiService]: Model '${modelToUse}' returned error (${err.status || ''} ${err.message?.slice(0, 150)}). Trying fallback model...`
      );
    }
  }

  console.warn('[GeminiService]: All Gemini models exhausted. Falling back to local agent reasoning.');
  return null;
};

export default {
  hasLiveGeminiKey,
  callGeminiChat,
};
