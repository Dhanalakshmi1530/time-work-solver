'use strict';

const { attachScenes } = require('./scenes');

/* ---------- helpers ---------- */
function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; }
function lcm(a, b) { return Math.abs(a * b) / gcd(a, b); }
function clean(n) { return Math.abs(n) < 1e-10 ? 0 : Number(n.toFixed(10)); }
function money(n) { return clean(Math.round(n * 100) / 100); }

// Number -> readable mixed fraction ("6 2/3"). Falls back to a decimal when no neat fraction exists.
function frac(x) {
  if (!Number.isFinite(x)) return String(x);
  const sign = x < 0 ? '-' : '';
  x = Math.abs(x);
  let bn = Math.round(x), bd = 1, err = Math.abs(x - bn);
  for (let d = 1; d <= 10000; d++) {
    const n = Math.round(x * d), e = Math.abs(x - n / d);
    if (e < err) { bn = n; bd = d; err = e; }
    if (e < 1e-10) break;
  }
  if (err > 1e-6) return sign + String(clean(x));
  const g = gcd(bn, bd);
  bn /= g; bd /= g;
  if (bd === 1) return sign + bn;
  const w = Math.floor(bn / bd), r = bn % bd;
  return sign + (w ? `${w} ${r}/${bd}` : `${r}/${bd}`);
}

const method = (name, answer, steps, unit = 'days') => ({ name, applicable: true, answer, steps, unit });
const notApplicable = (name, reason) => ({ name, applicable: false, reason });
const trim = s => String(s).trim();
const isNum = v => v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v));

function base(type, p) {
  return { ok: true, questionType: type, parsed: p, methods: [], visualization: null, finalAnswer: null, explanation: { en: [], ta: [] } };
}

function checkNames(list, label = 'worker') {
  const seen = new Set();
  for (const item of list) {
    const key = trim(item.name).toLowerCase();
    if (seen.has(key)) throw Error(`Duplicate ${label} name "${item.name}". Use unique names.`);
    seen.add(key);
  }
}

function check(ws, field, min = 2) {
  if (!Array.isArray(ws) || ws.length < min) throw Error(`At least ${min} workers are required.`);
  for (const w of ws) if (!w || !w.name || !(Number(w[field]) > 0)) throw Error(`Each worker needs a valid ${field}.`);
  checkNames(ws);
}

/* ---------- shared step-by-step writers (Fraction & Percentage methods) ---------- */
// items: [{ name, days, sign }]  (sign -1 = removes work: outlet pipe / leak)
function fractionSteps(items, o = {}) {
  const unit = o.unit || 'days', one = o.one || 'day', thing = o.thing || 'job';
  const steps = [`Take the whole ${thing} as 1.`];
  items.forEach(x => steps.push(`${x.name}: finishes 1 whole ${thing} in ${x.days} ${unit}, so work in 1 ${one} = 1 ÷ ${x.days} = 1/${x.days}${x.sign < 0 ? ' (this one removes work)' : ''}`));
  const net = items.reduce((s, x) => s + x.sign / x.days, 0), aNet = Math.abs(net);
  if (aNet < 1e-12) { steps.push('The net work per unit time is 0, so it never finishes.'); return steps; }
  const sg = (x, i) => (i === 0 ? (x.sign < 0 ? '−' : '') : (x.sign < 0 ? ' − ' : ' + '));
  if (items.every(x => Number.isInteger(x.days))) {
    const L = items.map(x => x.days).reduce(lcm, 1), k = items.map(x => L / x.days);
    if (items.length > 1) {
      steps.push(`Make the denominators equal: LCM(${items.map(x => x.days).join(', ')}) = ${L}`);
      items.forEach((x, i) => steps.push(`${x.name}: 1/${x.days} = (1 × ${k[i]})/(${x.days} × ${k[i]}) = ${k[i]}/${L}`));
    }
    const netN = items.reduce((s, x, i) => s + x.sign * k[i], 0), a = Math.abs(netN);
    if (items.length > 1) steps.push(`Add the fractions (add the tops, keep the bottom): ${items.map((x, i) => `${sg(x, i)}${k[i]}/${L}`).join('')} = (${items.map((x, i) => `${sg(x, i)}${k[i]}`).join('')})/${L} = ${a}/${L}`);
    const g = gcd(a, L), n = a / g, d = L / g;
    if (g > 1) steps.push(`Simplify: ${a}/${L} = ${n}/${d} (divide top and bottom by ${g})`);
    steps.push(`Time = 1 ÷ (${n}/${d}) = 1 × ${d}/${n} = ${frac(d / n)} ${unit} (flip the fraction)`);
    steps.push(`Check: ${frac(d / n)} × ${n}/${d} = 1 whole ${thing} ✓`);
  } else {
    if (items.length > 1) steps.push(`Add: ${items.map((x, i) => `${sg(x, i)}${frac(1 / x.days)}`).join('')} = ${frac(aNet)} per ${one}`);
    steps.push(`Time = 1 ÷ ${frac(aNet)} = ${frac(1 / aNet)} ${unit} (flip the fraction)`);
    steps.push(`Check: ${frac(1 / aNet)} × ${frac(aNet)} = 1 whole ${thing} ✓`);
  }
  return steps;
}

