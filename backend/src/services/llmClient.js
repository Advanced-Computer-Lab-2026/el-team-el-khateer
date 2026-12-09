// Owner: M2 | SchedulePal (Sprint 3 extra feature)
// The ONLY file that talks to the LLM provider (Groq, OpenAI-compatible chat completions API).
// To change provider later, change this file only: the parser just calls completeJson({ system, user }).
// Uses Node's built-in fetch (Node 18+), so no extra npm package.
//
// Config in backend/.env (NEVER in .env.example, never in the frontend):
//   GROQ_API_KEY=...                          required; without it SchedulePal answers 503 and the app keeps working
//   GROQ_MODEL=openai/gpt-oss-120b            optional (list your key's models: GET https://api.groq.com/openai/v1/models)
//   SCHEDULEPAL_TIMEOUT_MS=15000              optional
const { HttpError } = require('../middleware/errorHandler');

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const FALLBACK_MESSAGE = "SchedulePal couldn't answer right now. Please use the form below.";

// Sends one request and returns the parsed JSON object the model replied with.
async function completeJson({ system, user }) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new HttpError(503, 'SchedulePal is not set up on this server. Please use the form below.');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(process.env.SCHEDULEPAL_TIMEOUT_MS) || 15000);

  let res;
  let data;
  try {
    res = await fetch(GROQ_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        response_format: { type: 'json_object' }, // JSON mode: the reply is a single JSON object
        temperature: 0.2, // low = the same sentence gives the same preferences
        max_completion_tokens: 1500,
      }),
    });
    data = await res.json().catch(() => ({}));
  } catch (err) {
    // Timeout or no network. Never log the key or the student's text, only the kind of failure.
    console.error('[schedulepal] LLM call failed:', err.name);
    throw new HttpError(502, FALLBACK_MESSAGE);
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    console.error('[schedulepal] LLM call failed: HTTP', res.status, data?.error?.code || '');
    if (res.status === 401 || res.status === 403) {
      throw new HttpError(503, 'SchedulePal is not set up correctly on this server. Please use the form below.');
    }
    if (res.status === 429) {
      throw new HttpError(503, 'SchedulePal is busy right now. Please try again in a minute or use the form below.');
    }
    // 400 json_validate_failed (the model broke JSON mode), 5xx, ...
    throw new HttpError(502, FALLBACK_MESSAGE);
  }

  const choice = data.choices?.[0];
  if (choice?.finish_reason === 'length') {
    console.error('[schedulepal] reply was cut off (length)');
    throw new HttpError(502, FALLBACK_MESSAGE);
  }
  try {
    return JSON.parse(choice?.message?.content || '');
  } catch {
    console.error('[schedulepal] reply was not valid JSON');
    throw new HttpError(502, FALLBACK_MESSAGE);
  }
}

module.exports = { completeJson };
