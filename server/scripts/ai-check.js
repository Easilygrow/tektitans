// Deploy check: shows which Claude model the API uses and writes one test question with it.
// Run from server/: node scripts/ai-check.js   (reads server/.env; costs a fraction of a cent)
require('dotenv').config();
const { generateQuestions, MODEL } = require('../src/utils/ai');

(async () => {
  console.log(`AI model: ${MODEL}${process.env.ANTHROPIC_MODEL ? ' (from ANTHROPIC_MODEL in .env)' : ' (code default)'}`);
  if (!process.env.ANTHROPIC_API_KEY) { console.log('AI check skipped: ANTHROPIC_API_KEY is not set.'); return; }
  const t = Date.now();
  const out = await generateQuestions({ skill: 'Java', difficulty: 'easy', count: 1 });
  const q = (out.questions || out)[0];
  console.log(`AI check OK in ${((Date.now() - t) / 1000).toFixed(1)}s: ${q ? q.text : JSON.stringify(out).slice(0, 200)}`);
})().catch((e) => { console.log(`AI check FAILED: ${e.status || ''} ${e.message}`); process.exitCode = 1; });
