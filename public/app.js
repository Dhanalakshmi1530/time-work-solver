const $ = id => document.getElementById(id);
let last = null;

const examples = [
  'A can complete a job in 12 days and B can complete it in 15 days. How long will they take together?',
  'A completes 20% of a job in 4 days. B completes 30% of the same job in 5 days. How many days will they take together?',
  'A completes 17/27 of a job in 34 days. How many days will A take to finish the whole job?',
  'A can finish a job in 12 days and B in 15 days. They work on alternate days, starting with A. How long to finish the job?',
  'A pipe fills a tank in 6 hours and another pipe empties it in 8 hours. If both are open, how long to fill the tank?',
  'A can do a job in 12 days and B in 15 days. They are paid 1800 in total for working together until it is finished. What is each share?',
  'A can do a job in 10 days and B in 15 days. They work together for 3 days, then A leaves. How many days in all to finish the job?',
  'If 3 men or 5 women can finish a job in 12 days, how long will 6 men and 5 women take together?',
  '10 men can build a wall in 12 days working 8 hours a day. How many days will 15 men take working 6 hours a day?'
];
let ex = 0;

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function health() {
  try {
    const d = await (await fetch('/api/health')).json();
    $('status').textContent = d.openrouterConfigured ? `${d.provider === 'gemini' ? 'Gemini' : 'OpenRouter'} ready · ${d.model}` : 'API key not set · demo available';
  } catch {
    $('status').textContent = 'Server unavailable';
  }
}

function bar(name, widthPct, cls, label) {
  return `<div class="barrow"><b>${esc(name)}</b><div class="track"><div class="fill ${cls}" style="width:${Math.max(2, Math.min(100, widthPct))}%"></div></div><span>${esc(label)}</span></div>`;
}

function visual(v) {
  if (!v) return '';
  if (v.type === 'combined_work' || v.type === 'percentage_work') {
    const val = w => (w.percentPerDay !== undefined ? w.percentPerDay : w.rate);
    const max = Math.max(...v.workers.map(val));
    return '<h3>Daily work comparison</h3>'
      + v.workers.map((w, i) => bar(w.name, val(w) / max * 100, i % 2 ? 'purple' : '', `${Number(val(w)).toFixed(4)}% / day`)).join('')
      + `<p><b>Combined daily work:</b> ${Number(v.combinedRate).toFixed(4)}% per day</p>`;
  }
  if (v.type === 'bars') {
    return `<h3>${esc(v.title || '')}</h3>` + v.items.map((it, i) => bar(it.name, it.value, i % 2 ? 'purple' : '', it.label)).join('');
  }
  if (v.type === 'alternate_days') {
    return '<h3>Day-by-day timeline</h3><div class="timeline">'
      + v.rows.map(r => `<div class="day"><strong>${esc(r.worker)}</strong>Day ${r.day}<br>${(r.work * 100).toFixed(2)}%</div>`).join('') + '</div>';
  }
  if (v.type === 'partial_work') {
    return `<h3>Work completed</h3><div class="track" style="height:23px"><div class="fill" style="height:23px;width:${v.completed * 100}%"></div></div><p>${esc(v.fraction)} completed in ${v.days} days · ${v.dailyRate.toFixed(4)}% per day</p>`;
  }
  if (v.type === 'efficiency_ratio') {
    const max = Math.max(...v.ratio.map(x => x.value));
    return '<h3>Efficiency ratio</h3>' + v.ratio.map((r, i) => bar(r.name, r.value / max * 100, i % 2 ? 'purple' : '', `${r.value} units`)).join('');
  }
  return '';
}

function methodCard(m, i) {
  if (!m.applicable) {
    return `<article class="method"><h3>${esc(m.name)}</h3><p class="no">Not applicable: ${esc(m.reason || 'Not suitable for this question.')}</p></article>`;
  }
  const hasAnswer = m.answer !== undefined && m.answer !== null;
  const title = esc(m.name) + (hasAnswer ? ` — ${esc(String(m.answer))}${m.unit ? ' ' + esc(m.unit) : ''}` : '');
  const badge = m.badge ? ` <span class="badge ${m.badge.startsWith('✓') ? 'good' : 'warn'}">${esc(m.badge)}</span>` : '';
  const player = m.scenes && m.scenes.length ? `<div class="written">VISUAL STEP-BY-STEP</div><div class="vz" id="vz${i}"></div><div class="written">WRITTEN STEPS</div>` : '';
  return `<article class="method"><h3>${title}${badge}</h3>${player}<ol>${(m.steps || []).map(s => '<li>' + esc(s) + '</li>').join('')}</ol></article>`;
}

