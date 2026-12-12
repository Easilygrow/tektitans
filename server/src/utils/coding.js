// Coding practice (HackerRank-style): AI writes a function-based problem (data structures and algorithms) for a level, with a reference
// solution in JavaScript. The reference runs on the server (codeRunner) to work out the expected output of every
// test, so expected answers never come from the AI's guess. Candidates' own code runs in their browser.
const { askJson } = require('./ai');
const { HttpError } = require('./http');
const { runJs, runSql } = require('./codeRunner');
const { cleanTables, cleanDataset } = require('./sqlData');

const LANGUAGES = ['javascript', 'python', 'sql'];
const LANGUAGE_NAMES = { javascript: 'JavaScript', python: 'Python', sql: 'SQL' };
const MIN_TESTS = 5;

const str = { type: 'string' };
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const SCHEMA = obj({
  title: str, topic: str, statement: str,
  functionName: str,
  params: { type: 'array', items: obj({ name: str, type: str, description: str }) },
  returnType: str, returnDescription: str,
  constraints: { type: 'array', items: str },
  compare: { type: 'string', enum: ['exact', 'unordered', 'float'] },
  examples: { type: 'array', items: obj({ args: str, explanation: str }) },
  tests: { type: 'array', items: obj({ args: str }) },
  solutionJs: str
});

const LEVEL_WORDS = {
  easy: 'easy (a fresher can solve it in 10 to 15 minutes: loops, strings, arrays, maps)',
  medium: 'medium (20 to 30 minutes: sorting, two pointers, hashing, recursion, simple dynamic programming)',
  hard: 'hard (30 to 45 minutes: graphs, dynamic programming, greedy proofs, efficient algorithms)'
};

const SYSTEM = `You write coding practice problems, like HackerRank or LeetCode, for a job portal in India used by tech students and freshers.
The candidate writes ONE function in JavaScript or Python. Inputs come as the function's arguments and the answer is its return value (no reading input, no printing).
- functionName is snake_case and the same in both languages. params use plain JSON types only: integer, number, string, boolean, arrays of these, or arrays of arrays. returnType is one of those types too.
- The problem is general problem solving (data structures and algorithms: arrays, strings, hashing, sorting, searching, stacks, queues, recursion, dynamic programming, graphs, math), like HackerRank. Vary the topic between problems.
- statement explains the task clearly in two to five short paragraphs, often with a short real-life story. Use \`backticks\` for names and values. Do not include the examples in the statement.
- constraints: input sizes and value ranges (three to five short lines).
- compare: exact (default), unordered (the answer is a list whose order does not matter) or float (decimal answer, compared to 1e-6).
- examples: two or three. args is a JSON array of the arguments, for example [[2,7,11,15], 9]. explanation is one or two sentences.
- tests: ten more hidden tests as JSON arrays of arguments, covering edge cases (empty input, one element, duplicates, negatives, large values within the constraints).
- solutionJs: a correct, efficient JavaScript solution: one plain function declaration named functionName (helpers may be declared inside it), with no imports, console calls or I/O.
Make every problem different from the ones listed as already used.`;

const parseArgs = (s) => {
  try { const v = JSON.parse(s); return Array.isArray(v) ? v : null; } catch { return null; }
};
const clip = (v, n) => String(v || '').trim().slice(0, n);

// A new problem for this level. language: the one the candidate will use first. existing: titles the candidate already had.
async function generateProblem({ level, language = 'javascript', existing = [] }) {
  const out = await askJson({
    system: SYSTEM,
    prompt: [`The candidate will solve it in ${LANGUAGE_NAMES[language] || 'JavaScript'}.`, `Level: ${LEVEL_WORDS[level] || LEVEL_WORDS.easy}`,
      existing.length ? `Already used (write a different problem):\n${existing.map((t) => `- ${t}`).join('\n')}` : ''].filter(Boolean).join('\n\n'),
    schema: SCHEMA,
    effort: 'medium'
  });
  const fn = String(out.functionName || '').trim();
  if (!/^[a-z_][a-z0-9_]{0,40}$/.test(fn)) throw new HttpError(502, 'The AI wrote an unusable problem. Try again.');
  const params = (out.params || []).slice(0, 6).map((p) => ({ name: clip(p.name, 30).replace(/[^\w]/g, '') || 'x', type: clip(p.type, 40), description: clip(p.description, 200) }));

  const examples = (out.examples || []).map((e) => ({ args: parseArgs(e.args), explanation: clip(e.explanation, 400) })).filter((e) => e.args && e.args.length === params.length).slice(0, 3);
  const hidden = (out.tests || []).map((t) => parseArgs(t.args)).filter((a) => a && a.length === params.length).slice(0, 12);
  const all = [...examples.map((e) => e.args), ...hidden];
  if (examples.length < 1 || all.length < MIN_TESTS) throw new HttpError(502, 'The AI wrote too few tests. Try again.');

  // Expected outputs come from running the reference solution, not from the AI.
  const run = await runJs({ code: String(out.solutionJs || '').slice(0, 20000), fn, cases: all });
  if (run.error || !run.results) throw new HttpError(502, 'The AI solution did not run. Try again.');
  const tests = all.map((args, i) => ({ args, expected: run.results[i] && run.results[i].ok ? run.results[i].value : undefined, sample: i < examples.length }));
  const good = tests.filter((t) => t.expected !== undefined && t.expected !== null && JSON.stringify(t.args).length < 20000);
  if (good.filter((t) => t.sample).length < 1 || good.length < MIN_TESTS) throw new HttpError(502, 'The AI tests did not check out. Try again.');

  return {
    title: clip(out.title, 120), topic: clip(out.topic, 80), statement: clip(out.statement, 4000),
    functionName: fn, params, returnType: clip(out.returnType, 40), returnDescription: clip(out.returnDescription, 200),
    constraints: (out.constraints || []).map((c) => clip(c, 200)).filter(Boolean).slice(0, 6),
    compare: ['exact', 'unordered', 'float'].includes(out.compare) ? out.compare : 'exact',
    examples: examples.map((e) => ({ ...e, expected: good.find((t) => t.sample && JSON.stringify(t.args) === JSON.stringify(e.args))?.expected })).filter((e) => e.expected !== undefined),
    tests: good.map(({ args, expected, sample }) => ({ args, expected, sample }))
  };
}

