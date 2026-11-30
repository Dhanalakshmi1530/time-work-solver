'use strict';
/*
 * Formula boxes + your own shortcuts.
 *  - BUILTIN: formulas shown for every question type (with the question's own numbers worked in).
 *  - Custom formulas (data/formulas.json): text notes, and optionally a calculating expression
 *    that is evaluated with a SAFE parser (no eval) and compared with the main solver's answer.
 */
const fs = require('node:fs');
const path = require('node:path');
const { frac } = require('./solver');

const TYPES = {
  combined_work: 'Combined work',
  percentage_work: 'Percentage work',
  partial_work: 'Fraction of work',
  alternate_days: 'Alternate days',
  efficiency_ratio: 'Efficiency ratio',
  pipes_cisterns: 'Pipes & cisterns',
  wages: 'Wages',
  join_leave: 'Joining & leaving',
  group_work: 'Men, women & children',
  man_days: 'Men × days × hours'
};

const VARS_HELP = {
  combined_work: 'a, b, c … = days each worker takes alone (in question order); n = number of workers',
  percentage_work: 'a, b, c … = days given for each worker; pa, pb, pc … = percent each completes; n = workers',
  partial_work: 'f = fraction completed (e.g. 17/27 → 0.6296); num, den = top and bottom; d = days taken',
  alternate_days: 'a, b = days each worker takes alone (question order); n = 2',
  efficiency_ratio: 'r1, r2 … = ratio values (question order); days = combined days; n = number of workers',
  pipes_cisterns: 'i1, i2 … = hours for each inlet pipe; o1, o2 … = hours for each outlet/leak; ni, no = counts',
  wages: 'a, b, c … = days each worker takes alone; total = total wages; n = workers',
  join_leave: 'a, b, c … = days each worker takes alone (question order); n = workers',
  group_work: 'c1, c2 … = counts in the equivalence (3 men = 5 women → c1=3, c2=5); d = days; q1, q2 … = counts in the question (same order as c)',
  man_days: 'm1, d1, h1 = men, days, hours/day in the first case; m2, h2, d2 = men, hours/day, days in the second case'
};

/* ---------- small helpers ---------- */
const clean = n => (Math.abs(n) < 1e-10 ? 0 : Number(n.toFixed(10)));
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
const lcm = (a, b) => Math.abs(a * b) / gcd(a, b);
const trim = s => String(s == null ? '' : s).trim();
const isOutlet = k => /^(out|leak|empty|waste|drain)/i.test(trim(k));
const L8 = 'abcdefgh';

/* ---------- safe expression parser (no eval) ---------- */
const FUNCS = {
  min: Math.min, max: Math.max, abs: Math.abs, sqrt: Math.sqrt, round: Math.round, floor: Math.floor, ceil: Math.ceil,
  gcd: (a, b) => gcd(a, b), lcm: (a, b) => lcm(a, b)
};

function tokenize(src) {
  const s = String(src).replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/·/g, '*');
  if (s.length > 300) throw Error('Expression is too long (max 300 characters).');
  const out = [];
  let i = 0;
  while (i < s.length) {
    if (/\s/.test(s[i])) { i++; continue; }
    const rest = s.slice(i);
    let m = /^(\d+\.?\d*|\.\d+)/.exec(rest);
    if (m) { out.push({ t: 'num', s: m[1], v: parseFloat(m[1]) }); i += m[1].length; continue; }
    m = /^[A-Za-z_][A-Za-z_0-9]*/.exec(rest);
    if (m) { out.push({ t: 'id', s: m[0] }); i += m[0].length; continue; }
    m = /^(\*\*|&&|\|\||==|!=|<=|>=|[-+*/^(),<>!])/.exec(rest);
    if (m) { out.push({ t: 'op', s: m[1] === '**' ? '^' : m[1] }); i += m[1].length; continue; }
    throw Error(`Unexpected character "${s[i]}" in the expression.`);
  }
  if (out.length > 200) throw Error('Expression has too many parts.');
  return out;
}

