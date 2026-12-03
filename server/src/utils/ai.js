// Generates draft MCQ questions with Claude. Drafts are returned to the admin for review, never saved here.
const Anthropic = require('@anthropic-ai/sdk');
const { HttpError } = require('./http');

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';

const SCHEMA = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          topic: { type: 'string' },
          difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
          text: { type: 'string' },
          options: { type: 'array', items: { type: 'string' } },
          correctIndex: { type: 'integer' },
          explanation: { type: 'string' }
        },
        required: ['topic', 'difficulty', 'text', 'options', 'correctIndex', 'explanation'],
        additionalProperties: false
      }
    }
  },
  required: ['questions'],
  additionalProperties: false
};

const SYSTEM = `You write multiple-choice questions for skill tests that tech freshers take when applying for jobs.
Each question has exactly 4 options, exactly one of which is correct. correctIndex is the 0-based index of the correct option.
Questions test practical understanding a fresher should have, not trivia. Keep question text under 300 characters and options short.
Wrong options must be plausible but clearly wrong to someone who knows the topic. Vary which position holds the correct answer.
Do not repeat any question the user lists as already in the bank. The explanation (one or two sentences) says why the correct option is right.`;

let client;
function getClient() {
  // The zero-arg client reads ANTHROPIC_API_KEY, or an `ant auth login` profile.
  if (!client) client = new Anthropic();
  return client;
}

async function generateQuestions({ skill, topic, difficulty, count, existing = [] }) {
  const lines = [
    `Write ${count} ${difficulty === 'mixed' ? 'questions of mixed difficulty (easy, medium and hard)' : `${difficulty} questions`} on ${skill}.`,
    topic ? `Focus on this topic: ${topic}. Use it as the topic field.` : 'Set the topic field to a short sub-topic name for each question.',
    existing.length ? `Already in the bank (do not repeat these):\n${existing.map((t) => `- ${t}`).join('\n')}` : ''
  ];

  let response;
  try {
    response = await getClient().beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      output_config: { format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: lines.filter(Boolean).join('\n\n') }]
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new HttpError(503, 'AI is not set up: the Anthropic API key is missing or invalid. Set ANTHROPIC_API_KEY in server/.env.');
    if (err instanceof Anthropic.RateLimitError) throw new HttpError(429, 'AI is busy right now. Try again in a minute.');
    if (err instanceof Anthropic.APIError) { console.error('Anthropic API error', err.status, err.message); throw new HttpError(502, 'AI generation failed. Try again.'); }
    if (/credential|api key|apiKey|authToken/i.test(String(err && err.message))) throw new HttpError(503, 'AI is not set up. Set ANTHROPIC_API_KEY in server/.env and restart the server.');
    throw err;
  }

  if (response.stop_reason === 'refusal') throw new HttpError(422, 'The AI declined this request. Try a different skill or topic.');
  if (response.stop_reason === 'max_tokens') throw new HttpError(422, 'Too many questions for one request. Ask for fewer.');
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new HttpError(502, 'The AI returned an unreadable answer. Try again.'); }

  // Keep only well-formed drafts; the admin reviews these before saving.
  return (parsed.questions || [])
    .map((q) => ({
      skill,
      topic: String(q.topic || topic || '').trim() || undefined,
      difficulty: ['easy', 'medium', 'hard'].includes(q.difficulty) ? q.difficulty : 'easy',
      text: String(q.text || '').trim(),
      options: (q.options || []).map((o) => String(o).trim()).filter(Boolean).slice(0, 6),
      correctIndex: Number(q.correctIndex),
      explanation: String(q.explanation || '').trim() || undefined
    }))
    .filter((q) => q.text && q.options.length >= 2 && Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < q.options.length);
}

module.exports = { generateQuestions };