// ---------- SQL track ----------
const SQL_SCHEMA = obj({
  title: str, topic: str, statement: str,
  tables: { type: 'array', items: obj({ name: str, columns: { type: 'array', items: obj({ name: str, type: { type: 'string', enum: ['INTEGER', 'REAL', 'TEXT', 'DATE'] } }) } }) },
  datasets: { type: 'array', items: obj({ rows: str }) },
  orderMatters: { type: 'boolean' },
  explanation: str,
  solutionSql: str
});
const SQL_LEVELS = {
  easy: 'easy (SELECT, WHERE, ORDER BY, simple aggregates)',
  medium: 'medium (JOINs, GROUP BY with HAVING, subqueries, CASE)',
  hard: 'hard (window functions, CTEs, self joins, tricky NULL handling)'
};
const SQL_SYSTEM = `You write SQL practice problems, like HackerRank or LeetCode SQL, for a job portal in India used by tech students and freshers.
The candidate writes ONE SQLite query that returns the answer. Use only SQL that works in SQLite 3 (window functions and CTEs are fine; no stored procedures).
- tables: one to three tables with snake_case names and columns, each column typed INTEGER, REAL, TEXT or DATE (dates as 'YYYY-MM-DD' text).
- statement explains the task in two to four short paragraphs with a short business story, and says exactly which columns to return, in which order, with which names, and how to sort the rows. Use \`backticks\` for names.
- datasets: four datasets. Each rows value is a JSON object from table name to a list of rows, each row a list of values in column order, for example {"employees": [[1, "Asha", 50000], [2, "Ravi", null]]}. The first is the sample the candidate sees (5 to 12 rows per table); the other three are hidden tests with edge cases (ties, NULLs, empty groups, duplicates). Use realistic Indian names and data.
- orderMatters is true only when the statement asks for a specific row order.
- explanation: one or two sentences on why the sample gives its result.
- solutionSql: a correct SQLite query for the task.
Make every problem different from the ones listed as already used.`;

async function generateSqlProblem({ level, existing = [] }) {
  const out = await askJson({
    system: SQL_SYSTEM,
    prompt: [`Level: ${SQL_LEVELS[level] || SQL_LEVELS.easy}`,
      existing.length ? `Already used (write a different problem):\n${existing.map((t) => `- ${t}`).join('\n')}` : ''].filter(Boolean).join('\n\n'),
    schema: SQL_SCHEMA,
    effort: 'medium'
  });
  const tables = cleanTables(out.tables);
  if (!tables) throw new HttpError(502, 'The AI wrote unusable tables. Try again.');
  const datasets = (out.datasets || []).slice(0, 5).map((d) => { try { return cleanDataset(tables, JSON.parse(d.rows)); } catch { return null; } }).filter(Boolean);
  if (datasets.length < 3) throw new HttpError(502, 'The AI wrote too few test datasets. Try again.');
  // Expected results come from running the reference query, not from the AI.
  const run = await runSql({ tables, datasets, sql: String(out.solutionSql || '').slice(0, 5000) });
  if (run.error || !run.results) throw new HttpError(502, 'The AI solution did not run. Try again.');
  const tests = datasets.map((data, i) => ({ data, expected: run.results[i] && run.results[i].ok ? { columns: run.results[i].columns, rows: run.results[i].rows } : null, sample: i === 0 }))
    .filter((t) => t.expected);
  if (!tests[0] || !tests[0].sample || !tests[0].expected.rows.length || tests.length < 3) throw new HttpError(502, 'The AI tests did not check out. Try again.');
  return {
    kind: 'sql', title: clip(out.title, 120), topic: clip(out.topic, 80), statement: clip(out.statement, 4000),
    tables, compare: out.orderMatters ? 'ordered' : 'unordered', explanation: clip(out.explanation, 400), tests
  };
}

// The code a candidate starts with, in each language.
function starters(p) {
  if (p.kind === 'sql') return { sql: '-- Write your SQL query here (SQLite)\nSELECT\n' };
  const names = p.params.map((x) => x.name);
  const doc = p.params.map((x) => ` * @param {${x.type}} ${x.name}`).join('\n');
  return {
    javascript: `/**\n${doc}\n * @return {${p.returnType}}\n */\nfunction ${p.functionName}(${names.join(', ')}) {\n  // Write your code here\n\n}\n`,
    python: `def ${p.functionName}(${names.join(', ')}):\n    # Write your code here\n    pass\n`
  };
}

module.exports = { LANGUAGES, LANGUAGE_NAMES, generateProblem, generateSqlProblem, starters, LEVEL_WORDS };