function percentSteps(items, o = {}) {
  const unit = o.unit || 'days', one = o.one || 'day', thing = o.thing || 'job';
  const pct = items.map(x => 100 / x.days), pt = v => `${frac(v)}%`;
  const approx = v => (Number.isInteger(clean(v)) ? '' : ` (≈ ${clean(Number(v.toFixed(4)))}%)`);
  const steps = [`Take the whole ${thing} as 100%.`];
  items.forEach((x, i) => steps.push(`${x.name}: 100% ÷ ${x.days} ${unit} = ${pt(pct[i])} per ${one}${approx(pct[i])}${x.sign < 0 ? ' (this one removes work)' : ''}`));
  const sum = items.reduce((s, x, i) => s + x.sign * pct[i], 0), a = Math.abs(sum);
  if (a < 1e-9) { steps.push('The net work per unit time is 0, so it never finishes.'); return steps; }
  if (items.length > 1) steps.push(`Add: ${items.map((x, i) => `${i === 0 ? (x.sign < 0 ? '−' : '') : (x.sign < 0 ? ' − ' : ' + ')}${pt(pct[i])}`).join('')} = ${pt(a)} per ${one}`);
  steps.push(`Time = 100% ÷ ${pt(a)} = ${frac(100 / a)} ${unit}`);
  steps.push(`Check: ${frac(100 / a)} × ${pt(a)} = 100% ✓`);
  return steps;
}

/* ---------- 1. individual & combined work ---------- */
function combined(p) {
  check(p.workers, 'days');
  const ws = p.workers.map(w => ({ name: trim(w.name), days: +w.days, rate: 1 / +w.days }));
  const rate = ws.reduce((s, w) => s + w.rate, 0), ans = 1 / rate;
  const o = base('Individual & Combined Work', p);

  if (ws.every(w => Number.isInteger(w.days))) {
    const total = ws.map(w => w.days).reduce(lcm, 1);
    const units = ws.map(w => ({ name: w.name, days: w.days, perDay: total / w.days }));
    const sum = units.reduce((s, u) => s + u.perDay, 0);
    o.methods.push(method('LCM method', clean(total / sum), [
      `LCM(${ws.map(w => w.days).join(', ')}) = ${total} units`,
      ...units.map(u => `${u.name}: ${total}/${u.days} = ${u.perDay} units/day`),
      `Combined efficiency = ${sum} units/day`,
      `Time = ${total}/${sum} = ${frac(ans)} days`]));
  } else {
    o.methods.push(notApplicable('LCM method', 'Whole-number completion times are needed for this convenient LCM model.'));
  }
  const wi = ws.map(w => ({ name: w.name, days: w.days, sign: 1 }));
  o.methods.push(method('Fraction method', clean(ans), fractionSteps(wi)));
  o.methods.push(method('Percentage method', clean(ans), percentSteps(wi)));

  o.finalAnswer = frac(ans) + ' days';
  o.numericAnswer = clean(ans);
  o.visualization = { type: 'combined_work', workers: ws.map(w => ({ name: w.name, days: w.days, percentPerDay: clean(w.rate * 100) })), combinedRate: clean(rate * 100) };
  o.explanation.en = ['Find each worker’s one-day work.', 'Add the daily rates because they work together.', 'Divide the whole job by the combined daily rate.'];
  o.explanation.ta = ['ஒவ்வொருவரும் ஒரு நாளில் செய்யும் வேலையைக் கணக்கிடு.', 'ஒன்றாக வேலை செய்வதால் தினசரி வேலை அளவுகளைக் கூட்டு.', 'மொத்த வேலையை combined daily rate-ஆல் வகுத்தால் நாட்கள் கிடைக்கும்.'];
  return o;
}

