'use strict';
/*
 * Your Time & Work subtopic list, with what this app supports today.
 * status: 'supported' | 'partial' | 'planned'
 */
const { TYPES } = require('./formulas');

const TOPICS = [
  { name: 'Work Rate / One-Day Work', status: 'partial', note: 'Shown inside every solution; no stand-alone "find one-day work" question yet.' },
  { name: 'Basic Time & Work Problems', status: 'supported', example: 'A can complete a job in 12 days and B in 15 days. How long will they take together?' },
  { name: 'LCM Method', status: 'supported', note: 'Shown as one of the methods whenever the times are whole numbers.', example: 'A can do a job in 20 days, B in 30 days and C in 60 days. How long will all three take together?' },
  { name: 'Individual Work', status: 'partial', note: 'Finds the combined time; the reverse ("together 8 days, A alone 12, find B") is not supported yet.' },
  { name: 'Two People Working Together', status: 'supported', example: 'A can finish a job in 10 days and B in 15 days. How long will they take together?' },
  { name: 'Three People Working Together', status: 'supported', example: 'A, B and C can finish a job in 20, 30 and 60 days respectively. How long will all three take together?' },
  { name: 'Efficiency & Time Relationship', status: 'planned' },
  { name: 'Efficiency Ratio', status: 'partial', note: 'Only "ratio + combined days → total work units".', example: 'The efficiency of A and B is in the ratio 3:2. Together they finish a job in 12 days. What is the total work in units?' },
  { name: 'Time Ratio', status: 'planned' },
  { name: 'Men & Days', status: 'supported', example: '10 men can finish a job in 12 days. How many men are needed to finish it in 8 days?' },
  { name: 'Men, Women & Children', status: 'supported', example: 'If 3 men or 5 women can finish a job in 12 days, how long will 6 men and 5 women take together?' },
  { name: 'A Works Alone, B Joins', status: 'supported', example: 'A can do a job in 10 days. B (15 days alone) joins A after 5 days. In how many days is the job finished?' },
  { name: 'A & B Work Together, One Leaves', status: 'supported', example: 'A can do a job in 10 days and B in 15 days. They work together for 3 days, then A leaves. How many days in all to finish the job?' },
  { name: 'A Works, Then B Works', status: 'supported', example: 'A can do a job in 10 days and B in 15 days. A works alone for the first 4 days and then B finishes the rest alone. How many days in all?' },
  { name: 'A, B & C Joining/Leaving', status: 'supported', example: 'A, B and C can do a job in 10, 15 and 30 days. A starts the job, B joins after 2 days and C joins after 4 days. In how many days is the job finished?' },
  { name: 'Alternate Days', status: 'supported', example: 'A can finish a job in 10 days and B in 15 days. They work on alternate days, starting with A. How long to finish the job?' },
  { name: 'Alternate Days with Different Efficiencies', status: 'supported', note: 'Two workers only; three workers in rotation are not supported yet.', example: 'A can finish a job in 12 days and B in 15 days. They work on alternate days, starting with B. How long to finish the job?' },
  { name: 'Fraction of Work', status: 'supported', example: 'A completes 3/8 of a job in 9 days. How many days will A take to finish the whole job?' },
  { name: 'Remaining Work', status: 'partial', note: 'Works inside "A leaves, B finishes the rest"; no stand-alone "x% remaining" question yet.' },
  { name: 'Work Done in Different Days', status: 'supported', example: 'A completes 25% of a job in 5 days and B completes 40% of the same job in 8 days. How many days will they take together?' },
  { name: 'Work Done in Different Hours', status: 'partial', note: 'Only through the men × days × hours question.' },
  { name: 'Men × Days × Hours', status: 'supported', example: '10 men can build a wall in 12 days working 8 hours a day. How many days will 15 men take working 6 hours a day?' },
  { name: 'Efficiency × Men × Days × Hours', status: 'planned' },
  { name: 'Percentage Change in Efficiency', status: 'planned' },
  { name: 'Percentage Change in Time', status: 'planned' },
  { name: 'Work & Wages', status: 'supported', example: 'A can do a job in 12 days and B in 15 days. They are paid 1800 in total for working together until it is finished. What is each share?' },
  { name: 'Wages Based on Efficiency', status: 'partial', note: 'Needs the days each person takes, not a ratio like "wages in the ratio 3:2".', example: 'A can do a job in 10 days and B in 15 days. They finish it together for a total payment of 2500. What does each get?' },
  { name: 'Wages Based on Work Done', status: 'supported', example: 'A can do a job in 10 days and B in 20 days. A works for 4 days and B for 10 days. They are paid 900 in total. What does each get?' },
  { name: 'Pipes & Cisterns (extra topic)', status: 'supported', example: 'A pipe fills a tank in 6 hours and another pipe empties it in 8 hours. If both are open, how long to fill the tank?' }
];

const has = v => v !== undefined && v !== null && v !== '';

// Which of your subtopics does this solved question belong to?
function describeTopic(o) {
  const p = o.parsed || {};
  const type = TYPES[p.type] || p.type;
  let sub = type;
  const ws = p.workers || [];
  switch (p.type) {
    case 'combined_work':
      sub = ws.length === 2 ? 'Two People Working Together' : ws.length === 3 ? 'Three People Working Together' : `${ws.length} People Working Together`;
      break;
    case 'percentage_work': sub = 'Work Done in Different Days (percentages)'; break;
    case 'partial_work': sub = 'Fraction of Work'; break;
    case 'alternate_days': sub = 'Alternate Days'; break;
    case 'efficiency_ratio': sub = 'Efficiency Ratio'; break;
    case 'pipes_cisterns': sub = 'Pipes & Cisterns (extra topic)'; break;
    case 'wages': sub = ws.some(w => has(w.daysWorked)) ? 'Wages Based on Work Done' : 'Wages Based on Efficiency (same time)'; break;
    case 'group_work': sub = 'Men, Women & Children'; break;
    case 'man_days': sub = p.base && has(p.base.hoursPerDay) ? 'Men × Days × Hours' : 'Men & Days'; break;
    case 'join_leave': {
      const before = ws.some(w => has(w.leavesBeforeEnd));
      const stops = ws.filter(w => has(w.stop));
      const late = ws.filter(w => has(w.start) && +w.start > 0);
      if (ws.length >= 3) sub = 'A, B & C Joining/Leaving';
      else if (before || (stops.length && !late.length)) sub = 'A & B Work Together, One Leaves';
      else if (stops.length && late.length) sub = 'A Works, Then B Works';
      else if (late.length) sub = 'A Works Alone, B Joins';
      else sub = 'Joining & Leaving';
      break;
    }
    default: break;
  }
  return { type, subtopic: sub };
}

module.exports = { TOPICS, describeTopic };
