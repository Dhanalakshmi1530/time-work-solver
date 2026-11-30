'use strict';
/*
 * Builds "visual scenes" for every method of every question type.
 * A scene = { title, blocks: [...] }. Block kinds (rendered by public/visual.js):
 *   { k:'big',  t }                         heading line
 *   { k:'cap',  t }                         caption
 *   { k:'chips', items:[{t,hl}] }           number chips (e.g. multiples)
 *   { k:'row',  cells:[{t,c,f,tick}], h }   segmented bar; c = colour class, f = flex width, tick = label under the cell
 *   { k:'bars', items:[{t,pct,c}] }         horizontal comparison bars
 *   { k:'eq',   lines:[{n,t,b}] }           numbered calculation lines (b = bold)
 */

const CL = ['A', 'B', 'C', 'D'];
const trim = s => String(s).trim();
const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
const segs = (n, t, c) => (n <= 24 ? Array.from({ length: n }, () => ({ t, c, f: 1 })) : [{ t: `${n} × ${t}`, c, f: 1 }]);
const isOutlet = k => /^(out|leak|empty|waste|drain)/i.test(trim(k || ''));

function attachScenes(o, H) {
  const p = o.parsed || {};
  const ctx = { one: 'day', unit: 'days', thing: 'job' };
  let items = null;

  if (p.type === 'combined_work') {
    items = p.workers.map(w => ({ name: trim(w.name), days: +w.days, sign: 1 }));
  } else if (p.type === 'percentage_work') {
    items = p.workers.map(w => {
      const pc = +w.percent, d = +w.days, r = pc / d, nm = trim(w.name);
      return {
        name: nm, days: 100 / r, sign: 1,
        pctNote: `${nm}: ${pc}% ÷ ${d} days = ${H.frac(r)}% per day`,
        fracNote: `${nm}: ${H.frac(pc / 100)} of the job in ${d} days → ${H.frac(pc / 100)} ÷ ${d} = ${H.frac(r / 100)} per day`
      };
    });
  } else if (p.type === 'partial_work') {
    let n, d;
    if (typeof p.fraction === 'number') { n = p.fraction; d = 1; } else [n, d] = String(p.fraction || '').split('/').map(Number);
    if (d === undefined) d = 1;
    const days = +p.days, nm = trim(p.worker || 'Worker'), pc = n / d * 100;
    items = [{
      name: nm, days: days * d / n, sign: 1,
      fracNote: `${nm}: ${H.frac(n)}/${d} of the job in ${days} days → (${H.frac(n)}/${d}) ÷ ${days} = ${H.frac(n / d / days)} per day`,
      pctNote: `${nm}: ${H.frac(pc)}% in ${days} days → ${H.frac(pc)}% ÷ ${days} = ${H.frac(pc / days)}% per day`
    }];
  } else if (p.type === 'pipes_cisterns') {
    Object.assign(ctx, { one: 'hour', unit: 'hours', thing: 'tank' });
    items = p.pipes.map(x => ({ name: trim(x.name), days: +x.hours, sign: isOutlet(x.kind) ? -1 : 1 }));
  } else if (p.type === 'group_work') {
    items = p.query.map(q => {
      const g = p.equivalents.find(e => trim(e.name).toLowerCase() === trim(q.name).toLowerCase());
      return { name: `${q.count} ${trim(g.name)}`, days: (+g.count * +p.days) / +q.count, sign: 1 };
    });
  }

  for (const m of o.methods) {
    if (!m.applicable || m.scenes) continue;
    let sc = null;
    try {
      if (items) {
        const kind = /^(LCM|Efficiency-unit)/.test(m.name) ? 'lcm' : /^Fraction/.test(m.name) ? 'fraction' : /^Percentage/.test(m.name) ? 'percent' : null;
        if (kind) sc = rateScenes(kind, items, ctx, H);
      }
      if (!sc && p.type === 'alternate_days') sc = altScenes(o, m, H);
    } catch (e) { sc = null; }
    m.scenes = sc || fallbackScenes(o, m);
  }
}