/* ---------- 2. percentage work ---------- */
function percentage(p) {
  check(p.workers, 'days');
  const ws = p.workers.map(w => ({ name: trim(w.name), percent: +w.percent, days: +w.days }));
  if (ws.some(w => !(w.percent > 0 && w.percent <= 100))) throw Error('Each percentage must be above 0 and at most 100.');
  ws.forEach(w => { w.rate = w.percent / w.days; });
  const rate = ws.reduce((s, w) => s + w.rate, 0), ans = 100 / rate;
  const o = base('Percentage Work', p);

  o.methods.push(method('Percentage method', clean(ans), [
    ...ws.map(w => `${w.name}: ${w.percent}%/${w.days} = ${clean(w.rate)}% per day`),
    `Combined daily work = ${clean(rate)}%`,
    `Time = 100/${clean(rate)} = ${frac(ans)} days`]));
  o.methods.push(method('Fraction method', clean(ans), [
    ...ws.map(w => `${w.name}: daily fraction = ${frac(w.percent / 100 / w.days)}`),
    `Combined daily fraction = ${frac(rate / 100)}`,
    `Time = 1/${frac(rate / 100)} = ${frac(ans)} days`]));
  o.methods.push(notApplicable('LCM method', 'Fraction/percentage methods are the natural exact methods for percentage data.'));

  o.finalAnswer = frac(ans) + ' days';
  o.numericAnswer = clean(ans);
  o.visualization = { type: 'percentage_work', workers: ws.map(w => ({ name: w.name, percent: w.percent, days: w.days, rate: clean(w.rate) })), combinedRate: clean(rate) };
  o.explanation.en = ['Convert each percentage into percentage completed per day.', 'Add the daily percentages.', 'Divide 100% by the combined daily percentage.'];
  o.explanation.ta = ['ஒவ்வொருவரின் சதவீதத்தையும் நாட்களால் வகுத்து ஒரு நாள் வேலையை காண்க.', 'தினசரி சதவீதங்களை கூட்டுக.', '100%-ஐ combined daily percentage-ஆல் வகுக்கவும்.'];
  return o;
}

/* ---------- 3. fraction of work completed ---------- */
function partial(p) {
  const days = +p.days;
  let n, d;
  if (typeof p.fraction === 'number') { n = p.fraction; d = 1; }
  else [n, d] = String(p.fraction || '').split('/').map(Number);
  if (d === undefined) d = 1;
  if (!(days > 0 && n > 0 && d >= n)) throw Error('Use a fraction such as 17/27 (not above 1) and positive days.');
  const rate = n / d / days, ans = 1 / rate;
  const o = base('Fraction of Work Completed', p);

  o.methods.push(method('Fraction method', clean(ans), [
    `Completed ${frac(n)}/${d} in ${days} days`,
    `One-day work = (${n}/${d})/${days} = ${frac(rate)}`,
    `Full time = 1/${frac(rate)} = ${frac(ans)} days`]));
  o.methods.push(method('Percentage method', clean(ans), [
    `${n}/${d} = ${clean(n / d * 100)}%`,
    `Daily work = ${clean(rate * 100)}%`,
    `Full time = 100/${clean(rate * 100)} = ${frac(ans)} days`]));
  o.methods.push(notApplicable('LCM method', 'The fraction method is the direct natural method.'));

  o.finalAnswer = frac(ans) + ' days';
  o.numericAnswer = clean(ans);
  o.visualization = { type: 'partial_work', fraction: `${n}/${d}`, completed: n / d, days, dailyRate: rate * 100 };
  o.explanation.en = ['Divide the completed fraction by days to get one-day work.', 'Take its reciprocal to get the full-job time.'];
  o.explanation.ta = ['முடித்த fraction-ஐ நாட்களால் வகுத்தால் ஒரு நாள் வேலை கிடைக்கும்.', 'அதன் reciprocal எடுத்தால் முழு வேலையை முடிக்கும் நாட்கள் கிடைக்கும்.'];
  return o;
}

