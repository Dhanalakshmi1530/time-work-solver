'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { solveQuestion } = require('./solver');
const { TYPES, VARS_HELP, applyFormulas, loadFormulas, saveFormulas, validateFormula } = require('./formulas');
const { TOPICS, describeTopic } = require('./topics');

const ROOT = path.join(__dirname, '..');
const PUB = path.join(ROOT, 'public');

function loadEnv() {
  const f = path.join(ROOT, '.env');
  if (!fs.existsSync(f)) return;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s.startsWith('#')) continue;
    const i = s.indexOf('=');
    if (i > 0) process.env[s.slice(0, i).trim()] ??= s.slice(i + 1).trim().replace(/^['"]|['"]$/g, '');
  }
}
loadEnv();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8'
};

const hasKey = v => !!(v && !v.includes('put_your_'));
const provider = () => process.env.AI_PROVIDER || (hasKey(process.env.GEMINI_API_KEY) ? 'gemini' : 'openrouter');
const keyConfigured = () => hasKey(provider() === 'gemini' ? process.env.GEMINI_API_KEY : process.env.OPENROUTER_API_KEY);
const modelName = () => (provider() === 'gemini' ? (process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite') : (process.env.OPENROUTER_MODEL || 'openrouter/free'));

function send(res, status, obj, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof obj === 'string' || Buffer.isBuffer(obj) ? obj : JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let s = '';
    req.on('data', c => {
      s += c;
      if (s.length > 1e6) { reject(Error('Request too large')); req.destroy(); }
    });
    req.on('end', () => { try { resolve(JSON.parse(s || '{}')); } catch { reject(Error('Invalid JSON')); } });
    req.on('error', reject);
  });
}

const SCHEMAS = `Supported schemas (use exactly these field names):
combined_work {"type":"combined_work","workers":[{"name":"A","days":12},{"name":"B","days":15}]}
percentage_work {"type":"percentage_work","workers":[{"name":"A","percent":20,"days":4},{"name":"B","percent":30,"days":5}]}
partial_work {"type":"partial_work","worker":"A","fraction":"17/27","days":34}
alternate_days {"type":"alternate_days","workers":[{"name":"A","days":12},{"name":"B","days":15}],"first":"A","target":"full"}  (target is "full" or a percentage number)
efficiency_ratio {"type":"efficiency_ratio","ratio":{"A":3,"B":2},"combinedDays":12}
pipes_cisterns {"type":"pipes_cisterns","pipes":[{"name":"P1","hours":6,"kind":"inlet"},{"name":"P2","hours":8,"kind":"outlet"}]}  (a leak is an outlet)
wages {"type":"wages","workers":[{"name":"A","days":12,"daysWorked":null},{"name":"B","days":15,"daysWorked":null}],"total":1200}  (daysWorked only if the question says each worked a stated number of days; otherwise null = they work together until finished)
join_leave {"type":"join_leave","workers":[{"name":"A","days":10,"start":0,"stop":3},{"name":"B","days":15}]}  (start/stop are day numbers from the beginning; use "leavesBeforeEnd":5 instead of stop when a worker leaves 5 days before the job is completed)
group_work {"type":"group_work","equivalents":[{"name":"men","count":3},{"name":"women","count":5}],"days":12,"query":[{"name":"men","count":6},{"name":"women","count":5}]}  (3 men OR 5 women each finish the job in 12 days; query is the team to evaluate)
man_days {"type":"man_days","base":{"workers":10,"days":12,"hoursPerDay":8},"query":{"workers":15,"hoursPerDay":8,"days":null},"find":"days"}  (find is "days" or "workers")
For unsupported or ambiguous questions return {"type":"unsupported","reason":"...","missing":"...","closestTopic":"..."} where closestTopic is the best match from: Efficiency & Time Relationship, Time Ratio, Efficiency x Men x Days x Hours, Percentage Change in Efficiency, Percentage Change in Time, Remaining Work, Work Done in Different Hours, Alternate Days with three or more workers, Individual Work (find the other worker's time), Other.
Never invent values.`;