// resolve(name) -> number. lenient = syntax check only (no math errors).
function evaluate(src, resolve, lenient = false) {
  const tokens = tokenize(src);
  if (!tokens.length) throw Error('Expression is empty.');
  let i = 0;
  const isOp = s => tokens[i] && tokens[i].t === 'op' && tokens[i].s === s;
  const expect = s => {
    if (!isOp(s)) throw Error(`Expected "${s}"` + (tokens[i] ? ` but found "${tokens[i].s}"` : ' at the end of the expression'));
    i++;
  };
  function or() { let v = and(); while (isOp('||')) { i++; const r = and(); v = (v || r) ? 1 : 0; } return v; }
  function and() { let v = cmp(); while (isOp('&&')) { i++; const r = cmp(); v = (v && r) ? 1 : 0; } return v; }
  function cmp() {
    const v = add();
    for (const o of ['==', '!=', '<=', '>=', '<', '>']) {
      if (isOp(o)) {
        i++;
        const r = add(), eq = Math.abs(v - r) < 1e-9;
        if (o === '==') return +eq;
        if (o === '!=') return +!eq;
        if (o === '<=') return +(v < r || eq);
        if (o === '>=') return +(v > r || eq);
        if (o === '<') return +(v < r && !eq);
        return +(v > r && !eq);
      }
    }
    return v;
  }
  function add() {
    let v = mul();
    while (isOp('+') || isOp('-')) { const o = tokens[i++].s; const r = mul(); v = o === '+' ? v + r : v - r; }
    return v;
  }
  function mul() {
    let v = pow();
    while (isOp('*') || isOp('/')) {
      const o = tokens[i++].s, r = pow();
      if (o === '*') v *= r;
      else if (r === 0) { if (lenient) v = NaN; else throw Error('Division by zero.'); } else v /= r;
    }
    return v;
  }
  function pow() { const v = unary(); if (isOp('^')) { i++; return Math.pow(v, pow()); } return v; }
  function unary() {
    if (isOp('-')) { i++; return -unary(); }
    if (isOp('+')) { i++; return unary(); }
    if (isOp('!')) { i++; return +!unary(); }
    return primary();
  }
  function primary() {
    const t = tokens[i];
    if (!t) throw Error('The expression ended too early.');
    if (t.t === 'num') { i++; return t.v; }
    if (t.t === 'id') {
      i++;
      if (isOp('(')) {
        i++;
        if (!Object.prototype.hasOwnProperty.call(FUNCS, t.s)) throw Error(`Unknown function "${t.s}". Allowed: ${Object.keys(FUNCS).join(', ')}.`);
        const args = [];
        if (!isOp(')')) { args.push(or()); while (isOp(',')) { i++; args.push(or()); } }
        expect(')');
        if (args.length < 1 || args.length > 8) throw Error(`Wrong number of arguments for ${t.s}().`);
        return FUNCS[t.s](...args);
      }
      return resolve(t.s);
    }
    if (isOp('(')) { i++; const v = or(); expect(')'); return v; }
    throw Error(`Unexpected "${t.s}" in the expression.`);
  }
  const value = or();
  if (i < tokens.length) throw Error(`Unexpected "${tokens[i].s}" in the expression.`);
  if (!lenient && !Number.isFinite(value)) throw Error('The result is not a finite number (division by zero?).');
  return { value, tokens };
}

// Syntax check with throw-away variable values.
function checkSyntax(expr) {
  const seen = new Map(), primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53];
  evaluate(expr, name => { if (!seen.has(name)) seen.set(name, primes[seen.size % primes.length]); return seen.get(name); }, true);
}