/* ---------- 4. alternate-day work ---------- */
function alternate(p) {
  check(p.workers, 'days');
  if (p.workers.length !== 2) throw Error('The alternate-day model supports exactly two workers.');
  const [a, b] = p.workers.map(w => ({ name: trim(w.name), days: +w.days, rate: 1 / +w.days }));

  let seq = [a, b];
  if (p.first !== undefined && p.first !== null && trim(p.first) !== '') {
    const f = trim(p.first).toLowerCase();
    if (f === b.name.toLowerCase()) seq = [b, a];
    else if (f !== a.name.toLowerCase()) throw Error(`"first" must be ${a.name} or ${b.name}.`);
  }
  const target = (p.target === undefined || p.target === null || p.target === 'full') ? 1 : +p.target / 100;
  if (!(target > 0 && target <= 1)) throw Error('Target must be "full" or a percentage from 1 to 100.');

  let done = 0, day = 0, lastRaw = 0;
  const rows = [];
  while (done < target - 1e-10) {
    if (day >= 2000) throw Error('This takes more than 2000 alternating days; too long to list day by day.');
    const w = seq[day % 2], work = Math.min(w.rate, target - done);
    done += work; day++; lastRaw = work;
    rows.push({ day, worker: w.name, work: clean(work), cumulative: clean(done) });
  }
  const elapsed = rows.length - 1 + lastRaw / seq[(rows.length - 1) % 2].rate;
  const o = base('Alternate-day Work', p);

  o.methods.push(method('Alternate-day timeline', clean(elapsed), rows.map(r => `Day ${r.day}: ${r.worker} works ${frac(r.work)}; cumulative = ${clean(r.cumulative * 100)}%`).concat([`Total time = ${frac(elapsed)} days`])));

  if (Number.isInteger(a.days) && Number.isInteger(b.days)) {
    const total = lcm(a.days, b.days);
    const u = seq.map(w => total / w.days), pair = u[0] + u[1], need = total * target;
    const cycles = Math.floor(need / pair + 1e-9), rem = clean(need - cycles * pair);
    let t;
    const steps = [
      `LCM(${a.days}, ${b.days}) = ${total} units; target = ${clean(need)} units`,
      `${seq[0].name} = ${u[0]} units/day, ${seq[1].name} = ${u[1]} units/day`,
      `2-day cycle (${seq[0].name} then ${seq[1].name}) = ${pair} units`,
      `Full cycles = ${cycles} → ${cycles * pair} units in ${cycles * 2} days`];
    if (rem <= 1e-9) { t = cycles * 2; steps.push('No work remains.'); }
    else if (rem <= u[0] + 1e-9) { t = cycles * 2 + rem / u[0]; steps.push(`Remaining ${rem} units: ${seq[0].name} needs ${rem}/${u[0]} = ${frac(rem / u[0])} day`); }
    else { t = cycles * 2 + 1 + (rem - u[0]) / u[1]; steps.push(`Remaining ${rem} units: ${seq[0].name} does ${u[0]} on one day, then ${seq[1].name} needs ${clean(rem - u[0])}/${u[1]} = ${frac((rem - u[0]) / u[1])} day`); }
    steps.push(`Total time = ${frac(t)} days`);
    o.methods.push(method('LCM method', clean(t), steps));
  } else {
    o.methods.push(notApplicable('LCM method', 'Whole-number completion times are needed for the LCM unit blocks.'));
  }
  o.methods.push(method('Fraction method', clean(elapsed), [
    `${a.name} daily work = 1/${a.days}`, `${b.name} daily work = 1/${b.days}`,
    `Work in one 2-day cycle = ${frac(a.rate + b.rate)}`,
    'Apply each rate on its assigned day, counting only the needed part of the last day.',
    `Total time = ${frac(elapsed)} days`]));

  o.finalAnswer = frac(elapsed) + ' days';
  o.numericAnswer = clean(elapsed);
  o.visualization = { type: 'alternate_days', rows };
  o.explanation.en = ['List who works on each day.', 'Add that worker’s daily contribution.', 'On the last day, count only the fraction of the day needed.'];
  o.explanation.ta = ['ஒவ்வொரு நாளும் யார் வேலை செய்கிறார்கள் என்று வரிசைப்படுத்து.', 'அந்த நாளின் வேலையை cumulative work-இல் சேர்.', 'கடைசி நாளில் மீதமுள்ள வேலையை முடிக்கத் தேவையான நாளின் பகுதியை மட்டும் கணக்கிடு.'];
  return o;
}

/* ---------- 5. efficiency ratio ---------- */
function efficiency(p) {
  const r = p.ratio || {}, names = Object.keys(r), days = +p.combinedDays;
  if (names.length < 2 || names.some(n => !(+r[n] > 0)) || !(days > 0)) throw Error('Provide a positive efficiency ratio and combined days.');
  const sum = names.reduce((s, n) => s + +r[n], 0), total = sum * days;
  const o = base('Efficiency Ratio', p);
  o.methods.push(method('Efficiency ratio method', clean(total), [
    `Efficiency ratio = ${names.map(n => `${n}:${r[n]}`).join(' = ')}`,
    `Combined efficiency = ${sum} units/day`,
    `Total work = ${days} × ${sum} = ${clean(total)} units`,
    ...names.map(n => `${n} alone would take ${frac(total / +r[n])} days`)], 'work units'));
  o.finalAnswer = frac(total) + ' work units';
  o.numericAnswer = clean(total);
  o.visualization = { type: 'efficiency_ratio', ratio: names.map(n => ({ name: n, value: +r[n] })), totalWork: clean(total) };
  o.explanation.en = ['Treat ratio values as efficiency units.', 'Add them to get combined daily efficiency.', 'Multiply by the combined duration to get total work units.'];
  o.explanation.ta = ['Ratio values-ஐ efficiency units-ஆக எடுத்துக்கொள்.', 'அவற்றைக் கூட்டி combined efficiency கண்டுபிடி.', 'Combined days-ஆல் பெருக்கினால் total work units கிடைக்கும்.'];
  return o;
}