async function geminiParse(question) {
  if (!keyConfigured()) throw Error('Gemini API key not configured. Add GEMINI_API_KEY to .env.');
  const prompt = `Extract this aptitude question into ONLY valid JSON, with no commentary.\n${SCHEMAS}\nQuestion: ${question}`;
  let r;
  try {
    r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName())}:generateContent`, {
      method: 'POST',
      signal: AbortSignal.timeout(45000),
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0, responseMimeType: 'application/json' } })
    });
  } catch (e) {
    throw Error(e.name === 'TimeoutError' ? 'Gemini took too long to answer. Try again.' : `Could not reach Gemini: ${e.message}`);
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(d?.error?.message || `Gemini HTTP ${r.status}`);
  const content = (d?.candidates?.[0]?.content?.parts || []).map(x => x.text || '').join('');
  if (!content) throw Error('Empty Gemini response (the model may have blocked or skipped the answer). Try rephrasing.');
  const a = content.indexOf('{'), b = content.lastIndexOf('}');
  if (a < 0 || b <= a) throw Error('The AI did not return JSON. Try again or rephrase the question.');
  try { return JSON.parse(content.slice(a, b + 1)); }
  catch { throw Error('The AI returned malformed JSON. Try again or rephrase the question.'); }
}

async function aiParse(question) {
  if (provider() === 'gemini') return geminiParse(question);
  if (!keyConfigured()) throw Error('OpenRouter API key not configured. Add it to .env.');
  const prompt = `Extract this aptitude question into ONLY valid JSON, with no commentary.\n${SCHEMAS}\nQuestion: ${question}`;
  let r;
  try {
    r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(45000),
      headers: {
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'http://localhost:3000',
        'X-Title': 'Time Work Solver'
      },
      body: JSON.stringify({ model: process.env.OPENROUTER_MODEL || 'openrouter/free', temperature: 0, messages: [{ role: 'user', content: prompt }] })
    });
  } catch (e) {
    throw Error(e.name === 'TimeoutError' ? 'OpenRouter took too long to answer. Try again.' : `Could not reach OpenRouter: ${e.message}`);
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(d?.error?.message || `OpenRouter HTTP ${r.status}`);
  const content = d?.choices?.[0]?.message?.content;
  if (!content) throw Error('Empty OpenRouter response');
  const a = content.indexOf('{'), b = content.lastIndexOf('}');
  if (a < 0 || b <= a) throw Error('The AI did not return JSON. Try again or rephrase the question.');
  try { return JSON.parse(content.slice(a, b + 1)); }
  catch { throw Error('The AI returned malformed JSON. Try again or rephrase the question.'); }
}

// Deliberately limited: "A ... 12 days ... B ... 15 days ... together"
function demoParse(q) {
  const m = [...q.matchAll(/\b([A-Z])\b[^0-9]{0,45}?(\d+(?:\.\d+)?)\s*[Dd]ays?/g)];
  if (m.length >= 2 && /together|both|combined/i.test(q)) {
    return { type: 'combined_work', workers: m.slice(0, 8).map(x => ({ name: x[1], days: +x[2] })) };
  }
  throw Error('Demo parser only recognizes simple combined-work questions. Configure OpenRouter for general questions.');
}

function serveStatic(u, res) {
  let name;
  try { name = u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname.slice(1)); }
  catch { return send(res, 400, 'Bad request', 'text/plain'); }
  const f = path.resolve(PUB, name);
  if (!f.startsWith(PUB + path.sep)) return send(res, 403, 'Forbidden', 'text/plain');
  fs.readFile(f, (e, data) => e
    ? send(res, 404, 'Not found', 'text/plain')
    : send(res, 200, data, MIME[path.extname(f)] || 'application/octet-stream'));
}

async function handle(req, res) {
  const u = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && u.pathname === '/api/health') {
    return send(res, 200, { ok: true, openrouterConfigured: keyConfigured(), provider: provider(), model: modelName() });
  }
  if (u.pathname === '/api/topics' && req.method === 'GET') {
    return send(res, 200, { topics: TOPICS });
  }
  if (u.pathname === '/api/formulas' && req.method === 'GET') {
    return send(res, 200, { formulas: loadFormulas(), types: TYPES, vars: VARS_HELP });
  }
  if (u.pathname === '/api/formulas' && req.method === 'POST') {
    try {
      const f = validateFormula(await readBody(req));
      const list = loadFormulas();
      const i = list.findIndex(x => x.id === f.id);
      if (i >= 0) list[i] = f;
      else {
        if (list.length >= 200) throw Error('The formula library is full (200 formulas).');
        list.push(f);
      }
      saveFormulas(list);
      return send(res, 200, { ok: true, formula: f });
    } catch (e) {
      return send(res, 400, { error: e.message });
    }
  }
  if (req.method === 'DELETE' && u.pathname.startsWith('/api/formulas/')) {
    let id;
    try { id = decodeURIComponent(u.pathname.slice('/api/formulas/'.length)); } catch { return send(res, 400, { error: 'Bad id' }); }
    saveFormulas(loadFormulas().filter(x => x.id !== id));
    return send(res, 200, { ok: true });
  }
  if (req.method === 'POST' && u.pathname === '/api/solve') {
    try {
      const b = await readBody(req);
      const q = String(b.question || '').trim();
      if (!q) throw Error('Paste a question first.');
      const parsed = b.useDemo ? demoParse(q) : await aiParse(q);
      const out = applyFormulas(solveQuestion(parsed), loadFormulas());
      out.question = q;
      if (out.ok) out.topic = describeTopic(out);
      out.parser = b.useDemo ? 'demo parser' : (provider() === 'gemini' ? 'Gemini' : 'OpenRouter');
      return send(res, 200, out);
    } catch (e) {
      return send(res, 400, { error: e.message || 'Unable to solve' });
    }
  }
  if (req.method === 'GET') return serveStatic(u, res);
  send(res, 404, { error: 'Not found' });
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(e => {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'Server error' }); else res.end();
  });
});

const port = +(process.env.PORT || 3000);
server.listen(port, () => console.log(`Time & Work Solver running: http://localhost:${port}\nAI: ${provider()} · ${modelName()} · ${keyConfigured() ? 'key configured' : 'key NOT configured'}`));
