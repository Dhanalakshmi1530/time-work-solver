'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { solveQuestion } = require('../src/solver');
const { TOPICS, describeTopic } = require('../src/topics');

const topic = p => describeTopic(solveQuestion(p)).subtopic;

test('topic list: 28 subtopics + the pipes extra, with valid statuses', () => {
  assert.equal(TOPICS.length, 29);
  for (const t of TOPICS) assert.ok(['supported', 'partial', 'planned'].includes(t.status), t.name);
});

test('every example in the topic list is a non-empty question', () => {
  for (const t of TOPICS) if (t.example) assert.ok(t.example.length > 20 && t.example.endsWith('?') || t.example.endsWith('.'), t.name);
});

test('questions are labelled with your subtopic names', () => {
  const w2 = [{ name: 'A', days: 12 }, { name: 'B', days: 15 }];
  assert.equal(topic({ type: 'combined_work', workers: w2 }), 'Two People Working Together');
  assert.equal(topic({ type: 'combined_work', workers: [...w2, { name: 'C', days: 60 }] }), 'Three People Working Together');
  assert.equal(topic({ type: 'alternate_days', workers: w2 }), 'Alternate Days');
  assert.equal(topic({ type: 'join_leave', workers: [{ name: 'A', days: 10, stop: 3 }, { name: 'B', days: 15 }] }), 'A & B Work Together, One Leaves');
  assert.equal(topic({ type: 'join_leave', workers: [{ name: 'A', days: 10 }, { name: 'B', days: 15, start: 5 }] }), 'A Works Alone, B Joins');
  assert.equal(topic({ type: 'join_leave', workers: [{ name: 'A', days: 10, stop: 4 }, { name: 'B', days: 15, start: 4 }] }), 'A Works, Then B Works');
  assert.equal(topic({ type: 'join_leave', workers: [{ name: 'A', days: 10 }, { name: 'B', days: 15, start: 2 }, { name: 'C', days: 30, start: 4 }] }), 'A, B & C Joining/Leaving');
  assert.equal(topic({ type: 'wages', workers: w2, total: 1800 }), 'Wages Based on Efficiency (same time)');
  assert.equal(topic({ type: 'wages', workers: [{ name: 'A', days: 10, daysWorked: 4 }, { name: 'B', days: 20, daysWorked: 10 }], total: 900 }), 'Wages Based on Work Done');
  assert.equal(topic({ type: 'man_days', base: { workers: 10, days: 12 }, query: { days: 8 }, find: 'workers' }), 'Men & Days');
  assert.equal(topic({ type: 'man_days', base: { workers: 10, days: 12, hoursPerDay: 8 }, query: { workers: 15, hoursPerDay: 6 } }), 'Men × Days × Hours');
});

test('unsupported answers carry the closest topic', () => {
  const o = solveQuestion({ type: 'unsupported', reason: 'x', missing: 'y', closestTopic: 'Time Ratio' });
  assert.equal(o.closestTopic, 'Time Ratio');
});
