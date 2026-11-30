'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { solveQuestion, frac } = require('../src/solver');

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} is not close to ${b}`);

// Every method card must be renderable: either not applicable (with a reason) or have steps.
function assertRenderable(out) {
  for (const m of out.methods) {
    if (m.applicable) assert.ok(Array.isArray(m.steps) && m.steps.length > 0, `${m.name} has no steps`);
    else assert.ok(m.reason, `${m.name} has no reason`);
  }
  assert.ok(out.explanation.en.length && out.explanation.ta.length);
}

test('frac formats mixed numbers', () => {
  assert.equal(frac(20 / 3), '6 2/3');
  assert.equal(frac(4), '4');
  assert.equal(frac(1 / 4), '1/4');
});

test('combined work: 12 and 15 days -> 6 2/3 days, three methods agree', () => {
  const o = solveQuestion({ type: 'combined_work', workers: [{ name: 'A', days: 12 }, { name: 'B', days: 15 }] });
  assert.equal(o.finalAnswer, '6 2/3 days');
  assert.equal(o.methods.length, 3);
  o.methods.forEach(m => near(m.answer, 20 / 3));
  assertRenderable(o);
});

test('combined work: duplicate worker names are rejected', () => {
  assert.throws(() => solveQuestion({ type: 'combined_work', workers: [{ name: 'A', days: 12 }, { name: 'a', days: 15 }] }), /Duplicate/);
});

test('combined work: non-integer days disables LCM only', () => {
  const o = solveQuestion({ type: 'combined_work', workers: [{ name: 'A', days: 7.5 }, { name: 'B', days: 5 }] });
  assert.equal(o.methods[0].applicable, false);
  near(o.numericAnswer, 3);
});

test('percentage work', () => {
  const o = solveQuestion({ type: 'percentage_work', workers: [{ name: 'A', percent: 20, days: 4 }, { name: 'B', percent: 30, days: 5 }] });
  assert.equal(o.finalAnswer, '9 1/11 days');
  assertRenderable(o);
});

test('partial work: 17/27 in 34 days -> 54 days', () => {
  const o = solveQuestion({ type: 'partial_work', worker: 'A', fraction: '17/27', days: 34 });
  assert.equal(o.finalAnswer, '54 days');
  assertRenderable(o);
});

test('alternate days: A first -> 13 1/4 days and the LCM card is real (bug fix)', () => {
  const o = solveQuestion({ type: 'alternate_days', workers: [{ name: 'A', days: 12 }, { name: 'B', days: 15 }], first: 'A', target: 'full' });
  assert.equal(o.finalAnswer, '13 1/4 days');
  const lcmCard = o.methods.find(m => m.name === 'LCM method');
  assert.ok(lcmCard.applicable);
  near(lcmCard.answer, 13.25);
  assertRenderable(o);
});

test('alternate days: B first, case-insensitive name, and 50% target', () => {
  const b = solveQuestion({ type: 'alternate_days', workers: [{ name: 'A', days: 12 }, { name: 'B', days: 15 }], first: 'b' });
  near(b.numericAnswer, 13.4);
  const half = solveQuestion({ type: 'alternate_days', workers: [{ name: 'A', days: 12 }, { name: 'B', days: 15 }], first: 'A', target: 50 });
  near(half.numericAnswer, 6.6);
  near(half.methods.find(m => m.name === 'LCM method').answer, 6.6);
});

test('alternate days: unknown "first" is rejected', () => {
  assert.throws(() => solveQuestion({ type: 'alternate_days', workers: [{ name: 'A', days: 12 }, { name: 'B', days: 15 }], first: 'C' }), /first/);
});

test('efficiency ratio', () => {
  const o = solveQuestion({ type: 'efficiency_ratio', ratio: { A: 3, B: 2 }, combinedDays: 12 });
  assert.equal(o.finalAnswer, '60 work units');
  assertRenderable(o);
});

test('pipes & cisterns: inlet 6h, outlet 8h -> fills in 24 hours', () => {
  const o = solveQuestion({ type: 'pipes_cisterns', pipes: [{ name: 'P1', hours: 6, kind: 'inlet' }, { name: 'P2', hours: 8, kind: 'outlet' }] });
  assert.equal(o.finalAnswer, '24 hours to fill');
  o.methods.forEach(m => near(m.answer, 24));
  assertRenderable(o);
});

test('pipes & cisterns: net zero never fills; leak counts as outlet; outlet-only empties', () => {
  const never = solveQuestion({ type: 'pipes_cisterns', pipes: [{ name: 'P1', hours: 6, kind: 'inlet' }, { name: 'P2', hours: 6, kind: 'outlet' }] });
  assert.match(never.finalAnswer, /Never/);
  const leak = solveQuestion({ type: 'pipes_cisterns', pipes: [{ name: 'P1', hours: 3, kind: 'inlet' }, { name: 'L', hours: 6, kind: 'leak' }] });
  near(leak.numericAnswer, 6);
  const empty = solveQuestion({ type: 'pipes_cisterns', pipes: [{ name: 'O', hours: 5, kind: 'outlet' }] });
  assert.match(empty.finalAnswer, /5 hours to empty/);
});

test('wages: shared 5:4 when working together', () => {
  const o = solveQuestion({ type: 'wages', workers: [{ name: 'A', days: 12 }, { name: 'B', days: 15 }], total: 1800 });
  assert.equal(o.finalAnswer, 'A: 1000 · B: 800');
  assert.equal(o.methods.filter(m => m.applicable).length, 2);
  assertRenderable(o);
});

test('wages: different days worked use the work-share method', () => {
  const o = solveQuestion({ type: 'wages', workers: [{ name: 'A', days: 10, daysWorked: 4 }, { name: 'B', days: 20, daysWorked: 10 }], total: 900 });
  // A did 4/10 = 0.4, B did 10/20 = 0.5 -> 4:5
  assert.equal(o.finalAnswer, 'A: 400 · B: 500');
  assert.equal(o.methods.find(m => m.name === 'Efficiency-ratio method').applicable, false);
});

test('join/leave: A leaves after day 3 -> 10 1/2 days', () => {
  const o = solveQuestion({ type: 'join_leave', workers: [{ name: 'A', days: 10, start: 0, stop: 3 }, { name: 'B', days: 15 }] });
  assert.equal(o.finalAnswer, '10 1/2 days');
  assertRenderable(o);
});

test('join/leave: a worker joining late', () => {
  // A alone for 5 days (1/2), then A+B (1/10+1/15=1/6): remaining 1/2 -> 3 days => day 8
  const o = solveQuestion({ type: 'join_leave', workers: [{ name: 'A', days: 10 }, { name: 'B', days: 15, start: 5 }] });
  near(o.numericAnswer, 8);
});

test('join/leave: leaves 5 days before the end -> 9 days', () => {
  const o = solveQuestion({ type: 'join_leave', workers: [{ name: 'A', days: 10, leavesBeforeEnd: 5 }, { name: 'B', days: 15 }] });
  near(o.numericAnswer, 9);
  assertRenderable(o);
});

test('join/leave: everyone leaves before the job is done -> error', () => {
  assert.throws(() => solveQuestion({ type: 'join_leave', workers: [{ name: 'A', days: 10, stop: 3 }, { name: 'B', days: 15, stop: 5 }] }), /never finishes/);
});

test('group work: 3 men = 5 women in 12 days; 6 men + 5 women -> 4 days', () => {
  const o = solveQuestion({ type: 'group_work', equivalents: [{ name: 'men', count: 3 }, { name: 'women', count: 5 }], days: 12, query: [{ name: 'men', count: 6 }, { name: 'women', count: 5 }] });
  assert.equal(o.finalAnswer, '4 days');
  o.methods.forEach(m => near(m.answer, 4));
  assertRenderable(o);
});

test('group work: unknown group is rejected', () => {
  assert.throws(() => solveQuestion({ type: 'group_work', equivalents: [{ name: 'men', count: 3 }, { name: 'women', count: 5 }], days: 12, query: [{ name: 'boys', count: 2 }] }), /Unknown group/);
});

test('man-days: 10 men, 12 days, 8h -> 15 men, 6h = 10 2/3 days', () => {
  const o = solveQuestion({ type: 'man_days', base: { workers: 10, days: 12, hoursPerDay: 8 }, query: { workers: 15, hoursPerDay: 6 }, find: 'days' });
  assert.equal(o.finalAnswer, '10 2/3 days');
  o.methods.filter(m => m.applicable).forEach(m => near(m.answer, 32 / 3));
  assertRenderable(o);
});

test('man-days: find workers', () => {
  const o = solveQuestion({ type: 'man_days', base: { workers: 10, days: 12 }, query: { days: 8 }, find: 'workers' });
  assert.equal(o.finalAnswer, '15 workers');
});

test('fraction & percentage steps show the full calculation (20, 30, 60 days)', () => {
  const o = solveQuestion({ type: 'combined_work', workers: [{ name: 'A', days: 20 }, { name: 'B', days: 30 }, { name: 'C', days: 60 }] });
  const f = o.methods.find(m => m.name === 'Fraction method').steps.join('\n');
  assert.match(f, /LCM\(20, 30, 60\) = 60/);
  assert.match(f, /1\/20 = \(1 × 3\)\/\(20 × 3\) = 3\/60/);
  assert.match(f, /3\/60 \+ 2\/60 \+ 1\/60 = \(3 \+ 2 \+ 1\)\/60 = 6\/60/);
  assert.match(f, /Simplify: 6\/60 = 1\/10/);
  assert.match(f, /Time = 1 ÷ \(1\/10\) = 1 × 10\/1 = 10 days/);
  const p = o.methods.find(m => m.name === 'Percentage method').steps.join('\n');
  assert.match(p, /A: 100% ÷ 20 days = 5% per day/);
  assert.match(p, /B: 100% ÷ 30 days = 3 1\/3% per day/);
  assert.match(p, /Add: 5% \+ 3 1\/3% \+ 1 2\/3% = 10% per day/);
  assert.match(p, /Time = 100% ÷ 10% = 10 days/);
});

test('every applicable method of every question type has visual scenes', () => {
  const samples = [
    { type: 'combined_work', workers: [{ name: 'A', days: 12 }, { name: 'B', days: 15 }] },
    { type: 'combined_work', workers: [{ name: 'A', days: 20 }, { name: 'B', days: 30 }, { name: 'C', days: 60 }] },
    { type: 'combined_work', workers: [{ name: 'A', days: 7.5 }, { name: 'B', days: 5 }] },
    { type: 'percentage_work', workers: [{ name: 'A', percent: 20, days: 4 }, { name: 'B', percent: 30, days: 5 }] },
    { type: 'partial_work', worker: 'A', fraction: '17/27', days: 34 },
    { type: 'alternate_days', workers: [{ name: 'A', days: 12 }, { name: 'B', days: 15 }], first: 'A', target: 'full' },
    { type: 'efficiency_ratio', ratio: { A: 3, B: 2 }, combinedDays: 12 },
    { type: 'pipes_cisterns', pipes: [{ name: 'P1', hours: 6, kind: 'inlet' }, { name: 'P2', hours: 8, kind: 'outlet' }] },
    { type: 'wages', workers: [{ name: 'A', days: 12 }, { name: 'B', days: 15 }], total: 1800 },
    { type: 'join_leave', workers: [{ name: 'A', days: 10, stop: 3 }, { name: 'B', days: 15 }] },
    { type: 'join_leave', workers: [{ name: 'A', days: 10, leavesBeforeEnd: 5 }, { name: 'B', days: 15 }] },
    { type: 'group_work', equivalents: [{ name: 'men', count: 3 }, { name: 'women', count: 5 }], days: 12, query: [{ name: 'men', count: 6 }, { name: 'women', count: 5 }] },
    { type: 'man_days', base: { workers: 10, days: 12, hoursPerDay: 8 }, query: { workers: 15, hoursPerDay: 6 }, find: 'days' }
  ];
  for (const s of samples) {
    const o = solveQuestion(s);
    assert.equal(o.sceneError, undefined, `${s.type}: ${o.sceneError}`);
    for (const m of o.methods.filter(x => x.applicable)) {
      assert.ok(Array.isArray(m.scenes) && m.scenes.length > 0, `${s.type} / ${m.name} has no scenes`);
      for (const sc of m.scenes) assert.ok(sc.title !== undefined && Array.isArray(sc.blocks) && sc.blocks.length > 0, `${s.type} / ${m.name}: empty scene`);
    }
  }
});

test('rich (not fallback) scenes for the LCM, Fraction and Percentage methods', () => {
  const o = solveQuestion({ type: 'combined_work', workers: [{ name: 'A', days: 12 }, { name: 'B', days: 15 }] });
  const titles = n => o.methods.find(m => m.name === n).scenes.map(s => s.title);
  assert.deepEqual(titles('LCM method'), ['Find the LCM', 'Efficiency of each', 'Add efficiencies', 'Divide to get time', 'Check']);
  assert.equal(titles('Fraction method')[0], 'The whole is 1');
  assert.equal(titles('Percentage method')[0], 'The whole is 100%');
});

test('unsupported and unknown models', () => {
  const u = solveQuestion({ type: 'unsupported', reason: 'cyclic work', missing: 'cycle length' });
  assert.equal(u.ok, false);
  assert.equal(u.unsupported, true);
  assert.throws(() => solveQuestion({ type: 'nonsense' }), /not supported/);
  assert.throws(() => solveQuestion(null), /Invalid/);
});