function show(d) {
  last = d;
  if (d.unsupported) {
    $('error').hidden = false;
    $('error').textContent = 'Not supported yet. ' + (d.closestTopic ? 'This looks like: ' + d.closestTopic + '. ' : '') + d.reason + ' ' + (d.missing || '') + ' See "Question types" at the bottom of the page for what is supported.';
    $('result').hidden = true;
    return;
  }
  $('error').hidden = true;
  $('result').hidden = false;
  $('answer').textContent = d.finalAnswer;
  $('kind').textContent = 'Question type: ' + d.questionType + (d.topic ? ' · Topic: ' + d.topic.subtopic : '') + ' · read by ' + d.parser;
  $('parsed').textContent = JSON.stringify(d.parsed, null, 2);
  $('visual').innerHTML = visual(d.visualization);
  $('explanation').innerHTML =
    '<div class="lang"><b>ENGLISH</b><ol>' + d.explanation.en.map(x => '<li>' + esc(x) + '</li>').join('') + '</ol></div>'
    + '<div class="lang"><b>தமிழ்</b><ol>' + d.explanation.ta.map(x => '<li>' + esc(x) + '</li>').join('') + '</ol></div>';
  $('methods').innerHTML = d.methods.map(methodCard).join('');
  if (window.FormulaUI) FormulaUI.render(d.formulas);
  d.methods.forEach((m, i) => { if (m.scenes && m.scenes.length && window.Visual) Visual.mount(document.getElementById('vz' + i), m.scenes); });
}

$('solve').onclick = async () => {
  const question = $('question').value.trim();
  if (!question) { $('error').hidden = false; $('error').textContent = 'Paste a question first.'; return; }
  $('solve').disabled = true;
  $('solve').textContent = 'Solving…';
  $('error').hidden = true;
  try {
    const r = await fetch('/api/solve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question, useDemo: $('demo').checked }) });
    const d = await r.json();
    if (!r.ok) throw Error(d.error || 'Could not solve');
    show(d);
  } catch (e) {
    $('error').hidden = false;
    $('error').textContent = e.message;
    $('result').hidden = true;
  } finally {
    $('solve').disabled = false;
    $('solve').textContent = 'Solve question';
  }
};

$('example').onclick = () => { $('question').value = examples[ex++ % examples.length]; };

$('copy').onclick = async () => {
  if (!last) return;
  const t = `Question: ${last.question}\nAnswer: ${last.finalAnswer}\n\n`
    + last.methods.map(m => m.name + '\n' + (m.steps || [m.reason]).join('\n')).join('\n\n');
  try {
    await navigator.clipboard.writeText(t);
    $('copy').textContent = 'Copied!';
    setTimeout(() => { $('copy').textContent = 'Copy solution'; }, 1300);
  } catch {
    $('copy').textContent = 'Copy unavailable';
  }
};

async function loadTopics() {
  const box = $('typesbody');
  if (!box) return;
  try {
    const d = await (await fetch('/api/topics')).json();
    const mark = { supported: '✓', partial: '◐', planned: '✗' };
    box.innerHTML = '<p class="muted tiny">✓ supported · ◐ partly (see note) · ✗ not yet. Click <b>Try</b> to put an example in the question box.</p>'
      + d.topics.map((t, i) => `<div class="trow"><span class="tmark ${t.status}">${mark[t.status] || ''}</span><div class="tname"><b>${esc(t.name)}</b>${t.note ? `<div class="muted tiny">${esc(t.note)}</div>` : ''}</div>${t.example ? `<button type="button" data-ex="${i}">Try</button>` : ''}</div>`).join('');
    box.querySelectorAll('[data-ex]').forEach(b => {
      b.onclick = () => { $('question').value = d.topics[+b.dataset.ex].example; window.scrollTo({ top: 0, behavior: 'smooth' }); $('question').focus(); };
    });
  } catch { box.textContent = 'Could not load the list.'; }
}

health();
loadTopics();