/* ---------- rate-based problems: LCM / Fraction / Percentage walkthroughs ---------- */
function rateScenes(kind, items, ctx, H) {
  const { frac, lcm, clean, gcd } = H;
  const { one, unit, thing } = ctx;
  const net = items.reduce((s, x) => s + x.sign / x.days, 0);
  if (!(Math.abs(net) > 1e-12)) return null;
  const aNet = Math.abs(net), T = 1 / aNet;
  const single = items.length === 1;
  const allInt = items.every(x => Number.isInteger(x.days));
  const cls = (x, i) => (x.sign < 0 ? 'R' : CL[i % 4]);
  const maxD = Math.max(...items.map(x => x.days));
  const verb = net < 0 ? 'empty' : thing === 'tank' ? 'fill' : 'finish';
  const pos = items.map((x, i) => ({ x, i })).filter(e => e.x.sign > 0);
  const neg = items.map((x, i) => ({ x, i })).filter(e => e.x.sign < 0);
  const sg = (x, i) => (i === 0 ? (x.sign < 0 ? '−' : '') : (x.sign < 0 ? ' − ' : ' + '));

  const daysRow = (cumFn, totalLabel) => {
    const full = Math.floor(T + 1e-9), rem = clean(T - full), cells = [];
    if (full <= 14) for (let d = 1; d <= full; d++) cells.push({ t: `${cap1(one)} ${d}`, c: 'A', f: 1, tick: cumFn(d) });
    else cells.push({ t: `${full} full ${unit}`, c: 'A', f: full, tick: cumFn(full) });
    if (rem > 1e-9) cells.push({ t: `${frac(rem)} ${one}`, c: 'R', f: rem, tick: totalLabel });
    else cells[cells.length - 1].tick = totalLabel;
    return { k: 'row', cells, h: 34 };
  };

  const checkBlocks = () => {
    if (single || neg.length) return [{ k: 'cap', t: `Together it takes ${frac(T)} ${unit} to ${verb} the whole ${thing}.` }];
    const mx = Math.max(maxD, T);
    return [
      { k: 'cap', t: `Time to ${verb} the whole ${thing}` },
      { k: 'bars', items: [...items.map((x, i) => ({ t: `${x.name} alone: ${frac(x.days)} ${unit}`, pct: x.days / mx * 100, c: cls(x, i) })), { t: `Together: ${frac(T)} ${unit}`, pct: T / mx * 100, c: 'T' }] },
      { k: 'cap', t: `${frac(T)} is less than ${items.map(x => frac(x.days)).join(' and ')}, so the answer is sensible.` }
    ];
  };

  const stackRows = (valFn, textFn) => {
    const out = [];
    if (pos.length) out.push({ k: 'row', cells: pos.map(e => ({ t: textFn(e.x, e.i), c: cls(e.x, e.i), f: Math.abs(valFn(e.x, e.i)) })), h: 30 });
    if (neg.length) out.push({ k: 'row', cells: neg.map(e => ({ t: textFn(e.x, e.i), c: 'R', f: Math.abs(valFn(e.x, e.i)) })), h: 30 });
    return out;
  };

  /* ----- LCM ----- */
  if (kind === 'lcm') {
    if (!allInt) return null;
    const L = items.map(x => x.days).reduce(lcm, 1);
    const u = items.map(x => L / x.days);
    const netU = items.reduce((s, x, i) => s + x.sign * u[i], 0), aN = Math.abs(netU);
    const mult = d => {
      const a = [];
      for (let v = d, i = 0; v <= L && i < 7; v += d, i++) a.push(v);
      const more = a[a.length - 1] < L;
      return [...a.map(v => ({ t: String(v), hl: v === L })), ...(more ? [{ t: '…' }, { t: String(L), hl: true }] : [])];
    };
    const sc = [];
    const s1 = [{ k: 'big', t: 'Smallest number every time divides into' }];
    const seen = new Set();
    items.forEach(x => {
      if (seen.has(x.days)) return;
      seen.add(x.days);
      s1.push({ k: 'cap', t: `Multiples of ${x.days}` }, { k: 'chips', items: mult(x.days) });
    });
    s1.push({ k: 'cap', t: `First match is ${L}, so the whole ${thing} = ${L} units.` }, { k: 'row', cells: [{ t: `Whole ${thing} = ${L} units`, c: 'T', f: 1 }], h: 30 });
    sc.push({ title: 'Find the LCM', blocks: s1 });

    const s2 = [{ k: 'big', t: `Work per ${one} = ${L} ÷ time` }];
    items.forEach((x, i) => {
      s2.push({ k: 'cap', t: `${x.name}: ${L} ÷ ${x.days} = ${u[i]} units per ${one} (${x.days} ${unit} × ${u[i]} = ${L})` });
      s2.push({ k: 'row', cells: segs(x.days, String(u[i]), cls(x, i)) });
    });
    sc.push({ title: 'Efficiency of each', blocks: s2 });

    if (!single) {
      sc.push({
        title: 'Add efficiencies',
        blocks: [
          { k: 'big', t: `One ${one} together = ${items.map((x, i) => `${sg(x, i)}${u[i]}`).join('')} = ${netU} units` },
          ...stackRows((x, i) => u[i], (x, i) => `${x.name} ${u[i]}`),
          { k: 'row', cells: [{ t: `Net: ${aN} units per ${one}`, c: 'T', f: 1 }], h: 30 },
          { k: 'cap', t: neg.length ? 'Inflow adds, outflow (red) takes away.' : `Together they do ${aN} units every ${one}.` }
        ]
      });
    }
    const full = Math.floor(T + 1e-9), done = full * aN, left = clean(L - done);
    const lines = (Number.isInteger(clean(T)) || full === 0)
      ? [{ t: `${L} ÷ ${aN} = ${frac(T)} ${unit}`, b: true }]
      : [
        { n: 1, t: `${full} full ${unit} = ${full} × ${aN} = ${done} units done` },
        { n: 2, t: `Units left = ${L} − ${done} = ${left}` },
        { n: 3, t: `${left} ÷ ${aN} = ${frac(left / aN)} of a ${one}` },
        { n: 4, t: `Total = ${full} + ${frac(left / aN)} = ${frac(T)} ${unit}`, b: true }];
    sc.push({
      title: 'Divide to get time',
      blocks: [
        { k: 'big', t: `${L} ÷ ${aN} = ${frac(T)} ${unit}` },
        { k: 'cap', t: `The ${L}-unit ${thing}, cut into ${one}s of ${aN} units each. Numbers below show units finished.` },
        daysRow(d => String(aN * d), String(L)),
        { k: 'eq', lines }
      ]
    });
    sc.push({ title: 'Check', blocks: [{ k: 'big', t: 'Sense check' }, ...checkBlocks()] });
    return sc;
  }

  /* ----- Fraction ----- */
  if (kind === 'fraction') {
    const sc = [];
    sc.push({ title: 'The whole is 1', blocks: [{ k: 'big', t: `Take the whole ${thing} as 1` }, { k: 'cap', t: 'Every amount of work is a fraction of this one whole.' }, { k: 'row', cells: [{ t: `Whole ${thing} = 1`, c: 'T', f: 1 }], h: 30 }] });

    const s2 = [{ k: 'big', t: `Work in one ${one} = 1 ÷ time` }];
    items.forEach((x, i) => {
      s2.push({ k: 'cap', t: x.fracNote || `${x.name}: 1 ÷ ${frac(x.days)} = 1/${frac(x.days)} per ${one}${x.sign < 0 ? ' (removes work)' : ''}` });
      const d = x.days;
      s2.push({ k: 'row', cells: Number.isInteger(d) ? segs(d, `1/${d}`, cls(x, i)) : (d > 1 ? [{ t: `1 ${one} = ${frac(1 / d)}`, c: cls(x, i), f: 1 }, { t: 'rest', c: 'N', f: d - 1 }] : [{ t: `1 ${one} = ${frac(1 / d)}`, c: cls(x, i), f: 1 }]) });
    });
    sc.push({ title: 'One day of work', blocks: s2 });

    let L = null, k = null, netN = null, n = null, dd = null;
    if (allInt) {
      L = items.map(x => x.days).reduce(lcm, 1);
      k = items.map(x => L / x.days);
      netN = items.reduce((s, x, i) => s + x.sign * k[i], 0);
      const g = gcd(Math.abs(netN), L);
      n = Math.abs(netN) / g; dd = L / g;
    }
    if (allInt && !single) {
      sc.push({
        title: 'Common denominator',
        blocks: [
          { k: 'big', t: `Make the denominators equal (LCM = ${L})` },
          { k: 'eq', lines: items.map((x, i) => ({ n: i + 1, t: `${x.name}: 1/${x.days} = (1 × ${k[i]})/(${x.days} × ${k[i]}) = ${k[i]}/${L}` })) }
        ]
      });
    }
    if (!single) {
      const addLines = allInt
        ? [{ n: 1, t: `${items.map((x, i) => `${sg(x, i)}${k[i]}/${L}`).join('')} = (${items.map((x, i) => `${sg(x, i)}${k[i]}`).join('')})/${L} = ${Math.abs(netN)}/${L}` },
          ...(gcd(Math.abs(netN), L) > 1 ? [{ n: 2, t: `Simplify: ${Math.abs(netN)}/${L} = ${n}/${dd}`, b: true }] : [])]
        : [{ n: 1, t: `${items.map((x, i) => `${sg(x, i)}${frac(1 / x.days)}`).join('')} = ${frac(aNet)}`, b: true }];
      sc.push({
        title: 'Add the fractions',
        blocks: [
          { k: 'big', t: `One ${one} together = ${allInt ? `${n}/${dd}` : frac(aNet)}` },
          ...(allInt ? stackRows((x, i) => k[i], (x, i) => `${x.name} ${k[i]}/${L}`) : []),
          { k: 'row', cells: [{ t: `Net: ${allInt ? `${n}/${dd}` : frac(aNet)} per ${one}`, c: 'T', f: 1 }], h: 30 },
          { k: 'eq', lines: addLines }
        ]
      });
    }
    const rateTxt = allInt ? `${n}/${dd}` : frac(aNet);
    sc.push({
      title: 'Flip to get time',
      blocks: [
        { k: 'big', t: `Time = 1 ÷ (${rateTxt}) = ${frac(T)} ${unit}` },
        { k: 'cap', t: `The whole ${thing} (1) cut into ${one}s of ${rateTxt} each. Numbers below show the fraction finished.` },
        daysRow(d => frac(aNet * d), '1'),
        { k: 'eq', lines: [{ n: 1, t: `Dividing by a fraction = multiplying by its flip: 1 ÷ (${rateTxt})${allInt ? ` = ${dd}/${n}` : ''} = ${frac(T)} ${unit}`, b: true }] }
      ]
    });
    sc.push({ title: 'Check', blocks: [{ k: 'big', t: `Check: ${frac(T)} × ${rateTxt} = 1 whole ${thing} ✓` }, ...checkBlocks()] });
    return sc;
  }

  /* ----- Percentage ----- */
  const pct = items.map(x => 100 / x.days);
  const pt = v => `${frac(v)}%`;
  const sum = 100 * aNet;
  const sc = [];
  sc.push({ title: 'The whole is 100%', blocks: [{ k: 'big', t: `Take the whole ${thing} as 100%` }, { k: 'cap', t: 'Every amount of work is a percentage of this whole.' }, { k: 'row', cells: [{ t: `Whole ${thing} = 100%`, c: 'T', f: 1 }], h: 30 }] });

  const s2 = [{ k: 'big', t: `Percent per ${one} = 100% ÷ time` }];
  items.forEach((x, i) => {
    s2.push({ k: 'cap', t: x.pctNote || `${x.name}: 100% ÷ ${frac(x.days)} ${unit} = ${pt(pct[i])} per ${one}${x.sign < 0 ? ' (removes work)' : ''}` });
    const d = x.days;
    s2.push({ k: 'row', cells: Number.isInteger(d) ? segs(d, pt(pct[i]), cls(x, i)) : (d > 1 ? [{ t: `1 ${one} = ${pt(pct[i])}`, c: cls(x, i), f: 1 }, { t: 'rest', c: 'N', f: d - 1 }] : [{ t: `1 ${one} = ${pt(pct[i])}`, c: cls(x, i), f: 1 }]) });
  });
  sc.push({ title: 'Percent per day', blocks: s2 });

  if (!single) {
    sc.push({
      title: 'Add the percentages',
      blocks: [
        { k: 'big', t: `One ${one} together = ${items.map((x, i) => `${sg(x, i)}${pt(pct[i])}`).join('')} = ${pt(sum)}` },
        ...stackRows((x, i) => pct[i], (x, i) => `${x.name} ${pt(pct[i])}`),
        { k: 'row', cells: [{ t: `Net: ${pt(sum)} per ${one}`, c: 'T', f: 1 }], h: 30 }
      ]
    });
  }
  sc.push({
    title: 'Divide to get time',
    blocks: [
      { k: 'big', t: `100% ÷ ${pt(sum)} = ${frac(T)} ${unit}` },
      { k: 'cap', t: `The whole ${thing} (100%) cut into ${one}s of ${pt(sum)} each. Numbers below show the percentage finished.` },
      daysRow(d => pt(clean(sum * d)), '100%'),
      { k: 'eq', lines: [{ n: 1, t: `Time = 100% ÷ ${pt(sum)} = ${frac(T)} ${unit}`, b: true }] }
    ]
  });
  sc.push({ title: 'Check', blocks: [{ k: 'big', t: `Check: ${frac(T)} × ${pt(sum)} = 100% ✓` }, ...checkBlocks()] });
  return sc;
}

