/*
 * Reusable step-by-step visual player.
 *   Visual.mount(element, scenes)
 * scenes = [{ title, blocks: [...] }]  (block kinds are documented in src/scenes.js)
 * Works for every question type and every method: the server builds the scenes,
 * this file only draws them.
 */
(function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function block(b) {
    switch (b.k) {
      case 'big':
        return `<p class="vz-big">${esc(b.t)}</p>`;
      case 'cap':
        return `<p class="vz-cap">${esc(b.t)}</p>`;
      case 'chips':
        return '<div class="vz-chips">' + b.items.map(i => `<span class="vz-chip${i.hl ? ' hl' : ''}">${esc(i.t)}</span>`).join('') + '</div>';
      case 'row': {
        const h = b.h ? `height:${b.h}px;` : '';
        let html = '<div class="vz-row">' + b.cells.map(c => `<div class="vz-seg ${esc(c.c || 'N')}" style="flex:${Number(c.f) || 1};${h}">${esc(c.t)}</div>`).join('') + '</div>';
        if (b.cells.some(c => c.tick !== undefined && c.tick !== '')) {
          html += '<div class="vz-row vz-ticks">' + b.cells.map(c => `<div style="flex:${Number(c.f) || 1}">${esc(c.tick === undefined ? '' : c.tick)}</div>`).join('') + '</div>';
        }
        return html;
      }
      case 'bars':
        return '<div class="vz-bars">' + b.items.map(i => `<div class="vz-bar ${esc(i.c || 'N')}" style="width:${Math.max(6, Math.min(100, Number(i.pct) || 0))}%">${esc(i.t)}</div>`).join('') + '</div>';
      case 'eq':
        return '<div class="vz-eqs">' + b.lines.map(l => `<div class="vz-eq${l.b ? ' b' : ''}">${l.n !== undefined ? `<b>${esc(l.n)}</b>` : ''}<span>${esc(l.t)}</span></div>`).join('') + '</div>';
      default:
        return '';
    }
  }

  function mount(el, scenes) {
    if (!el || !Array.isArray(scenes) || !scenes.length) return;
    let step = 0;
    el.innerHTML = '<div class="vz-nav"></div><div class="vz-stage"></div><div class="vz-btns"><button type="button" class="vz-back">Back</button><button type="button" class="vz-next">Next step</button></div>';
    const nav = el.querySelector('.vz-nav'), stage = el.querySelector('.vz-stage');
    const back = el.querySelector('.vz-back'), next = el.querySelector('.vz-next');

    function render() {
      nav.innerHTML = '';
      scenes.forEach((s, i) => {
        const d = document.createElement('div');
        d.className = 'vz-dot' + (i === step ? ' on' : i < step ? ' done' : '');
        d.textContent = i + 1;
        d.title = s.title || '';
        d.onclick = () => { step = i; render(); };
        nav.appendChild(d);
      });
      const t = document.createElement('span');
      t.className = 'vz-title';
      t.textContent = scenes[step].title || '';
      nav.appendChild(t);
      stage.innerHTML = scenes[step].blocks.map(block).join('');
      next.textContent = step === scenes.length - 1 ? 'Start over' : 'Next step';
      back.disabled = step === 0;
    }
    next.onclick = () => { step = (step + 1) % scenes.length; render(); };
    back.onclick = () => { if (step > 0) { step--; render(); } };
    render();
  }

  window.Visual = { mount };
})();