function substitute(tokens, resolve) {
  const parts = tokens.map((t, i) => {
    if (t.t === 'id' && !(tokens[i + 1] && tokens[i + 1].s === '(')) {
      const v = clean(resolve(t.s));
      return v < 0 ? `(${v})` : String(v);
    }
    return t.s;
  });
  return parts.join(' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/([a-z]+) \(/g, '$1(').replace(/\s+,/g, ',');
}

/* ---------- variables available to custom expressions ---------- */
function varsFor(p) {
  const v = {};
  const letters = arr => arr.forEach((x, i) => { if (i < 8) v[L8[i]] = +x; });
  switch (p.type) {
    case 'combined_work': case 'alternate_days': case 'wages': case 'join_leave':
      letters(p.workers.map(w => w.days)); v.n = p.workers.length;
      if (p.type === 'wages') v.total = +p.total;
      break;
    case 'percentage_work':
      letters(p.workers.map(w => w.days)); v.n = p.workers.length;
      p.workers.forEach((w, i) => { if (i < 8) v['p' + L8[i]] = +w.percent; });
      break;
    case 'partial_work': {
      let n, d;
      if (typeof p.fraction === 'number') { n = p.fraction; d = 1; } else [n, d] = String(p.fraction || '').split('/').map(Number);
      if (d === undefined) d = 1;
      Object.assign(v, { f: n / d, num: n, den: d, d: +p.days });
      break;
    }
    case 'efficiency_ratio': {
      const names = Object.keys(p.ratio || {});
      names.forEach((k, i) => { v['r' + (i + 1)] = +p.ratio[k]; });
      v.days = +p.combinedDays; v.n = names.length;
      break;
    }
    case 'pipes_cisterns': {
      let ni = 0, no = 0;
      p.pipes.forEach(x => { if (isOutlet(x.kind)) v['o' + (++no)] = +x.hours; else v['i' + (++ni)] = +x.hours; });
      v.ni = ni; v.no = no;
      break;
    }
    case 'group_work': {
      p.equivalents.forEach((g, i) => { v['c' + (i + 1)] = +g.count; v['q' + (i + 1)] = 0; });
      v.d = +p.days;
      p.query.forEach(q => {
        const idx = p.equivalents.findIndex(g => trim(g.name).toLowerCase() === trim(q.name).toLowerCase());
        if (idx >= 0) v['q' + (idx + 1)] = +q.count;
      });
      break;
    }
    case 'man_days': {
      const b = p.base || {}, q = p.query || {};
      const h1 = b.hoursPerDay != null && b.hoursPerDay !== '' ? +b.hoursPerDay : 1;
      Object.assign(v, { m1: +b.workers, d1: +b.days, h1, m2: +q.workers, h2: q.hoursPerDay != null && q.hoursPerDay !== '' ? +q.hoursPerDay : h1, d2: +q.days });
      break;
    }
    default: break;
  }
  return v;
}

/* ---------- built-in formulas ---------- */
const days = p => p.workers.map(w => +w.days);
const BUILTIN = {
  combined_work: [
    { title: 'One-day work', formula: 'One-day work = 1 ÷ time taken', when: 'The whole job is 1. A worker who takes d days does 1/d of the job each day.',
      worked: p => p.workers.map(w => `${trim(w.name)}: 1 ÷ ${w.days} = ${frac(1 / w.days)}`).join(' · ') },
    { title: 'Working together', formula: 'Time together = 1 ÷ (1/a + 1/b + 1/c + …)', when: 'Everyone works at the same time until the job is finished.',
      worked: (p, o) => `1 ÷ (${days(p).map(d => `1/${d}`).join(' + ')}) = ${frac(o.numericAnswer)} days` },
    { title: 'Two-worker shortcut', formula: 'Time together = (a × b) ÷ (a + b)', when: 'Exactly two workers working together.', only: p => p.workers.length === 2,
      worked: p => { const [a, b] = days(p); return `(${a} × ${b}) ÷ (${a} + ${b}) = ${frac(a * b)} ÷ ${frac(a + b)} = ${frac(a * b / (a + b))} days`; } },
    { title: 'Efficiency is inverse to time', formula: 'Efficiency ∝ 1 ÷ time, so A : B = b : a', when: 'The faster worker takes fewer days.', only: p => p.workers.length === 2,
      worked: p => { const [a, b] = days(p); if (!(Number.isInteger(a) && Number.isInteger(b))) return null; const g = gcd(a, b); return `${trim(p.workers[0].name)} : ${trim(p.workers[1].name)} = ${b} : ${a} = ${b / g} : ${a / g}`; } },
    { title: 'LCM method', formula: 'Total work = LCM of the times; efficiency = total ÷ time', when: 'Use when all the times are whole numbers.',
      worked: p => { const d = days(p); if (!d.every(Number.isInteger)) return null; const L = d.reduce(lcm, 1); return `LCM = ${L}; ` + p.workers.map(w => `${trim(w.name)} = ${L} ÷ ${w.days} = ${L / w.days}`).join(', ') + ' units per day'; } }
  ],
  percentage_work: [
    { title: 'Percent per day', formula: '% per day = % completed ÷ days taken', when: 'Each worker is given as "x% of the job in d days".',
      worked: p => p.workers.map(w => `${trim(w.name)}: ${w.percent}% ÷ ${w.days} = ${frac(w.percent / w.days)}% per day`).join(' · ') },
    { title: 'Time together', formula: 'Time = 100 ÷ (sum of % per day)', when: 'The whole job is 100%.',
      worked: (p, o) => `100 ÷ (${p.workers.map(w => frac(w.percent / w.days)).join(' + ')}) = ${frac(o.numericAnswer)} days` }
  ],
  partial_work: [
    { title: 'Full time', formula: 'Full time = days taken ÷ fraction completed', when: 'A worker does part of the job in a known time at a steady pace.',
      worked: (p, o) => `${p.days} ÷ (${p.fraction}) = ${frac(o.numericAnswer)} days` },
    { title: 'Remaining work', formula: 'Remaining = 1 − fraction completed', when: 'Use it to find what is left after some work is done.',
      worked: p => { const v = varsFor(p); return `1 − ${frac(v.f)} = ${frac(1 - v.f)}`; } }
  ],
  alternate_days: [
    { title: 'Work in a 2-day cycle', formula: 'Cycle work = 1/a + 1/b', when: 'Two workers take turns, one day each.',
      worked: p => { const [a, b] = days(p); return `1/${a} + 1/${b} = ${frac(1 / a + 1 / b)} per 2 days`; } },
    { title: 'Count full cycles first', formula: 'Full cycles = whole part of (work needed ÷ cycle work)', when: 'Then see who works on the leftover part. The last day is only the fraction of a day that is needed.', worked: null }
  ],
  efficiency_ratio: [
    { title: 'Total work', formula: 'Total work = (sum of the ratio) × combined days', when: 'Efficiencies are given as a ratio and the combined time is known.',
      worked: (p, o) => { const r = Object.values(p.ratio).map(Number); return `${r.join(' + ')} = ${r.reduce((s, x) => s + x, 0)}; × ${p.combinedDays} = ${frac(o.numericAnswer)} units`; } },
    { title: 'Time taken alone', formula: 'Time alone = total work ÷ own efficiency', when: 'Divide the total units by the units the worker does per day.',
      worked: (p, o) => Object.keys(p.ratio).map(k => `${k}: ${frac(o.numericAnswer)} ÷ ${p.ratio[k]} = ${frac(o.numericAnswer / p.ratio[k])} days`).join(' · ') }
  ],
  pipes_cisterns: [
    { title: 'Net flow per hour', formula: 'Net per hour = Σ(1 ÷ inlet time) − Σ(1 ÷ outlet time)', when: 'Inlets add water; outlets and leaks take it away.',
      worked: p => p.pipes.map(x => `${isOutlet(x.kind) ? '−' : '+'}1/${x.hours}`).join(' ') },
    { title: 'Time to fill / empty', formula: 'Time = 1 ÷ |net per hour|', when: 'If net is positive the tank fills; if negative it empties; if 0 it never changes.',
      worked: (p, o) => (o.numericAnswer == null ? null : `1 ÷ |net| = ${frac(o.numericAnswer)} hours`) },
    { title: 'One inlet and one outlet', formula: 'Time = (a × b) ÷ (b − a)   (inlet a hours, outlet b hours, b > a)', when: 'If a > b the outlet wins and the tank empties in (a × b) ÷ (a − b).',
      only: p => p.pipes.length === 2 && p.pipes.filter(x => isOutlet(x.kind)).length === 1,
      worked: p => { const i = p.pipes.find(x => !isOutlet(x.kind)), q = p.pipes.find(x => isOutlet(x.kind)); if (!i) return null; const a = +i.hours, b = +q.hours; return a === b ? 'a = b, so it never fills.' : `(${a} × ${b}) ÷ |${b} − ${a}| = ${frac(a * b / Math.abs(b - a))} hours`; } }
  ],
  wages: [
    { title: 'Share of the wages', formula: 'Share = total wages × (own work ÷ total work)', when: 'Wages are shared in proportion to the work each person actually did.', worked: (p, o) => o.finalAnswer },
    { title: 'Same time worked', formula: 'Wages ∝ efficiency = 1/a : 1/b = b : a', when: 'Everyone works for the same number of days.', only: p => p.workers.length === 2,
      worked: p => { const [a, b] = days(p); if (!(Number.isInteger(a) && Number.isInteger(b))) return null; const g = gcd(a, b); return `${b / g} : ${a / g}`; } }
  ],
  join_leave: [
    { title: 'Total work equation', formula: 'Σ (one-day work × days worked) = 1', when: 'Add what each worker does for as long as they were present until the sum reaches 1.', worked: null },
    { title: 'Leaves x days before the end', formula: '(T − x) ÷ a + T ÷ b = 1', when: 'T = total days. The worker with time a stops x days before the end; the other (time b) works all T days.', worked: null }
  ],
  group_work: [
    { title: 'Equivalent workers', formula: 'If 3 men = 5 women (same job, same time), then 1 man : 1 woman = 5 : 3', when: 'Efficiency is inverse to the counts.',
      worked: p => p.equivalents.map(g => `${g.count} ${trim(g.name)}`).join(' = ') },
    { title: 'Convert, add, divide', formula: 'Time = total work ÷ combined daily work', when: 'Turn everyone into one efficiency unit, add them, divide the total work.', worked: (p, o) => `Answer: ${o.finalAnswer}` }
  ],
  man_days: [
    { title: 'Man-days', formula: 'Total work = men × days (× hours per day)', when: 'Same work, same efficiency for every worker.',
      worked: p => { const v = varsFor(p); return `${v.m1} × ${v.d1}${v.h1 !== 1 ? ` × ${v.h1}` : ''} = ${frac(v.m1 * v.d1 * v.h1)}`; } },
    { title: 'Same work, different team', formula: 'M₁ × D₁ × H₁ = M₂ × D₂ × H₂', when: 'More men or more hours means fewer days (inverse proportion).', worked: (p, o) => `Answer: ${o.finalAnswer}` }
  ]
};

function builtinFor(o) {
  const list = BUILTIN[o.parsed.type] || [];
  return list.filter(f => !f.only || safe(() => f.only(o.parsed))).map(f => {
    let worked = null;
    if (f.worked) worked = safe(() => f.worked(o.parsed, o));
    return { title: f.title, formula: f.formula, when: f.when, worked: worked || null };
  });
}
function safe(fn) { try { return fn(); } catch { return null; } }

/* ---------- custom formulas: apply to a solved question ---------- */
function applyFormulas(o, custom = []) {
  if (!o || !o.ok || !o.parsed) return o;
  const p = o.parsed;
  o.formulas = { builtin: builtinFor(o), custom: [] };
  const vars = safe(() => varsFor(p)) || {};
  const resolve = name => {
    if (!Object.prototype.hasOwnProperty.call(vars, name)) throw Error(`Unknown variable "${name}". Available for this question: ${Object.keys(vars).join(', ') || 'none'}.`);
    return vars[name];
  };
  const unit = (o.methods.find(m => m.applicable && m.unit) || {}).unit || '';

  for (const f of custom) {
    const types = f.types || [];
    if (!types.includes(p.type) && !types.includes('*')) continue;
    const entry = { id: f.id, title: f.title, formula: f.formula || f.expr || '', when: f.when || '', example: f.example || '', source: f.source || null, expr: f.expr || '', status: 'info', message: '', calc: '' };
    if (f.expr) {
      try {
        if (f.condition && evaluate(f.condition, resolve).value === 0) {
          entry.status = 'skipped';
          entry.message = `Condition not met for this question: ${f.condition}`;
        } else {
          const r = evaluate(f.expr, resolve);
          const sub = substitute(r.tokens, resolve);
          entry.calc = `${sub} = ${frac(r.value)}${unit ? ' ' + unit : ''}`;
          const main = o.numericAnswer;
          const comparable = f.compare !== false && typeof main === 'number';
          const ok = comparable && Math.abs(r.value - main) <= 1e-6 * Math.max(1, Math.abs(main));
          entry.status = comparable ? (ok ? 'ok' : 'mismatch') : 'info';
          entry.value = clean(r.value);
          if (comparable) entry.message = ok ? 'Matches the main solver.' : `Main solver says ${frac(main)}, this shortcut gives ${frac(r.value)} — it does not apply to this question, or the formula needs a condition.`;
          pushShortcutMethod(o, f, entry, r, resolve, sub, unit, comparable ? ok : null);
        }
      } catch (e) {
        entry.status = 'error';
        entry.message = e.message;
      }
    }
    o.formulas.custom.push(entry);
  }
  return o;
}

function pushShortcutMethod(o, f, entry, r, resolve, sub, unit, ok) {
  const used = [...new Set(r.tokens.filter((t, i) => t.t === 'id' && !(r.tokens[i + 1] && r.tokens[i + 1].s === '(')).map(t => t.s))];
  const varLines = used.map(n => `${n} = ${clean(resolve(n))}`);
  const main = o.numericAnswer;
  const badge = ok === null ? '' : ok ? '✓ matches the main answer' : `⚠ differs from the main answer (${frac(main)})`;
  const steps = [
    `Formula: ${f.formula || f.expr}`,
    `Expression: ${f.expr}`,
    ...(varLines.length ? [`Numbers from your question: ${varLines.join(', ')}`] : []),
    `Put the numbers in: ${sub}`,
    `Result = ${frac(r.value)}${unit ? ' ' + unit : ''}`
  ];
  if (ok !== null) steps.push(ok ? `Main solver answer: ${frac(main)}${unit ? ' ' + unit : ''} → the shortcut agrees ✓` : `Main solver answer: ${frac(main)} → the shortcut disagrees ⚠. Check its "when it works" note or add a condition.`);
  const scenes = [
    { title: 'The shortcut', blocks: [{ k: 'big', t: f.title }, { k: 'cap', t: f.formula || f.expr }, ...(varLines.length ? [{ k: 'eq', lines: varLines.map((t, i) => ({ n: i + 1, t })) }] : [])] },
    { title: 'Put the numbers in', blocks: [{ k: 'big', t: sub }, { k: 'eq', lines: [{ n: 1, t: `${sub} = ${frac(r.value)}${unit ? ' ' + unit : ''}`, b: true }] }] }
  ];
  if (typeof main === 'number') {
    const mx = Math.max(Math.abs(main), Math.abs(r.value)) || 1;
    scenes.push({ title: 'Compare', blocks: [{ k: 'big', t: 'Shortcut vs main solver' }, { k: 'bars', items: [{ t: `Shortcut: ${frac(r.value)}`, pct: Math.abs(r.value) / mx * 100, c: 'T' }, { t: `Main solver: ${frac(main)}`, pct: Math.abs(main) / mx * 100, c: ok === false ? 'R' : 'A' }] }, { k: 'cap', t: badge || 'No comparison for this formula.' }] });
  }
  o.methods.push({ name: `Your shortcut: ${f.title}`, applicable: true, answer: clean(r.value), unit, steps, scenes, badge });
}

/* ---------- storage + validation ---------- */
const DEFAULT_FILE = path.join(__dirname, '..', 'data', 'formulas.json');

function loadFormulas(file = DEFAULT_FILE) {
  try {
    const a = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(a) ? a : [];
  } catch { return []; }
}

function saveFormulas(list, file = DEFAULT_FILE) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2));
  fs.renameSync(tmp, file);
}