/* ---------- 6. pipes & cisterns ---------- */
function pipes(p) {
  const ps = p.pipes;
  if (!Array.isArray(ps) || ps.length < 1) throw Error('At least one pipe is required.');
  for (const x of ps) if (!x || !x.name || !(Number(x.hours) > 0)) throw Error('Each pipe needs a name and positive hours.');
  checkNames(ps, 'pipe');
  const list = ps.map(x => ({
    name: trim(x.name), hours: +x.hours,
    outlet: /^(out|leak|empty|waste|drain)/i.test(trim(x.kind || '')),
    sign: /^(out|leak|empty|waste|drain)/i.test(trim(x.kind || '')) ? -1 : 1
  }));
  list.forEach(x => { x.rate = x.sign / x.hours; });
  const net = list.reduce((s, x) => s + x.rate, 0);
  const o = base('Pipes & Cisterns', p);
  const kind = x => (x.outlet ? 'outlet' : 'inlet');
  const stuck = Math.abs(net) < 1e-12;
  const ans = stuck ? null : 1 / Math.abs(net);
  const verb = net > 0 ? 'fill' : 'empty';

  if (list.every(x => Number.isInteger(x.hours))) {
    const L = list.map(x => x.hours).reduce(lcm, 1);
    const netUnits = list.reduce((s, x) => s + x.sign * (L / x.hours), 0);
    const steps = [`Tank capacity = LCM(${list.map(x => x.hours).join(', ')}) = ${L} units`,
      ...list.map(x => `${x.name} (${kind(x)}): ${x.sign > 0 ? '+' : '-'}${L / x.hours} units/hour`),
      `Net = ${netUnits} units/hour`];
    steps.push(stuck ? 'Inflow equals outflow, so the level never changes.' : `Time to ${verb} = ${L}/${Math.abs(netUnits)} = ${frac(ans)} hours`);
    o.methods.push(method('LCM method', stuck ? 'never' : clean(ans), steps, stuck ? '' : 'hours'));
  } else {
    o.methods.push(notApplicable('LCM method', 'Whole-number hours are needed for the LCM capacity model.'));
  }
  const pi = list.map(x => ({ name: x.name, days: x.hours, sign: x.sign })), po = { unit: 'hours', one: 'hour', thing: 'tank' };
  o.methods.push(method('Fraction method', stuck ? 'never' : clean(ans), fractionSteps(pi, po), stuck ? '' : 'hours'));
  o.methods.push(method('Percentage method', stuck ? 'never' : clean(ans), percentSteps(pi, po), stuck ? '' : 'hours'));

  o.finalAnswer = stuck ? 'Never (inflow equals outflow)' : `${frac(ans)} hours to ${verb}`;
  o.numericAnswer = stuck ? null : clean(ans);
  const maxAbs = Math.max(...list.map(x => Math.abs(x.rate)));
  o.visualization = { type: 'bars', title: 'Flow per hour (fraction of tank)', items: list.map(x => ({ name: x.name, value: Math.abs(x.rate) / maxAbs * 100, label: `${x.sign > 0 ? '+' : '-'}${frac(1 / x.hours)} / h` })) };
  o.explanation.en = ['Inlet pipes add to the tank; outlet pipes and leaks remove from it.', 'Find each pipe’s one-hour part: +1/hours for inlets, −1/hours for outlets.', 'Add them to get the net part per hour, then take the reciprocal for the time.'];
  o.explanation.ta = ['Inlet pipe தொட்டியை நிரப்பும்; outlet pipe / கசிவு தொட்டியை காலி செய்யும்.', 'ஒவ்வொரு pipe-ன் ஒரு மணிநேர பகுதி: inlet +1/மணி, outlet −1/மணி.', 'அவற்றைக் கூட்டி net பகுதியைக் காண்க; அதன் reciprocal தான் நேரம்.'];
  return o;
}

/* ---------- 7. wages ---------- */
function wages(p) {
  check(p.workers, 'days');
  const total = +p.total;
  if (!(total > 0)) throw Error('Total wages must be a positive amount.');
  const cur = p.currency ? trim(p.currency) : '';
  const ws = p.workers.map(w => ({ name: trim(w.name), days: +w.days, rate: 1 / +w.days, worked: isNum(w.daysWorked) ? +w.daysWorked : null }));
  if (ws.some(w => w.worked !== null && !(w.worked > 0))) throw Error('Days worked must be positive.');
  const together = 1 / ws.reduce((s, w) => s + w.rate, 0);
  ws.forEach(w => { if (w.worked === null) w.worked = together; w.work = w.rate * w.worked; });
  const W = ws.reduce((s, w) => s + w.work, 0);
  ws.forEach(w => { w.share = w.work / W; w.pay = total * w.share; });
  const o = base('Wages (shared by work done)', p);
  const answerText = ws.map(w => `${w.name}: ${cur}${money(w.pay)}`).join(' · ');

  o.methods.push(method('Work-share method', answerText, [
    ...ws.map(w => `${w.name}: work done = (1/${w.days}) × ${frac(w.worked)} days = ${frac(w.work)} of the job`),
    `Total work done = ${frac(W)}`,
    ...ws.map(w => `${w.name}'s share = ${frac(w.share)} → ${cur}${money(w.pay)}`)], ''));

  const sameTime = ws.every(w => Math.abs(w.worked - ws[0].worked) < 1e-9);
  if (sameTime && ws.every(w => Number.isInteger(w.days))) {
    const L = ws.map(w => w.days).reduce(lcm, 1), u = ws.map(w => L / w.days), S = u.reduce((s, x) => s + x, 0);
    o.methods.push(method('Efficiency-ratio method', answerText, [
      `Same working time, so wages are in the ratio of efficiencies (L = ${L})`,
      `Ratio ${ws.map(w => w.name).join(':')} = ${u.join(':')}`,
      ...ws.map((w, i) => `${w.name} = ${total} × ${u[i]}/${S} = ${cur}${money(total * u[i] / S)}`)], ''));
  } else {
    o.methods.push(notApplicable('Efficiency-ratio method', 'Workers worked for different durations, so the work-share method is used.'));
  }
  o.finalAnswer = answerText;
  o.numericAnswer = null;
  o.visualization = { type: 'bars', title: 'Share of the total wages', items: ws.map(w => ({ name: w.name, value: w.share * 100, label: `${cur}${money(w.pay)}` })) };
  o.explanation.en = ['Wages are divided in proportion to the work each person actually did.', 'Work done = one-day work × days worked.', 'Each share = total wages × (their work ÷ total work).'];
  o.explanation.ta = ['ஊதியம் ஒவ்வொருவரும் செய்த வேலையின் விகிதத்தில் பிரிக்கப்படும்.', 'செய்த வேலை = ஒரு நாள் வேலை × வேலை செய்த நாட்கள்.', 'ஒவ்வொருவரின் பங்கு = மொத்த ஊதியம் × (அவர் வேலை ÷ மொத்த வேலை).'];
  return o;
}

