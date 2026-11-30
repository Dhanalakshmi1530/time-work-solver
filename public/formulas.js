/*
 * Formula box (shown with every solution) + Formula library (add / edit / delete your own).
 *   FormulaUI.render(formulasFromSolveResponse)
 */
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = u => (/^https?:\/\//i.test(u || '') ? u : '');
  const STATUS = {
    ok: ['good', '✓ matches main answer'],
    mismatch: ['warn', '⚠ differs from main answer'],
    skipped: ['muted', 'Not applicable here'],
    error: ['warn', 'Could not calculate'],
    info: ['muted', 'Note']
  };

  let meta = { types: {}, vars: {} };
  let saved = [];

  function sourceHtml(src) {
    if (!src) return '';
    const url = safeUrl(src.url);
    const label = 'Video' + (src.time ? ' @ ' + esc(src.time) : '');
    return url ? `<span class="fsrc">Source: <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a></span>` : (src.time ? `<span class="fsrc">Source time: ${esc(src.time)}</span>` : '');
  }

  function builtinCard(f) {
    return `<div class="fcard"><b>${esc(f.title)}</b><code>${esc(f.formula)}</code><div class="muted tiny">${esc(f.when)}</div>${f.worked ? `<div class="worked">With your numbers: ${esc(f.worked)}</div>` : ''}</div>`;
  }

  function customCard(f) {
    const st = STATUS[f.status] || STATUS.info;
    const badge = f.expr ? `<span class="badge ${st[0]}">${esc(st[1])}</span>` : '';
    return `<div class="fcard mine"><b>${esc(f.title)}</b> ${badge}<code>${esc(f.formula)}</code>`
      + (f.when ? `<div class="muted tiny">${esc(f.when)}</div>` : '')
      + (f.calc ? `<div class="worked">${esc(f.calc)}</div>` : '')
      + (f.message ? `<div class="muted tiny">${esc(f.message)}</div>` : '')
      + (f.example ? `<div class="muted tiny">Example: ${esc(f.example)}</div>` : '')
      + sourceHtml(f.source) + '</div>';
  }

  function render(f) {
    const el = $('formulas');
    if (!el) return;
    if (!f) { el.innerHTML = ''; return; }
    let html = '<div class="written">FORMULAS FOR THIS TYPE</div>' + (f.builtin || []).map(builtinCard).join('');
    html += '<div class="written">YOUR FORMULAS & SHORTCUTS</div>';
    html += (f.custom && f.custom.length)
      ? f.custom.map(customCard).join('')
      : '<p class="muted tiny">None of your saved formulas apply to this question type yet. Add some in the Formula library below.</p>';
    el.innerHTML = html;
  }

  /* ---------- library ---------- */
  async function load() {
    try {
      const d = await (await fetch('/api/formulas')).json();
      meta = { types: d.types || {}, vars: d.vars || {} };
      saved = d.formulas || [];
    } catch { saved = []; }
    draw();
  }

  function typeName(t) { return t === '*' ? 'Any type' : (meta.types[t] || t); }

  function draw() {
    const body = $('libbody');
    if (!body) return;
    const typeBoxes = ['*', ...Object.keys(meta.types)].map(t => `<label class="chk"><input type="checkbox" name="ftype" value="${esc(t)}"> ${esc(typeName(t))}</label>`).join('');
    const varsHelp = Object.keys(meta.vars).map(t => `<div><b>${esc(typeName(t))}:</b> ${esc(meta.vars[t])}</div>`).join('');
    body.innerHTML = `
      <p class="muted tiny">Save formulas and shortcuts you find useful. Text-only notes are fine. If you also write a calculating expression, the app puts in the numbers from the question, shows the working, and checks it against the main solver (✓ or ⚠).</p>
      <form id="fform">
        <input type="hidden" id="f_id">
        <label>Title <input id="f_title" maxlength="100" placeholder="Two-worker shortcut"></label>
        <div class="fl">Applies to <div class="chks">${typeBoxes}</div></div>
        <label>Formula (as you would write it) <input id="f_formula" maxlength="300" placeholder="Time together = (a × b) ÷ (a + b)"></label>
        <label>Calculating expression (optional) <input id="f_expr" maxlength="300" placeholder="(a*b)/(a+b)"></label>
        <label>Only when (optional condition) <input id="f_cond" maxlength="300" placeholder="n == 2"></label>
        <label>When does it work? <input id="f_when" maxlength="400" placeholder="Exactly two workers working together"></label>
        <label>Example <input id="f_example" maxlength="400" placeholder="A = 12, B = 15 → (12×15)/(12+15) = 6 2/3"></label>
        <label>Video link (optional) <input id="f_url" maxlength="300" placeholder="https://www.youtube.com/watch?v=…"></label>
        <label>Timestamp (optional) <input id="f_time" maxlength="20" placeholder="12:35"></label>
        <label class="chk"><input type="checkbox" id="f_cmp" checked> Compare with the main solver's answer</label>
        <div class="actions"><button type="submit" class="primary">Save formula</button><button type="button" id="f_clear">Clear</button></div>
        <div id="f_err" class="error" hidden></div>
      </form>
      <details class="vars"><summary>Variables you can use in expressions</summary>${varsHelp}<div class="muted tiny">Operators: + − × ÷ ^ ( ), comparisons (== != &lt; &gt; &lt;= &gt;=), && ||. Functions: min, max, abs, sqrt, round, floor, ceil, gcd, lcm.</div></details>
      <h3>Saved formulas (${saved.length})</h3>
      ${saved.length ? saved.map(f => `<div class="fcard"><b>${esc(f.title)}</b> <span class="muted tiny">${esc((f.types || []).map(typeName).join(', '))}</span><code>${esc(f.formula || f.expr)}</code>${f.expr && f.formula ? `<div class="muted tiny">Expression: ${esc(f.expr)}${f.condition ? ' · only when ' + esc(f.condition) : ''}</div>` : ''}${sourceHtml(f.source)}<div class="actions"><button type="button" data-edit="${esc(f.id)}">Edit</button><button type="button" data-del="${esc(f.id)}">Delete</button></div></div>`).join('') : '<p class="muted tiny">Nothing saved yet.</p>'}`;

    $('fform').onsubmit = save;
    $('f_clear').onclick = clearForm;
    body.querySelectorAll('[data-edit]').forEach(b => { b.onclick = () => edit(b.dataset.edit); });
    body.querySelectorAll('[data-del]').forEach(b => { b.onclick = () => del(b.dataset.del); });
  }

  function clearForm() {
    $('fform').reset();
    $('f_id').value = '';
    $('f_cmp').checked = true;
    $('f_err').hidden = true;
  }

  function edit(id) {
    const f = saved.find(x => x.id === id);
    if (!f) return;
    $('f_id').value = f.id;
    $('f_title').value = f.title || '';
    $('f_formula').value = f.formula || '';
    $('f_expr').value = f.expr || '';
    $('f_cond').value = f.condition || '';
    $('f_when').value = f.when || '';
    $('f_example').value = f.example || '';
    $('f_url').value = (f.source && f.source.url) || '';
    $('f_time').value = (f.source && f.source.time) || '';
    $('f_cmp').checked = f.compare !== false;
    document.querySelectorAll('input[name="ftype"]').forEach(c => { c.checked = (f.types || []).includes(c.value); });
    $('lib').open = true;
    $('fform').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function save(ev) {
    ev.preventDefault();
    const types = [...document.querySelectorAll('input[name="ftype"]:checked')].map(c => c.value);
    const body = {
      id: $('f_id').value, title: $('f_title').value, types, formula: $('f_formula').value, expr: $('f_expr').value,
      condition: $('f_cond').value, when: $('f_when').value, example: $('f_example').value,
      sourceUrl: $('f_url').value, sourceTime: $('f_time').value, compare: $('f_cmp').checked
    };
    try {
      const r = await fetch('/api/formulas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok) throw Error(d.error || 'Could not save');
      await load();
      clearForm();
    } catch (e) {
      $('f_err').hidden = false;
      $('f_err').textContent = e.message;
    }
  }

  async function del(id) {
    if (!confirm('Delete this formula?')) return;
    await fetch('/api/formulas/' + encodeURIComponent(id), { method: 'DELETE' });
    await load();
  }

  window.FormulaUI = { render };
  load();
})();
