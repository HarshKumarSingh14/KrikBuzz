const { generateWithGemini } = require('./gemini');

// Baseline deterministic profanity/abuse/hate/harassment patterns used both as a fast pre-check
// and as an offline fallback if Gemini API is unavailable or rate-limited.
const BLOCKED_PATTERNS = [
  /\b(fuck|fucking|fucked|fucker|shit|bullshit|bitch|asshole|bastard|dick|cock|pussy|cunt|whore|slut|motherfucker|mc|bc|chutiya|madarchod|behenchod|bhosdike|harami|kamina|gaandu|randi)\b/i,
  /\b(kill yourself|kys|go die|i will kill|hope you die|shoot you)\b/i,
  /\b(retard|retarded|faggot|nigger|nigga|kike|spic|chink|paki)\b/i,
  /\b(you are (stupid|idiot|moron|trash|pathetic|useless)|shut up idiot)\b/i,
];

function localModerationCheck(text) {
  for (const pattern of BLOCKED_PATTERNS) {
    if (pattern.test(text)) {
      return {
        allowed: false,
        reason: 'Message blocked: contains profanity, abuse, harassment, or hate speech.',
      };
    }
  }
  return { allowed: true, reason: null };
}

async function moderateChatMessage(text) {
  const baseline = localModerationCheck(text);
  if (!baseline.allowed) {
    return baseline;
  }

  const aiResult = await generateWithGemini({
    systemInstruction:
      'You are a strict live cricket fan-chat content moderator. Block messages containing abuse, hate speech, slurs, harassment, threats, or profanity. Allow normal cricket excitement and friendly banter (e.g., "Kohli is killing it!", "What a catch!", "Terrible shot!"). Respond strictly as JSON: {"allowed": boolean, "reason": string}.',
    prompt: `Moderate this fan chat message:\n"""\n${text}\n"""`,
    temperature: 0,
    maxOutputTokens: 100,
    responseMimeType: 'application/json',
    timeoutMs: 5000,
  });

  if (aiResult.ok) {
    try {
      const parsed = JSON.parse(aiResult.text);
      if (typeof parsed.allowed === 'boolean') {
        if (!parsed.allowed) {
          return {
            allowed: false,
            reason:
              parsed.reason ||
              'Message blocked by AI moderation: violates community guidelines.',
          };
        }
        return { allowed: true, reason: null };
      }
    } catch {
      // Fall through to baseline result if JSON parsing fails
    }
  }

  return baseline;
}

module.exports = {
  moderateChatMessage,
  localModerationCheck,
};