/* ---------- 8. workers joining / leaving ---------- */
function joinLeave(p) {
  check(p.workers, 'days');
  const ws = p.workers.map(w => ({
    name: trim(w.name), days: +w.days, rate: 1 / +w.days,
    start: isNum(w.start) ? +w.start : 0,
    stop: isNum(w.stop) ? +w.stop : null,
    before: isNum(w.leavesBeforeEnd) ? +w.leavesBeforeEnd : null
  }));
  for (const w of ws) {
    if (!(w.start >= 0)) throw Error(`${w.name}: start day must be 0 or more.`);
    if (w.stop !== null && !(w.stop > w.start)) throw Error(`${w.name}: stop day must be after the start day.`);
    if (w.before !== null && !(w.before >= 0)) throw Error(`${w.name}: "leaves before end" must be 0 or more.`);
    if (w.stop !== null && w.before !== null) throw Error(`${w.name}: give either a stop day or "leaves before end", not both.`);
  }
  const o = base('Workers Joining & Leaving', p);
  const contribution = {};
  let T;

  if (ws.some(w => w.before !== null)) {
    if (ws.some(w => w.stop !== null)) throw Error('Mixing fixed stop days with "leaves before end" is not supported.');
    const R = ws.reduce((s, w) => s + w.rate, 0);
    const k = ws.reduce((s, w) => s + w.rate * ((w.before || 0) + w.start), 0);
    T = (1 + k) / R;
    for (const w of ws) {
      if (T - (w.before || 0) < w.start - 1e-9) throw Error(`${w.name} would leave before joining; check the values.`);
      contribution[w.name] = w.rate * (T - (w.before || 0) - w.start);
    }
    o.methods.push(method('Equation method', clean(T), [
      'Let the whole job take T days.',
      ...ws.map(w => `${w.name} works ${w.start ? `from day ${w.start} ` : ''}for T − ${(w.before || 0) + w.start} days → (T − ${(w.before || 0) + w.start})/${w.days}`),
      `Sum of work = 1  ⇒  ${ws.map(w => `(T − ${(w.before || 0) + w.start})/${w.days}`).join(' + ')} = 1`,
      `T × ${frac(R)} = ${frac(1 + k)}`,
      `T = ${frac(T)} days`]));
  } else {
    const times = [...new Set([0, ...ws.map(w => w.start), ...ws.filter(w => w.stop !== null).map(w => w.stop)])].sort((x, y) => x - y);
    ws.forEach(w => { contribution[w.name] = 0; });
    let done = 0, finish = null;
    const steps = [];
    for (let i = 0; i < times.length && finish === null; i++) {
      const t0 = times[i], t1 = i + 1 < times.length ? times[i + 1] : Infinity;
      const active = ws.filter(w => w.start <= t0 + 1e-12 && (w.stop === null || w.stop > t0 + 1e-12));
      const rate = active.reduce((s, w) => s + w.rate, 0);
      const label = active.length ? active.map(w => w.name).join(' + ') : 'nobody';
      if (Number.isFinite(t1)) {
        const seg = rate * (t1 - t0);
        if (rate > 0 && done + seg >= 1 - 1e-10) {
          finish = t0 + (1 - done) / rate;
          active.forEach(w => { contribution[w.name] += w.rate * (finish - t0); });
          steps.push(`Day ${frac(t0)}–${frac(t1)}: ${label} (${frac(rate)} per day); remaining ${frac(1 - done)} ÷ ${frac(rate)} = ${frac(finish - t0)} days → finishes on day ${frac(finish)}`);
        } else {
          done += seg;
          active.forEach(w => { contribution[w.name] += w.rate * (t1 - t0); });
          steps.push(`Day ${frac(t0)}–${frac(t1)}: ${label} (${frac(rate)} per day) → ${frac(seg)}; total so far ${frac(done)}`);
        }
      } else {
        if (!(rate > 0)) throw Error('Nobody is left working, so the job never finishes.');
        finish = t0 + (1 - done) / rate;
        active.forEach(w => { contribution[w.name] += w.rate * (finish - t0); });
        steps.push(`From day ${frac(t0)}: ${label} (${frac(rate)} per day); remaining ${frac(1 - done)} ÷ ${frac(rate)} = ${frac(finish - t0)} days → finishes on day ${frac(finish)}`);
      }
    }
    T = finish;
    o.methods.push(method('Timeline method', clean(T), [...steps, `Total time = ${frac(T)} days`]));
  }
  o.methods.push(notApplicable('LCM method', 'Variable schedules are handled exactly by the timeline/equation methods above.'));
  o.finalAnswer = frac(T) + ' days';
  o.numericAnswer = clean(T);
  const maxC = Math.max(...Object.values(contribution));
  o.visualization = { type: 'bars', title: 'Share of the job done by each worker', items: ws.map(w => ({ name: w.name, value: contribution[w.name] / maxC * 100, label: `${frac(contribution[w.name])} of job` })) };
  o.explanation.en = ['Split the timeline wherever someone joins or leaves.', 'In each part, add the active workers’ daily rates and compute the work done.', 'Continue until the total reaches 1 (the whole job); the last part may be a fraction of a day.'];
  o.explanation.ta = ['யாராவது சேரும் / விலகும் இடத்தில் காலவரிசையைப் பிரிக்கவும்.', 'ஒவ்வொரு பகுதியிலும் வேலை செய்பவர்களின் தினசரி வேலையைக் கூட்டி வேலை அளவைக் காண்க.', 'மொத்தம் 1 (முழு வேலை) ஆகும் வரை தொடரவும்; கடைசி பகுதி ஒரு நாளின் பகுதியாக இருக்கலாம்.'];
  return o;
}