function validateFormula(input) {
  const inp = input && typeof input === 'object' ? input : {};
  const str = (v, max, label) => {
    const s = trim(v);
    if (s.length > max) throw Error(`${label} is too long (max ${max} characters).`);
    return s;
  };
  const title = str(inp.title, 100, 'Title');
  if (!title) throw Error('Give the formula a title.');
  const types = Array.isArray(inp.types) ? [...new Set(inp.types.map(String))] : [];
  if (!types.length) throw Error('Choose at least one question type.');
  if (types.some(t => t !== '*' && !Object.prototype.hasOwnProperty.call(TYPES, t))) throw Error('Unknown question type selected.');
  const formula = str(inp.formula, 300, 'Formula text');
  const expr = str(inp.expr, 300, 'Calculating expression');
  const condition = str(inp.condition, 300, 'Condition');
  if (!formula && !expr) throw Error('Write the formula text, a calculating expression, or both.');
  if (expr) { try { checkSyntax(expr); } catch (e) { throw Error(`Expression problem: ${e.message}`); } }
  if (condition) { try { checkSyntax(condition); } catch (e) { throw Error(`Condition problem: ${e.message}`); } }
  let url = str(inp.sourceUrl, 300, 'Video link');
  if (url && !/^https?:\/\//i.test(url)) throw Error('The video link must start with http:// or https://');
  const time = str(inp.sourceTime, 20, 'Timestamp');
  const id = /^[a-z0-9]{4,20}$/.test(trim(inp.id)) ? trim(inp.id) : Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  return {
    id, title, types, formula, expr, condition,
    when: str(inp.when, 400, '"When it works"'),
    example: str(inp.example, 400, 'Example'),
    compare: inp.compare !== false,
    source: url || time ? { url, time } : null
  };
}

module.exports = { TYPES, VARS_HELP, evaluate, checkSyntax, varsFor, applyFormulas, loadFormulas, saveFormulas, validateFormula };