/* ---------- alternate-day timeline ---------- */
function altScenes(o, m, H) {
  const rows = o.visualization && o.visualization.rows;
  if (!rows || !rows.length) return null;
  const { frac, clean, lcm } = H, p = o.parsed;
  const days = p.workers.map(w => +w.days);
  const order = [...new Set(rows.map(r => r.worker))];
  const clsOf = n => CL[order.indexOf(n) % 4];
  const mode = /^LCM/.test(m.name) ? 'lcm' : /^Percentage/.test(m.name) ? 'percent' : 'fraction';
  const L = days.every(Number.isInteger) ? days.reduce(lcm, 1) : 1;
  const work = r => (mode === 'lcm' ? String(clean(r.work * L)) : mode === 'percent' ? `${clean(r.work * 100)}%` : frac(r.work));
  const cum = r => (mode === 'lcm' ? String(clean(r.cumulative * L)) : mode === 'percent' ? `${clean(r.cumulative * 100)}%` : frac(r.cumulative));
  const shown = rows.slice(0, 14), more = rows.length - shown.length;
  const tail = more > 0 ? [{ t: `… +${more} more`, c: 'N', f: 2, tick: '' }] : [];

  const last = rows[rows.length - 1];
  const w = p.workers.find(x => trim(x.name) === last.worker);
  const partial = clean(last.work * (+w.days));
  const whole = mode === 'lcm' ? `${L} units` : mode === 'percent' ? '100%' : '1';
  return [
    { title: 'Who works when', blocks: [{ k: 'big', t: 'The workers take turns, one day each' }, { k: 'row', cells: [...shown.map(r => ({ t: r.worker, c: clsOf(r.worker), f: 1, tick: `Day ${r.day}` })), ...tail], h: 34 }] },
    { title: 'Work each day', blocks: [{ k: 'big', t: `Whole job = ${whole}` }, { k: 'cap', t: 'Each box shows the work done that day; the number below is the running total.' }, { k: 'row', cells: [...shown.map(r => ({ t: work(r), c: clsOf(r.worker), f: 1, tick: cum(r) })), ...tail], h: 34 }] },
    {
      title: 'Finish',
      blocks: [
        { k: 'big', t: `Total = ${frac(o.numericAnswer)} days` },
        {
          k: 'eq', lines: [
            { n: 1, t: `Full days before the last one = ${rows.length - 1}` },
            { n: 2, t: `Last day (${last.worker}) needs only ${work(last)} of the work` },
            { n: 3, t: partial >= 1 - 1e-9 ? 'That is a full day.' : `That is ${frac(partial)} of a day` },
            { n: 4, t: `Total = ${rows.length - 1} + ${frac(partial)} = ${frac(o.numericAnswer)} days`, b: true }]
        }
      ]
    }
  ];
}

/* ---------- fallback: any method gets a step-by-step player ---------- */
function fallbackScenes(o, m) {
  const sc = [];
  const v = o.visualization;
  if (v && v.type === 'bars' && v.items && v.items.length) {
    const mx = Math.max(...v.items.map(i => i.value)) || 1;
    sc.push({ title: 'Overview', blocks: [{ k: 'big', t: v.title || 'Overview' }, { k: 'bars', items: v.items.map((it, i) => ({ t: `${it.name}: ${it.label}`, pct: it.value / mx * 100, c: CL[i % 4] })) }] });
  }
  const steps = m.steps || [];
  for (let i = 0; i < steps.length; i += 3) {
    sc.push({ title: `Steps ${i + 1}–${Math.min(i + 3, steps.length)}`, blocks: [{ k: 'eq', lines: steps.slice(i, i + 3).map((t, j) => ({ n: i + j + 1, t })) }] });
  }
  return sc.length ? sc : null;
}

module.exports = { attachScenes };
