// Search anything: the pill at the top of every page, and Ctrl/⌘ + K. Looks only through what this person may already see.
(function () {
  try { const lk = new URLSearchParams(location.search).get('look') || localStorage.getItem('ruf_look'); if (lk) document.documentElement.setAttribute('data-look', lk); } catch (e) { /* default look */ }
  const A = window.app, esc = A.esc;
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';
  const PAGES = [['Dashboard', '#/dashboard'], ['Projects', '#/projects'], ['Gantt chart', '#/gantt'], ['Calendar', '#/calendar'], ['Team', '#/team']];
  let items = [], sel = 0;
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || '');

  function mount() {
    const main = document.getElementById('main'); if (!main || document.getElementById('gsBar')) return;
    const bar = document.createElement('div'); bar.id = 'gsBar'; bar.className = 'gs-bar';
    bar.innerHTML = '<button type="button" class="gs-pill" onclick="RUFSearch.open()">' + ICON + '<span>Search anything</span><kbd>' + (mac ? '⌘K' : 'Ctrl K') + '</kbd></button>';
    main.insertBefore(bar, main.firstChild);
    const pal = document.createElement('div'); pal.id = 'gsPal'; pal.className = 'gs-pal';
    pal.innerHTML = '<div class="gs-back" onclick="RUFSearch.close()"></div><div class="gs-box" role="dialog" aria-label="Search"><div class="gs-in">' + ICON +
      '<input type="text" id="gsInput" placeholder="Search a client, project, area or person…" autocomplete="off" oninput="RUFSearch.type()"/><span class="gs-esc" onclick="RUFSearch.close()">Esc</span></div><div class="gs-list" id="gsList"></div></div>';
    document.body.appendChild(pal);
  }

  function find(q) {
    q = q.trim().toLowerCase(); const out = [];
    const hit = t => !q || String(t || '').toLowerCase().indexOf(q) >= 0;
    const projects = (A.myProjects ? A.myProjects() : []).slice().sort((a, b) => String(b.lastActivityAt || '').localeCompare(String(a.lastActivityAt || '')));
    projects.filter(p => hit(p.client) || hit((p.products || []).join(' ')) || hit(p.description) || hit(p.address) || hit(p.area))
      .slice(0, q ? 8 : 5).forEach(p => out.push({ group: q ? 'Projects' : 'Recent projects', title: p.client, sub: [(p.products || []).join(' + '), p.description, p.status === 'done' ? 'Completed' : A.STAGE_FULL[p.stage || 0]].filter(Boolean).join(' · '), go: '#/project/' + p.id, ini: A.initials ? A.initials(p.client) : '' }));
    PAGES.filter(x => hit(x[0])).forEach(x => out.push({ group: 'Pages', title: x[0], sub: 'Open page', go: x[1], ini: '→' }));
    if (q && A.canSeeAll && A.canSeeAll()) (A.S.members || []).filter(m => hit(m.name) || hit(m.title)).slice(0, 5)
      .forEach(m => out.push({ group: 'Team', title: m.name, sub: m.title || m.role || '', go: '#/team', ini: A.initials ? A.initials(m.name) : '' }));
    return out;
  }

  function draw() {
    const list = document.getElementById('gsList'); let g = '', h = '';
    items.forEach((it, i) => {
      if (it.group !== g) { g = it.group; h += '<div class="gs-group">' + esc(g) + '</div>'; }
      h += '<div class="gs-row' + (i === sel ? ' on' : '') + '" data-i="' + i + '" onmousemove="RUFSearch.hover(' + i + ')" onclick="RUFSearch.go(' + i + ')"><div class="gs-ini">' + esc(it.ini || '') + '</div><div class="gs-txt"><div class="gs-title">' + esc(it.title || '') + '</div><div class="gs-sub">' + esc(it.sub || '') + '</div></div><div class="gs-enter">↵</div></div>';
    });
    list.innerHTML = h || '<div class="gs-empty">Nothing found. Try a client name or a product.</div>';
    const on = list.querySelector('.gs-row.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
  }

  const api = {
    open() { mount(); document.getElementById('gsPal').classList.add('open'); const i = document.getElementById('gsInput'); i.value = ''; sel = 0; items = find(''); draw(); setTimeout(() => i.focus(), 30); },
    close() { const p = document.getElementById('gsPal'); if (p) p.classList.remove('open'); },
    type() { sel = 0; items = find(document.getElementById('gsInput').value); draw(); },
    hover(i) { if (i !== sel) { const l = document.getElementById('gsList'), a = l.querySelector('.gs-row.on'), b = l.querySelector('.gs-row[data-i="' + i + '"]'); if (a) a.classList.remove('on'); if (b) b.classList.add('on'); sel = i; } },
    go(i) { const it = items[i]; if (!it) return; api.close(); location.hash = it.go; },
    mount,
  };
  window.RUFSearch = api;

  document.addEventListener('keydown', e => {
    const open = (document.getElementById('gsPal') || {}).classList && document.getElementById('gsPal').classList.contains('open');
    if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) { if (!A.S || !A.S.me) return; e.preventDefault(); open ? api.close() : api.open(); return; }
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); api.close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); api.go(sel); }
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