/* ---------- 9. equivalent groups (men / women / boys) ---------- */
function group(p) {
  const eq = p.equivalents, q = p.query, days = +p.days;
  if (!Array.isArray(eq) || eq.length < 2 || !Array.isArray(q) || q.length < 1) throw Error('Give at least two equivalent groups and the groups to evaluate.');
  if (eq.some(g => !g || !g.name || !(Number(g.count) > 0)) || !(days > 0)) throw Error('Each group needs a name and positive count, and days must be positive.');
  checkNames(eq, 'group');
  const find = name => eq.find(g => trim(g.name).toLowerCase() === trim(name).toLowerCase());
  const used = q.map(x => {
    const g = find(x && x.name || '');
    if (!g || !(Number(x.count) > 0)) throw Error(`Unknown group or invalid count in the question: ${x && x.name}.`);
    return { name: trim(g.name), count: +x.count, eqCount: +g.count };
  });
  const rate = used.reduce((s, u) => s + u.count / (u.eqCount * days), 0), ans = 1 / rate;
  const o = base('Men · Women · Boys (equivalent workers)', p);

  if (eq.every(g => Number.isInteger(+g.count))) {
    const L = eq.map(g => +g.count).reduce(lcm, 1);
    const perDay = used.reduce((s, u) => s + u.count * (L / u.eqCount), 0);
    o.methods.push(method('Efficiency-unit method', clean(L * days / perDay), [
      `${eq.map(g => `${g.count} ${trim(g.name)}`).join(' = ')} each finish the job in ${days} days`,
      `Take LCM(${eq.map(g => g.count).join(', ')}) = ${L}; one ${trim(eq[0].name)} = ${L / eq[0].count} units/day` + eq.slice(1).map(g => `, one ${trim(g.name)} = ${L / g.count}`).join(''),
      `Total work = ${L} × ${days} = ${L * days} units`,
      ...used.map(u => `${u.count} ${u.name} = ${u.count} × ${L / u.eqCount} = ${u.count * (L / u.eqCount)} units/day`),
      `Combined = ${perDay} units/day`,
      `Time = ${L * days}/${perDay} = ${frac(ans)} days`]));
  } else {
    o.methods.push(notApplicable('Efficiency-unit method', 'Whole-number counts are needed for the unit model.'));
  }
  o.methods.push(method('Fraction method', clean(ans), [
    ...used.map(u => `One ${u.name}: 1/(${u.eqCount} × ${days}) of the job per day`),
    ...used.map(u => `${u.count} ${u.name}: ${u.count}/(${u.eqCount} × ${days}) = ${frac(u.count / (u.eqCount * days))} per day`),
    `Combined = ${frac(rate)} per day`,
    `Time = 1/${frac(rate)} = ${frac(ans)} days`]));
  o.finalAnswer = frac(ans) + ' days';
  o.numericAnswer = clean(ans);
  o.visualization = { type: 'bars', title: 'Work per day by each group', items: used.map(u => ({ name: `${u.count} ${u.name}`, value: (u.count / (u.eqCount * days)) / rate * 100, label: `${frac(u.count / (u.eqCount * days))} / day` })) };
  o.explanation.en = ['If 3 men = 5 women (same job, same time), their efficiencies are in the inverse ratio of the counts.', 'Convert every worker into the same efficiency unit.', 'Add the daily units of the new team and divide the total work by it.'];
  o.explanation.ta = ['3 ஆண்கள் = 5 பெண்கள் எனில், அவர்களின் திறன் எண்ணிக்கையின் தலைகீழ் விகிதத்தில் இருக்கும்.', 'எல்லாரையும் ஒரே efficiency unit-ஆக மாற்று.', 'புதிய குழுவின் தினசரி units-ஐக் கூட்டி மொத்த வேலையை வகுக்கவும்.'];
  return o;
}

