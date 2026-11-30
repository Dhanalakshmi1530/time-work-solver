'use strict';
// Builds docs/index.html: the app running fully in the browser. No server, no AI, no API key.
// Run:  node build_phone.js      (never reads .env)
const fs = require('fs');
const path = require('path');
const read = p => fs.readFileSync(path.join(__dirname, p), 'utf8');
const safe = s => s.replace(/<\/script/gi, '<\\/script');

const mods = ['solver', 'scenes', 'formulas', 'topics']
  .map(n => `${JSON.stringify(n)}: function (module, exports, require, __dirname) {\n${read(`src/${n}.js`)}\n}`).join(',\n');

function runtime() {
  const cache = {};
  function req(name) {
    if (name === 'node:fs') return {};
    if (name === 'node:path') return { join: () => '' };
    const k = name.replace('./', '');
    if (!cache[k]) { const m = cache[k] = { exports: {} }; MODS[k](m, m.exports, req, ''); }
    return cache[k].exports;
  }
  const S = req('./solver'), F = req('./formulas'), T = req('./topics');
  const KEY = 'tw_formulas';
  let mem = [];
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || mem; } catch { return mem; } };
  const store = l => { mem = l; try { localStorage.setItem(KEY, JSON.stringify(l)); } catch {} };
  function simpleParse(q) {
    const m = [...q.matchAll(/\b([A-Z])\b[^0-9]{0,45}?(\d+(?:\.\d+)?)\s*[Dd]ays?/g)];
    if (m.length >= 2 && /together|both|combined/i.test(q)) return { type: 'combined_work', workers: m.slice(0, 8).map(x => ({ name: x[1], days: +x[2] })) };
    throw Error('On the phone, typed questions work only for simple "working together" ones. For other types use "Practice by type" and enter the numbers.');
  }
  window.solveParsed = (parsed, question) => {
    const out = F.applyFormulas(S.solveQuestion(parsed), load());
    out.question = question;
    if (out.ok) out.topic = T.describeTopic(out);
    out.parser = 'phone version';
    return out;
  };
  const reply = (body, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
  const realFetch = window.fetch.bind(window);
  window.fetch = (url, o = {}) => {
    if (typeof url !== 'string' || !url.startsWith('/api/')) return realFetch(url, o);
    try {
      const method = o.method || 'GET', body = o.body ? JSON.parse(o.body) : {};
      if (url === '/api/health') return reply({ ok: true, openrouterConfigured: false });
      if (url === '/api/topics') return reply({ topics: T.TOPICS });
      if (url === '/api/solve') {
        const q = String(body.question || '').trim();
        return reply(window.solveParsed(simpleParse(q), q));
      }
      if (url === '/api/formulas' && method === 'GET') return reply({ formulas: load(), types: F.TYPES, vars: F.VARS_HELP });
      if (url === '/api/formulas' && method === 'POST') {
        const f = F.validateFormula(body), list = load().filter(x => x.id !== f.id);
        list.push(f); store(list); return reply({ ok: true, formula: f });
      }
      if (url.startsWith('/api/formulas/') && method === 'DELETE') {
        const id = decodeURIComponent(url.slice(14));
        store(load().filter(x => x.id !== id)); return reply({ ok: true });
      }
      return reply({ error: 'Not found' }, 404);
    } catch (e) { return reply({ error: e.message }, 400); }
  };
}

