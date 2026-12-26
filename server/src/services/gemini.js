const env = require('../config/env');

async function generateWithGemini({
  systemInstruction,
  prompt,
  temperature = 0.2,
  maxOutputTokens = 180,
  responseMimeType = 'text/plain',
  timeoutMs = 5000,
}) {
  if (!env.geminiApiKey) {
    return { ok: false, reason: 'GEMINI_API_KEY not configured' };
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    env.geminiModel
  )}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;

  const body = {
    contents: [
      {
        role: 'user',
        parts: [{ text: prompt }],
      },
    ],
    generationConfig: {
      temperature,
      maxOutputTokens,
      responseMimeType,
    },
  };

  if (systemInstruction) {
    body.systemInstruction = {
      parts: [{ text: systemInstruction }],
    };
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      return { ok: false, reason: `Gemini HTTP ${response.status}` };
    }

    const data = await response.json();
    const parts = data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts)
      ? parts
          .map((p) => p.text || '')
          .join('')
          .trim()
      : '';

    if (!text) {
      return { ok: false, reason: 'Empty Gemini response' };
    }

    return { ok: true, text };
  } catch (err) {
    return { ok: false, reason: err.message || 'Gemini request failed' };
  }
}

module.exports = {
  generateWithGemini,
};