/* ---------- 10. man-days / hours ---------- */
function manDays(p) {
  const b = p.base || {}, q = p.query || {};
  const find = p.find === 'workers' ? 'workers' : 'days';
  const h1 = isNum(b.hoursPerDay) ? +b.hoursPerDay : 1, h2 = isNum(q.hoursPerDay) ? +q.hoursPerDay : h1;
  if (!(+b.workers > 0 && +b.days > 0 && h1 > 0 && h2 > 0)) throw Error('Base workers, days and hours must be positive.');
  const manHours = b.workers * b.days * h1, o = base('Man-days / Man-hours', p);
  let ans, unit, steps;
  if (find === 'days') {
    if (!(+q.workers > 0)) throw Error('New number of workers is required.');
    ans = manHours / (q.workers * h2); unit = 'days';
    steps = [`Total work = ${b.workers} × ${b.days}${h1 !== 1 ? ` × ${h1}` : ''} = ${clean(manHours)} man-${h1 !== 1 ? 'hours' : 'days'}`,
      `Days = ${clean(manHours)} ÷ (${q.workers}${h2 !== 1 ? ` × ${h2}` : ''}) = ${frac(ans)} days`];
    o.methods.push(method('Man-days method', clean(ans), steps, unit));
    o.methods.push(method('Inverse proportion method', clean(ans), [
      'Days ∝ 1/(workers × hours per day)',
      `Days = ${b.days} × (${b.workers}/${q.workers})${h1 !== h2 ? ` × (${h1}/${h2})` : ''} = ${frac(ans)} days`], unit));
    o.finalAnswer = frac(ans) + ' days';
  } else {
    if (!(+q.days > 0)) throw Error('Target days are required to find the number of workers.');
    ans = manHours / (q.days * h2); unit = 'workers';
    steps = [`Total work = ${clean(manHours)} man-${h1 !== 1 ? 'hours' : 'days'}`,
      `Workers = ${clean(manHours)} ÷ (${q.days}${h2 !== 1 ? ` × ${h2}` : ''}) = ${frac(ans)}${Number.isInteger(clean(ans)) ? '' : ` → round up to ${Math.ceil(clean(ans))}`}`];
    o.methods.push(method('Man-days method', clean(ans), steps, unit));
    o.methods.push(notApplicable('Inverse proportion method', 'The man-days method is the direct method here.'));
    o.finalAnswer = Number.isInteger(clean(ans)) ? `${frac(ans)} workers` : `${frac(ans)} workers (round up to ${Math.ceil(clean(ans))})`;
  }
  o.numericAnswer = clean(ans);
  o.explanation.en = ['Total work = workers × days (× hours per day).', 'The same work with a different team: divide the total by the new workers (× hours).', 'More workers means fewer days: they are inversely proportional.'];
  o.explanation.ta = ['மொத்த வேலை = ஆட்கள் × நாட்கள் (× நாளுக்கு மணி).', 'புதிய குழுவுக்கு: மொத்த வேலையை புதிய ஆட்களால் (× மணி) வகுக்கவும்.', 'ஆட்கள் அதிகம் என்றால் நாட்கள் குறைவு: இவை தலைகீழ் விகிதத்தில் இருக்கும்.'];
  return o;
}

/* ---------- dispatcher ---------- */
function dispatch(p) {
  if (!p || typeof p !== 'object') throw Error('Invalid question extraction.');
  switch (p.type) {
    case 'combined_work': return combined(p);
    case 'percentage_work': return percentage(p);
    case 'partial_work': return partial(p);
    case 'alternate_days': return alternate(p);
    case 'efficiency_ratio': return efficiency(p);
    case 'pipes_cisterns': return pipes(p);
    case 'wages': return wages(p);
    case 'join_leave': return joinLeave(p);
    case 'group_work': return group(p);
    case 'man_days': return manDays(p);
    case 'unsupported': return { ok: false, unsupported: true, reason: p.reason || 'Unsupported question model.', missing: p.missing || '', closestTopic: p.closestTopic || '' };
    default: throw Error(`Question model ${p.type} is not supported.`);
  }
}

function solveQuestion(p) {
  const o = dispatch(p);
  if (o && o.ok) {
    try { attachScenes(o, { frac, lcm, clean, gcd }); } catch (e) { o.sceneError = String(e.message || e); }
  }
  return o;
}

module.exports = { solveQuestion, frac, lcm };