// "Practice by type": pick a question type, edit the numbers, solve with your real engine.
function practice() {
  const W = (name, days, extra) => Object.assign({ name, days }, extra);
  const P = {
    'Working together': { type: 'combined_work', workers: [W('A', 12), W('B', 15)] },
    'Percentage work': { type: 'percentage_work', workers: [W('A', 4, { percent: 20 }), W('B', 5, { percent: 30 })] },
    'Fraction of work': { type: 'partial_work', worker: 'A', fraction: '17/27', days: 34 },
    'Alternate days': { type: 'alternate_days', workers: [W('A', 12), W('B', 15)], first: 'A', target: 'full' },
    'Efficiency ratio': { type: 'efficiency_ratio', ratio: { A: 3, B: 2 }, combinedDays: 12 },
    'Pipes and cisterns': { type: 'pipes_cisterns', pipes: [{ name: 'P1', hours: 6, kind: 'inlet' }, { name: 'P2', hours: 8, kind: 'outlet' }] },
    'Wages': { type: 'wages', workers: [W('A', 12), W('B', 15)], total: 1800 },
    'One leaves': { type: 'join_leave', workers: [W('A', 10, { start: 0, stop: 3 }), W('B', 15)] },
    'Men and women': { type: 'group_work', equivalents: [{ name: 'men', count: 3 }, { name: 'women', count: 5 }], days: 12, query: [{ name: 'men', count: 6 }, { name: 'women', count: 5 }] },
    'Men x days x hours': { type: 'man_days', base: { workers: 10, days: 12, hoursPerDay: 8 }, query: { workers: 15, hoursPerDay: 6 }, find: 'days' }
  };
  const box = document.createElement('section');
  box.className = 'panel';
  box.innerHTML = '<label for="ptype"><b>Practice by type</b> (change the numbers)</label> <select id="ptype"></select><div id="pfields"></div><button type="button" class="primary" id="pgo">Solve these numbers</button>';
  document.querySelector('header').after(box);
  const sel = box.querySelector('#ptype'), fields = box.querySelector('#pfields');
  Object.keys(P).forEach(k => sel.add(new Option(k, k)));
  let cur, binds;
  function draw() {
    cur = JSON.parse(JSON.stringify(P[sel.value])); binds = []; fields.innerHTML = '';
    (function walk(obj, label) {
      Object.keys(obj).forEach(k => {
        const v = obj[k], n = (label + ' ' + (Array.isArray(obj) ? +k + 1 : k)).trim();
        if (v && typeof v === 'object') return walk(v, n);
        if (['type', 'kind', 'find', 'name', 'worker'].includes(k)) return;
        const l = document.createElement('label'), i = document.createElement('input');
        l.style.display = 'block'; l.textContent = n + ' ';
        i.value = v; i.style.width = '7em'; i.style.fontSize = '16px';
        l.appendChild(i); fields.appendChild(l); binds.push([obj, k, typeof v, i]);
      });
    })(cur, '');
  }
  sel.onchange = draw; draw();
  box.querySelector('#pgo').onclick = () => {
    try {
      binds.forEach(([o, k, t, i]) => { o[k] = t === 'number' ? Number(i.value) : i.value.trim(); });
      show(window.solveParsed(JSON.parse(JSON.stringify(cur)), sel.value));
      document.getElementById('result').scrollIntoView({ behavior: 'smooth' });
    } catch (e) {
      const el = document.getElementById('error');
      el.hidden = false; el.textContent = e.message; document.getElementById('result').hidden = true;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };
  const demo = document.getElementById('demo');
  demo.checked = true; demo.closest('label').hidden = true;
  const tiny = document.querySelector('#solve').closest('section').querySelector('p.tiny');
  if (tiny) tiny.textContent = 'Phone version: no AI. The local math engine calculates the answer.';
}

let html = read('public/index.html');
const put = (from, to) => {
  if (!html.includes(from)) throw Error('index.html changed, cannot find: ' + from);
  html = html.replace(from, () => to);
};
const js = s => `<script>\n${safe(s)}\n</script>`;
put('<link rel="stylesheet" href="/style.css">', `<style>\n${read('public/style.css')}\n</style>`);
put('<script src="/visual.js"></script>', js(`const MODS = {\n${mods}\n};\n(${runtime})();`) + js(read('public/visual.js')));
put('<script src="/formulas.js"></script>', js(read('public/formulas.js')));
put('<script src="/app.js"></script>', js(read('public/app.js').replace('API key not set · demo available', 'Phone version · no API key')) + js(`(${practice})();`));

if (/AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{20,}|gh[pousr]_[0-9A-Za-z]{20,}|github_pat_[0-9A-Za-z_]{20,}/.test(html)) {
  throw Error('STOPPED: something that looks like a key is in the output. Nothing was written.');
}
fs.mkdirSync(path.join(__dirname, 'docs'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'docs', 'index.html'), html);
console.log('Built docs/index.html');
