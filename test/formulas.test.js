'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { solveQuestion } = require('../src/solver');
const { evaluate, checkSyntax, applyFormulas, validateFormula, loadFormulas, saveFormulas, TYPES } = require('../src/formulas');

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} is not close to ${b}`);
const none = () => { throw Error('no variables'); };
const two = () => solveQuestion({ type: 'combined_work', workers: [{ name: 'A', days: 12 }, { name: 'B', days: 15 }] });
const three = () => solveQuestion({ type: 'combined_work', workers: [{ name: 'A', days: 20 }, { name: 'B', days: 30 }, { name: 'C', days: 60 }] });
const shortcut = extra => ({ id: 'abc123', title: 'Two-worker shortcut', types: ['combined_work'], formula: 'Time = (a × b) ÷ (a + b)', expr: '(a*b)/(a+b)', ...extra });

/* ---------- safe parser ---------- */
test('expressions: arithmetic, precedence, functions, comparisons', () => {
  near(evaluate('(12*15)/(12+15)', none).value, 20 / 3);
  near(evaluate('2 + 3 * 4', none).value, 14);
  near(evaluate('2 ^ 3 ^ 2', none).value, 512);
  near(evaluate('lcm(4, 6) + gcd(12, 18)', none).value, 18);
  near(evaluate('12 × 15 ÷ 6', none).value, 30);
  near(evaluate('max(1, 5, 3)', none).value, 5);
  assert.equal(evaluate('3 == 3', none).value, 1);
  assert.equal(evaluate('3 > 4 || 2 < 3', none).value, 1);
  assert.equal(evaluate('3 > 4 && 2 < 3', none).value, 0);
});

test('expressions: variables come only from the resolver', () => {
  const v = { a: 12, b: 15 };
  const resolve = n => { if (!(n in v)) throw Error('Unknown variable'); return v[n]; };
  near(evaluate('a*b/(a+b)', resolve).value, 20 / 3);
  assert.throws(() => evaluate('a + z', resolve), /Unknown variable/);
});

test('expressions: no code execution, bad input rejected', () => {
  assert.throws(() => evaluate('process.exit(1)', none), /Unexpected character|Unknown/);
  assert.throws(() => evaluate('require("fs")', none), /Unknown function|Unexpected character/);
  assert.throws(() => evaluate('constructor(1)', none), /Unknown function/);
  assert.throws(() => evaluate('toString(1)', none), /Unknown function/);
  assert.throws(() => evaluate('1 / 0', none), /Division by zero/);
  assert.throws(() => evaluate('(1 + 2', none));
  assert.throws(() => evaluate('1 +', none));
  assert.throws(() => evaluate('x'.repeat(301), none), /too long/);
});

test('checkSyntax accepts formulas that may divide by zero for some inputs, rejects broken ones', () => {
  checkSyntax('(a*b)/(a-b)');
  assert.throws(() => checkSyntax('(a+'));
  assert.throws(() => checkSyntax('a $ b'));
});

/* ---------- built-in formula boxes ---------- */
test('built-in formulas exist for every question type', () => {
  const samples = {
    combined_work: two(),
    percentage_work: solveQuestion({ type: 'percentage_work', workers: [{ name: 'A', percent: 20, days: 4 }, { name: 'B', percent: 30, days: 5 }] }),
    partial_work: solveQuestion({ type: 'partial_work', worker: 'A', fraction: '17/27', days: 34 }),
    alternate_days: solveQuestion({ type: 'alternate_days', workers: [{ name: 'A', days: 12 }, { name: 'B', days: 15 }], first: 'A' }),
    efficiency_ratio: solveQuestion({ type: 'efficiency_ratio', ratio: { A: 3, B: 2 }, combinedDays: 12 }),
    pipes_cisterns: solveQuestion({ type: 'pipes_cisterns', pipes: [{ name: 'P1', hours: 6, kind: 'inlet' }, { name: 'P2', hours: 8, kind: 'outlet' }] }),
    wages: solveQuestion({ type: 'wages', workers: [{ name: 'A', days: 12 }, { name: 'B', days: 15 }], total: 1800 }),
    join_leave: solveQuestion({ type: 'join_leave', workers: [{ name: 'A', days: 10, stop: 3 }, { name: 'B', days: 15 }] }),
    group_work: solveQuestion({ type: 'group_work', equivalents: [{ name: 'men', count: 3 }, { name: 'women', count: 5 }], days: 12, query: [{ name: 'men', count: 6 }, { name: 'women', count: 5 }] }),
    man_days: solveQuestion({ type: 'man_days', base: { workers: 10, days: 12, hoursPerDay: 8 }, query: { workers: 15, hoursPerDay: 6 }, find: 'days' })
  };
  assert.deepEqual(Object.keys(samples).sort(), Object.keys(TYPES).sort());
  for (const [type, o] of Object.entries(samples)) {
    applyFormulas(o, []);
    assert.ok(o.formulas.builtin.length >= 2, `${type} has no built-in formulas`);
    for (const f of o.formulas.builtin) assert.ok(f.title && f.formula && f.when, `${type}: incomplete formula`);
  }
});

test('built-in two-worker shortcut is worked with the question numbers', () => {
  const o = applyFormulas(two(), []);
  const f = o.formulas.builtin.find(x => x.title === 'Two-worker shortcut');
  assert.match(f.worked, /\(12 × 15\) ÷ \(12 \+ 15\)/);
  assert.match(f.worked, /6 2\/3 days/);
  const o3 = applyFormulas(three(), []);
  assert.equal(o3.formulas.builtin.find(x => x.title === 'Two-worker shortcut'), undefined);
});

/* ---------- custom shortcuts ---------- */
test('custom shortcut that matches: ✓ badge, extra method with scenes', () => {
  const o = applyFormulas(two(), [shortcut()]);
  const c = o.formulas.custom[0];
  assert.equal(c.status, 'ok');
  assert.match(c.calc, /\(12 \* 15\) \/ \(12 \+ 15\) = 6 2\/3 days/);
  const m = o.methods.find(x => x.name === 'Your shortcut: Two-worker shortcut');
  assert.ok(m && m.applicable);
  near(m.answer, 20 / 3);
  assert.match(m.badge, /^✓/);
  assert.ok(m.scenes.length >= 3);
  assert.ok(m.steps.length >= 4);
});

test('custom shortcut that does not fit: ⚠ mismatch is flagged (3 workers)', () => {
  const o = applyFormulas(three(), [shortcut()]);
  assert.equal(o.formulas.custom[0].status, 'mismatch');
  const m = o.methods.find(x => x.name.startsWith('Your shortcut'));
  assert.match(m.badge, /^⚠/);
});

test('condition: shortcut is skipped when the condition is not met', () => {
  const o = applyFormulas(three(), [shortcut({ condition: 'n == 2' })]);
  assert.equal(o.formulas.custom[0].status, 'skipped');
  assert.equal(o.methods.find(x => x.name.startsWith('Your shortcut')), undefined);
  const ok = applyFormulas(two(), [shortcut({ condition: 'n == 2' })]);
  assert.equal(ok.formulas.custom[0].status, 'ok');
});

test('unknown variable gives a helpful error, not a crash', () => {
  const o = applyFormulas(two(), [shortcut({ expr: '(a*z)/(a+z)' })]);
  assert.equal(o.formulas.custom[0].status, 'error');
  assert.match(o.formulas.custom[0].message, /Unknown variable "z"/);
});

test('formulas only show for the question types they apply to; "*" applies to all', () => {
  const o = applyFormulas(two(), [shortcut({ types: ['pipes_cisterns'] }), shortcut({ id: 'zzz999', title: 'Any', types: ['*'], expr: '', formula: 'Work = rate × time' })]);
  assert.equal(o.formulas.custom.length, 1);
  assert.equal(o.formulas.custom[0].title, 'Any');
  assert.equal(o.formulas.custom[0].status, 'info');
});

test('compare:false keeps the result without a ✓/⚠ verdict', () => {
  const o = applyFormulas(three(), [shortcut({ compare: false })]);
  assert.equal(o.formulas.custom[0].status, 'info');
  assert.equal(o.methods.find(x => x.name.startsWith('Your shortcut')).badge, '');
});

test('custom formulas work for other types (men × days × hours)', () => {
  const o = solveQuestion({ type: 'man_days', base: { workers: 10, days: 12, hoursPerDay: 8 }, query: { workers: 15, hoursPerDay: 6 }, find: 'days' });
  applyFormulas(o, [{ id: 'md1234', title: 'MDH', types: ['man_days'], formula: 'd2 = m1×d1×h1 ÷ (m2×h2)', expr: 'm1*d1*h1/(m2*h2)' }]);
  assert.equal(o.formulas.custom[0].status, 'ok');
});

/* ---------- validation + storage ---------- */
test('validateFormula accepts good input and rejects bad input', () => {
  const good = validateFormula({ title: ' Shortcut ', types: ['combined_work'], formula: 'a×b÷(a+b)', expr: '(a*b)/(a+b)', sourceUrl: 'https://youtu.be/xyz', sourceTime: '12:35' });
  assert.equal(good.title, 'Shortcut');
  assert.equal(good.source.time, '12:35');
  assert.match(good.id, /^[a-z0-9]{4,20}$/);
  assert.throws(() => validateFormula({ title: '', types: ['combined_work'], formula: 'x' }), /title/i);
  assert.throws(() => validateFormula({ title: 'x', types: [], formula: 'x' }), /question type/);
  assert.throws(() => validateFormula({ title: 'x', types: ['nonsense'], formula: 'x' }), /Unknown question type/);
  assert.throws(() => validateFormula({ title: 'x', types: ['*'] }), /formula text/i);
  assert.throws(() => validateFormula({ title: 'x', types: ['*'], expr: '(a+' }), /Expression problem/);
  assert.throws(() => validateFormula({ title: 'x', types: ['*'], formula: 'x', sourceUrl: 'javascript:alert(1)' }), /http/);
});

test('formulas are saved to and loaded from a JSON file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-'));
  const file = path.join(dir, 'data', 'formulas.json');
  assert.deepEqual(loadFormulas(file), []);
  const f = validateFormula({ title: 'T', types: ['*'], formula: 'x = y' });
  saveFormulas([f], file);
  assert.deepEqual(loadFormulas(file), [f]);
  fs.rmSync(dir, { recursive: true, force: true });
});
