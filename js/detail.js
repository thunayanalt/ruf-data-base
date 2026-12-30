/* ============================================================
   RUF Workspace — project detail
   ============================================================ */
(() => {
  const A = window.app, S = A.S, esc = A.esc, attr = A.attr, $ = A.$, D = S.detail;
  const go = h => { location.hash = h; };
  const project = () => D.project;
  const TABS = [['files', 'Files'], ['checklist', 'Client checklist'], ['activity', 'Activity'], ['schedule', 'Schedule & Gantt'], ['quote', 'Quotation', true], ['invoice', 'Invoice & payments', true], ['settings', 'Settings', true]];

  // ---------- load + render ----------
  async function openDetail(id, sub, isCurrent) {
    const current = () => !isCurrent || isCurrent();   // false once the user navigated elsewhere while we were loading
    let listed = S.projects.find(x => x.id === id);
    if (!listed) {   // not in the list we loaded — fetch it once (new project, or list loaded before it existed)
      try { const snap = await A.col('projects').doc(id).get(); if (snap.exists) { listed = { id: snap.id, ...snap.data() }; S.projects.unshift(listed); } } catch (e) { A.dlog('detail', 'direct fetch failed ' + (e.code || e.message)); }
    }
    if (D.project && D.project.id === id && listed && listed !== D.project) D.project = listed;   // keep pointing at the live list object
    if (!current()) return;
    if (!D.project || D.project.id !== id) {
      const p = listed;
      if (!p || !A.canEditProject(p) && !A.canSeeAll()) { $('view').innerHTML = '<div class="empty">Project not found or not assigned to you. <span class="link" onclick="location.hash=\'#/projects\'">Back to projects</span></div>'; return; }
      // Cache first (instant on a repeat visit), then the server copy in the background.
      const filesQ = A.col('projects').doc(id).collection('files');
      const actQ = A.col('projects').doc(id).collection('activity').orderBy('at', 'desc').limit(200);
      const rows = s => s.docs.map(d => ({ id: d.id, ...d.data() }));
      const fromCache = async q => { try { const s = await q.get({ source: 'cache' }); return s.empty ? null : s; } catch (e) { return null; } };
      let [fs, as] = await Promise.all([fromCache(filesQ), fromCache(actQ)]);
      const usedCache = !!(fs && as);
      if (!fs || !as) [fs, as] = await Promise.all([fs || filesQ.get(), as || actQ.get()]);
      // keep what we loaded even if the user moved on — the project opens instantly when they come back
      D.project = p; D.folder = null; D.file = null;
      D.files = rows(fs).sort((a, b) => (a.name || '').localeCompare(b.name || '')); D.activity = rows(as);
      if (usedCache) Promise.all([filesQ.get(), actQ.get()]).then(([f2, a2]) => {
        if (!D.project || D.project.id !== id) return;
        const nf = rows(f2).sort((a, b) => (a.name || '').localeCompare(b.name || '')), na = rows(a2);
        if (JSON.stringify(nf) === JSON.stringify(D.files) && JSON.stringify(na) === JSON.stringify(D.activity)) return;
        D.files = nf; D.activity = na;
        if (new RegExp('^#/project/' + id + '(/|$)').test(location.hash)) refresh();
      }).catch(e => A.dlog('detail', 'background refresh failed ' + (e.code || e.message)));
    }
    if (!current()) return;
    if (sub === 'files') { D.folder = null; D.file = null; landOnFile(); }   // the Files tab opens at the top level (or on the file a notification points to)
    D.tab = sub || 'files';
    if ((D.tab === 'quote' || D.tab === 'invoice' || D.tab === 'settings') && !A.canSeeAll()) D.tab = 'files';
    $('view').innerHTML = renderDetail();
    if (D.tab === 'schedule') renderProjectGantt();
    if (D.tab === 'quote') qCalc(); if (D.tab === 'invoice') iCalc();
  }
  function refresh() { $('view').innerHTML = renderDetail(); if (D.tab === 'schedule') renderProjectGantt(); if (D.tab === 'quote') qCalc(); if (D.tab === 'invoice') iCalc(); }

  function renderDetail() {
    const p = project(), done = p.status === 'done', idx = done ? 5 : (p.stage || 0);
    const edit = A.canEditProject(p);
    let actions = '';
    if (edit && !done) {
      if (p.stage < 4) actions += '<button class="btn-primary" onclick="app.V.nextStage()">' + (p.stage === 3 ? 'Mark complete' : 'Move to ' + A.STAGE_FULL[p.stage + 1]) + '</button>';
      actions += '<button class="btn-secondary" onclick="app.V.waitingModal()">' + (p.waiting ? 'Change waiting note' : 'Waiting on client…') + '</button>';
    }
    let html = '<div class="detail-back" onclick="location.hash=\'#/projects\'">&larr; Back to projects</div>' +
      '<div class="detail-header"><div><div class="detail-title">' + esc(p.client) + '</div><div class="detail-sub">' + esc(A.V.productsOf(p)) + (p.description ? ' · ' + esc(p.description) : '') + ' · Assigned to ' + esc(A.V.assignedNames(p)) + '</div>' +
      (p.waiting ? '<div class="project-meta" style="margin-top:6px;"><span class="waiting">' + esc(p.waiting) + '</span>' + (p.waitingSince ? ' · since ' + A.ago(p.waitingSince) : '') + '</div>' : '') + '</div>' +
      '<div><div class="stage-tracker" style="align-items:flex-end;"><div class="stage-current-label">' + (done ? 'Done' : A.STAGE_FULL[p.stage || 0]) + '</div>' + A.stageTrack(idx) + '</div><div class="stage-actions">' + actions + '</div></div></div>';
    html += '<div class="detail-tabs">' + TABS.filter(t => !t[2] || A.canSeeAll()).map(t => '<div class="dtab' + (D.tab === t[0] ? ' active' : '') + '" onclick="location.hash=\'#/project/' + p.id + '/' + t[0] + '\'">' + t[1] + (t[2] ? ' <span class="dtab-lock">Admin</span>' : '') + '</div>').join('') + '</div>';
    html += { files: tabFiles, checklist: tabChecklist, activity: tabActivity, schedule: tabSchedule, quote: tabQuote, invoice: tabInvoice, settings: tabSettings }[D.tab]();
    return html;
  }

  // ---------- stage ----------
  function nextStage() {
    const p = project(); const next = p.stage + 1;
    A.confirmBox(next === 4 ? 'Mark this project complete?' : 'Move to ' + A.STAGE_FULL[next] + '?',
      next === 4 ? 'It will move to Previous projects and stop appearing in weekly checkups.' : 'The stage tracker and Gantt chart will update for everyone.', next === 4 ? 'Mark complete' : 'Move', async () => {
        const patch = { stage: next, waiting: null, waitingSince: null };
        if (next === 4) { patch.status = 'done'; patch.completedAt = A.nowISO(); }
        await A.saveProject(p, patch);
        await A.logActivity(p, next === 4 ? 'Project completed' : 'Moved to ' + A.STAGE_FULL[next], 'stage');
        clientNote(p, next === 4 ? 'Your project is complete — thank you!' : 'Your project moved to ' + A.STAGE_FULL[next], 'stage');
        await A.notify((p.assigned || []).filter(e => e !== S.me.email), p.client + ' moved to ' + A.STAGE_FULL[next], p.id, 'stage');
        await syncPortal(p); refresh(); A.toast('Updated');
      });
  }
  function waitingModal() {
    const p = project();
    A.openModal('<div class="drawer-head"><div class="member-name">Waiting on client</div></div><div class="drawer-body">' +
      '<div class="fld"><label>What are we waiting for?</label><input type="text" id="wNote" value="' + attr(p.waiting || '') + '" placeholder="e.g. Approval of elevation 3, checklist sections 8–10"/></div>' +
      '<div class="fld-hint">This shows on the dashboard and in the daily update until you clear it.</div></div>' +
      '<div class="drawer-foot">' + (p.waiting ? '<button class="btn-secondary" onclick="app.V.setWaiting(\'\')">Clear</button>' : '') + '<button class="btn-secondary" onclick="app.closeModal()">Cancel</button><button class="btn-primary" onclick="app.V.setWaiting(document.getElementById(\'wNote\').value)">Save</button></div>');
    setTimeout(() => { const el = $('wNote'); if (el) el.focus(); }, 100);
  }
  async function setWaiting(note) {
    const p = project(); note = (note || '').trim();
    A.closeModal();
    await A.saveProject(p, { waiting: note || null, waitingSince: note ? (p.waiting ? p.waitingSince : A.nowISO()) : null });
    await A.logActivity(p, note ? 'Waiting on client: ' + note : 'No longer waiting on client', 'waiting');
    refresh();
  }

  // ============================================================
  //  FILES
  // ============================================================
  // ---- comments: stored on the file document (comments[], lastCommentAt/By, seen{memberKey: iso}) ----
  const seenKey = email => String(email || '').toLowerCase().replace(/[^a-z0-9]/g, '_');
  const commentsOf = x => Array.isArray(x.comments) ? x.comments : [];
  const hasUnread = x => !!(x.lastCommentAt && x.lastCommentBy !== S.me.email && (!(x.seen && x.seen[seenKey(S.me.email)]) || x.seen[seenKey(S.me.email)] < x.lastCommentAt));
  const COMMENT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-8 8H8l-5 3 1.5-4.5A8 8 0 1 1 21 12z"/></svg>';
  function commentBadge(x) {
    const n = commentsOf(x).filter(c => !c.sys).length; if (!n) return '';
    const unread = hasUnread(x);
    return '<span class="fc-badge' + (unread ? ' new' : '') + '" title="' + n + (n === 1 ? ' comment' : ' comments') + (unread ? ' · new' : '') + '">' + COMMENT_ICON + n + '</span>';
  }

  // ---- folder tree: a folder may have a parentId; files live in the deepest folder ----
  const foldersOf = p => p.folders || [];
  const folderById = (p, id) => foldersOf(p).find(f => f.id === id);
  const childrenOf = (p, pid) => foldersOf(p).filter(f => (f.parentId || null) === (pid || null));
  function folderPath(p, fid) {            // [root, …, folder] — guards against loops in bad data
    const out = []; const seen = new Set(); let f = folderById(p, fid);
    while (f && !seen.has(f.id)) { seen.add(f.id); out.unshift(f); f = f.parentId ? folderById(p, f.parentId) : null; }
    return out;
  }
  const rootOf = (p, fid) => { const path = folderPath(p, fid); return path.length ? path[0].id : fid; };
  const inElev = x => rootOf(project(), x.folderId) === '2d';        // anything under "2D Sketches & Elevations" is a drawing for the client to approve
  function subtree(p, fid) {               // ids of the folder and every folder under it
    const ids = [fid]; const seen = new Set([fid]);
    for (let i = 0; i < ids.length; i++) childrenOf(p, ids[i]).forEach(c => { if (!seen.has(c.id)) { seen.add(c.id); ids.push(c.id); } });
    return ids;
  }
  const filesDeep = (p, fid) => { const ids = new Set(subtree(p, fid)); return D.files.filter(x => ids.has(x.folderId)); };
  const pathLabel = (p, fid) => folderPath(p, fid).map(f => f.name).join(' / ');
  const FOLDER_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>';
  function folderCard(p, f, sub) {
    const files = filesDeep(p, f.id), kids = childrenOf(p, f.id).length;
    const waiting = files.filter(x => x.shared && x.status === 'awaiting').length, need = files.filter(canApprove).length;
    const unread = files.filter(hasUnread).length;
    return '<div class="folder-card' + (sub ? ' sub' : '') + '" onclick="app.V.openFolder(\'' + f.id + '\')"><div class="folder-icon">' + FOLDER_ICON + '</div>' +
      '<div class="folder-name">' + esc(f.name) + '</div><div class="folder-count">' + files.length + (files.length === 1 ? ' file' : ' files') + (kids ? ' · ' + kids + (kids === 1 ? ' folder' : ' folders') : '') + (need ? ' · <span class="fc-new">' + need + (need === 1 ? ' needs' : ' need') + ' your approval</span>' : '') + (waiting ? ' · ' + waiting + ' with client' : '') + (unread ? ' · <span class="fc-new">' + unread + (unread === 1 ? ' new comment' : ' new comments') + '</span>' : '') + '</div></div>';
  }
  function newFolderForm(parentId) {        // "+ New folder" card that turns into a name box
    const sub = !!parentId, quick = sub ? ['Bedroom', 'Kitchen', 'Living room', 'Revisions'] : ['Site photos', 'Material samples', 'Client documents', 'Installation photos'];
    const pid = parentId ? "'" + parentId + "'" : '';
    return '<div class="folder-card add-folder' + (sub ? ' sub' : '') + '" id="addFolderCard" onclick="app.V.startNewFolder()"><div class="add-folder-plus">+</div><div class="folder-name" style="color:var(--muted);">' + (sub ? 'New subfolder' : 'New folder') + '</div><div class="folder-count">e.g. ' + quick.slice(0, 2).join(', ') + '</div></div>' +
      '<div class="folder-card new-folder-form' + (sub ? ' sub' : '') + ' hidden" id="newFolderForm"><div class="folder-name" style="margin-bottom:10px;">' + (sub ? 'Name the subfolder' : 'Name the folder') + '</div><input type="text" id="newFolderName" placeholder="e.g. ' + quick[0] + '" onkeydown="if(event.key===\'Enter\'){app.V.createFolder(' + pid + ');} if(event.key===\'Escape\'){app.V.cancelNewFolder();}"/>' +
      '<div class="quick-row" style="margin-top:8px;">' + quick.map(n => '<span class="quick" onclick="document.getElementById(\'newFolderName\').value=\'' + n + '\'; app.V.createFolder(' + pid + ')">' + n + '</span>').join('') + '</div>' +
      '<div class="nf-actions"><button class="btn-secondary" onclick="app.V.cancelNewFolder()">Cancel</button><button class="btn-primary" onclick="app.V.createFolder(' + pid + ')">Create</button></div></div>';
  }

  function tabFiles() {
    const p = project(), edit = A.canEditProject(p);
    // the folder grid stays in the page behind the file viewer, so going back is instant (nothing reloads)
    if (D.file) return '<div id="folderStage" class="hidden">' + (D.folder ? folderView(D.folder, edit) : rootView(p, edit)) + '</div><div id="fileStage">' + fileView(D.file, edit) + '</div>';
    if (D.folder) return folderView(D.folder, edit);
    return rootView(p, edit);
  }
  function rootView(p, edit) {
    const folders = childrenOf(p, null);
    let html = '<div class="folder-list">' + folders.map(f => folderCard(p, f, false)).join('');
    if (edit) html += newFolderForm(null);
    html += '</div>';
    if (!folders.length) html += '<div class="empty" style="margin-top:14px;">No folders yet.</div>';
    return html;
  }
  function folderView(fid, edit) {
    const p = project(), f = folderById(p, fid); if (!f) { D.folder = null; return tabFiles(); }
    const files = D.files.filter(x => x.folderId === fid), kids = childrenOf(p, fid), path = folderPath(p, fid);
    const crumbs = '<span class="crumb" onclick="app.V.closeFolder()">&larr; Files</span>' + path.slice(0, -1).map(a => '<span class="crumb-sep">›</span><span class="crumb" onclick="app.V.openFolder(\'' + a.id + '\')">' + esc(a.name) + '</span>').join('');
    let html = '<div class="detail-back crumbs">' + crumbs + '</div>' +
      '<div class="folder-head"><div class="folder-title">' + esc(f.name) + ' <span class="small">' + files.length + (files.length === 1 ? ' file' : ' files') + (kids.length ? ' · ' + kids.length + (kids.length === 1 ? ' folder' : ' folders') : '') + '</span></div>' +
      (edit ? '<div style="display:flex;gap:8px;flex-wrap:wrap;"><input type="file" id="fileInput" multiple class="hidden" onchange="app.V.uploadFiles(this.files)"/><button class="upload-btn" onclick="document.getElementById(\'fileInput\').click()">+ Upload</button>' +
        (A.canSeeAll() && !['2d', '3d', 'plan'].includes(fid) ? '<button class="btn-secondary" onclick="app.V.deleteFolder(\'' + fid + '\')">Delete folder</button>' : '') + '</div>' : '') + '</div>' +
      '<div class="progress hidden" id="upProgress"><div></div></div><div class="small hidden" id="upStatus" style="margin-top:6px;"></div>';
    // subfolders first
    if (kids.length || edit) html += '<div class="folder-list subs">' + kids.map(k => folderCard(p, k, true)).join('') + (edit ? newFolderForm(fid) : '') + '</div>';
    if (!files.length) html += '<div class="folder-empty" style="margin-top:14px;">No files ' + (kids.length ? 'in this folder itself' : 'yet') + '.' + (edit ? ' Upload the first one.' : '') + '</div>';
    else html += '<div class="file-grid" style="margin-top:14px;">' + files.map(x => {
      const img = isImage(x), vid = isVideo(x);
      const chip = chipOf(x);
      return '<div class="file-card clickable" onclick="app.V.openFile(\'' + x.id + '\')"><div class="file-thumb' + (chip && chip[0] === 'need' ? ' wait' : '') + (vid ? ' video' : '') + '">' + (img ? '<img src="' + attr(x.thumbUrl || x.url) + '" alt="" loading="lazy" decoding="async" data-file="' + x.id + '"/>' : (vid ? PLAY_ICON : DOC_ICON)) + commentBadge(x) + '</div>' +
        ((title(x) || chip) ? '<div class="file-name">' + (title(x) ? '<span class="fname">' + esc(title(x)) + '</span>' : '') +
        (chip ? '<div class="fc-chips"><span class="fc-chip ' + chip[0] + '">' + chip[1] + '</span></div>' : '') + '</div>' : '') + '</div>';
    }).join('') + '</div>';
    if (edit) setTimeout(() => backfillThumbs(files), 400);   // older pictures get a small thumbnail made in the background
    return html;
  }
  const isImage = x => /\.(png|jpe?g|gif|webp)$/i.test(x.name || '');
  const isVideo = x => /\.(mp4|m4v|mov|webm)$/i.test(x.name || '');
  const PLAY_ICON = '<svg class="play-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>';
  const fmtSize = n => !n ? '' : n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
  // ---- thumbnails: a small JPEG next to each picture so folders open instantly (full-size phone photos take seconds to decode) ----
  const THUMB_PX = 560, CACHE_LONG = 'public, max-age=31536000, immutable';   // storage paths are unique (timestamp prefix), so caching forever is safe
  async function makeThumb(blob) {
    const src = URL.createObjectURL(blob);
    try {
      const im = new Image(); im.src = src; await (im.decode ? im.decode() : new Promise((ok, no) => { im.onload = ok; im.onerror = no; }));
      const w = im.naturalWidth, h = im.naturalHeight; if (!w || !h) throw new Error('no size');
      const k = Math.min(1, THUMB_PX / Math.max(w, h));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      const out = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.82)); if (!out) throw new Error('toBlob failed');
      return { blob: out, w, h };
    } finally { URL.revokeObjectURL(src); }
  }
  async function uploadThumb(path, blob) {
    const ref = A.storage().ref(path + '.thumb.jpg'); const task = ref.put(blob, { contentType: 'image/jpeg', cacheControl: CACHE_LONG });
    await new Promise((res, rej) => task.on('state_changed', () => { }, rej, res));
    return task.snapshot.ref.getDownloadURL();
  }
  const thumbTried = new Set(); let thumbBusy = false;
  async function backfillThumbs(files) {
    if (thumbBusy) return; const p = project(); if (!p) return;
    const todo = files.filter(x => isImage(x) && !x.thumbUrl && x.url && !thumbTried.has(x.id));
    if (!todo.length) return; thumbBusy = true;
    try {
      for (const x of todo) {
        thumbTried.add(x.id);
        if (!D.project || D.project.id !== p.id) break;
        try {
          const r = await fetch(x.url); if (!r.ok) throw new Error('HTTP ' + r.status);
          const t = await makeThumb(await r.blob());
          const thumbUrl = await uploadThumb(x.path, t.blob);
          x.thumbUrl = thumbUrl; x.w = t.w; x.h = t.h;
          A.bg(A.col('projects').doc(p.id).collection('files').doc(x.id).update({ thumbUrl, w: t.w, h: t.h }), 'thumbnail');
          A.storage().ref(x.path).updateMetadata && A.storage().ref(x.path).updateMetadata({ cacheControl: CACHE_LONG }).catch(() => { });
          const el = document.querySelector('img[data-file="' + x.id + '"]'); if (el && el.src !== thumbUrl) { el.src = thumbUrl; }
        } catch (e) { A.dlog('thumb', 'skipped ' + x.name + ': ' + (e.message || e)); }
      }
    } finally { thumbBusy = false; }
  }
  // the viewer shows the small thumbnail at once, then swaps in the full-size picture when it has loaded
  function fvUpgrade(el) {
    const full = el.dataset.full; if (!full || el.dataset.done) return; el.dataset.done = '1';
    const im = new Image(); im.onload = () => { el.src = full; }; im.src = full;
  }
  // ---- download: fetch the bytes and save under the original name (falls back to opening the file if the browser refuses) ----
  async function downloadFile(id) {
    const x = D.files.find(f => f.id === id); if (!x) return;
    const btn = document.getElementById('dlBtn'); if (btn) { btn.disabled = true; btn.textContent = 'Preparing…'; }
    try {
      const r = await fetch(x.url); if (!r.ok) throw new Error('HTTP ' + r.status);
      const b = await r.blob(); const u = URL.createObjectURL(b);
      const a = document.createElement('a'); a.href = u; a.download = x.name || 'file'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 60000);
    } catch (e) { A.dlog('download', 'fetch failed, opening instead: ' + (e.message || e)); window.open(x.url, '_blank', 'noopener'); }
    finally { if (btn) { btn.disabled = false; btn.innerHTML = DL_ICON + 'Download'; } }
  }
  const DL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><path d="M7 11l5 5 5-5"/><path d="M4 20h16"/></svg>';
  // the browser could not decode the video (usually an iPhone HEVC .mov on a PC without the codec) — fall back to opening the file
  function videoFailed(el) {
    const wrap = el.closest('.fv-video-wrap'); if (!wrap) return;
    el.classList.add('hidden'); const fb = wrap.querySelector('.fv-video-fallback'); if (fb) fb.classList.remove('hidden');
    A.dlog('video', 'cannot play ' + (el.currentSrc || el.src || '').split('?')[0].split('/').pop() + ' · code ' + (el.error && el.error.code));
  }


  // ---- titles: only what the team typed — the saved file name and its format are never shown ----
  const title = x => (x && x.title) || '';
  const kindOf = x => rootOf(project(), x.folderId) === '2d' ? 'drawing' : isVideo(x) ? 'video' : isImage(x) ? 'picture' : 'file';
  const nm = x => title(x) || ('a ' + kindOf(x));          // for sentences: "Fahad approved a picture"
  const cap1 = t => t.charAt(0).toUpperCase() + t.slice(1);
  const DOC_ICON = '<svg class="doc-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>';
  function renameModal(id) {
    const x = D.files.find(f => f.id === id); if (!x) return;
    A.openModal('<div class="drawer-head"><div class="member-name">Title</div></div><div class="drawer-body"><div class="fld"><label>Title</label><input type="text" id="rnTitle" maxlength="60" value="' + attr(title(x)) + '" onkeydown="if(event.key===\'Enter\'){app.V.renameFile(\'' + id + '\');}"/></div><div class="fld-hint">Optional. Keep it short — the client sees it too. Leave it empty for no title.</div></div>' +
      '<div class="drawer-foot"><button class="btn-secondary" onclick="app.closeModal()">Cancel</button><button class="btn-primary" onclick="app.V.renameFile(\'' + id + '\')">Save</button></div>');
    setTimeout(() => { const el = $('rnTitle'); if (el) { el.focus(); el.select(); } }, 80);
  }
  function renameFile(id) {
    const x = D.files.find(f => f.id === id), p = project(), t = ($('rnTitle').value || '').trim().slice(0, 60); if (!x) return;
    x.title = t; A.closeModal(); refresh();
    A.bg(fileRef(p, id).update({ title: t }), 'title'); if (x.shared) syncPortal(p);
  }

  // ---- team approval before a file goes to the client: ask someone above you → they approve → you publish ----
  const RANK = { worker: 1, manager: 2, admin: 3 };
  const rankOf = email => { const m = S.members.find(z => z.email === email); return m ? (RANK[m.role] || 1) : 1; };
  const myRank = () => RANK[S.me.role] || 1;
  const fileRef = (p, id) => A.col('projects').doc(p.id).collection('files').doc(id);
  const canApprove = x => !!(x.review && x.review.state === 'pending' && x.review.askedBy !== S.me.email && myRank() > rankOf(x.review.askedBy));
  function approversFor(p) {               // the nearest level above me: my managers on this project, else any manager, else the owner
    const act = S.members.filter(m => m.active !== false && m.email !== S.me.email);
    if (myRank() < 2) { const mg = act.filter(m => m.role === 'manager'), on = mg.filter(m => (p.assigned || []).includes(m.email)); if (on.length) return on; if (mg.length) return mg; }
    return myRank() < 3 ? act.filter(m => m.role === 'admin') : [];
  }
  const names = emails => (emails || []).map(e => A.firstName(e)).join(' or ');
  function sysNote(x, text) {               // approvals appear in the same thread as the comments
    const c = { id: 'c' + A.uid(), by: S.me.email, at: A.nowISO(), text, sys: true };
    x.comments = commentsOf(x).concat([c]);
    return firebase.firestore.FieldValue.arrayUnion(c);
  }
  function setReview(x, p, review, note, what) {
    x.review = review; const add = sysNote(x, note); refresh();
    A.bg(fileRef(p, x.id).update({ review, comments: add }), what);
  }
  function askApproval(id) {
    const x = D.files.find(f => f.id === id), p = project(); if (!x) return;
    const to = approversFor(p).map(m => m.email);
    if (!to.length) { A.toast('Nobody above you to ask — you can publish it yourself'); return; }
    setReview(x, p, { state: 'pending', askedBy: S.me.email, askedAt: A.nowISO(), to }, 'Asked ' + names(to) + ' to approve', 'approval request');
    A.notify(to, A.firstName(S.me.email) + ' asks you to approve ' + nm(x) + ' — ' + p.client, p.id, 'approval-ask', { fileId: x.id, fileTitle: nm(x), askedBy: S.me.email });
    A.toast('Sent to ' + names(to));
  }
  function cancelAsk(id) {
    const x = D.files.find(f => f.id === id), p = project(); if (!x || !x.review) return;
    setReview(x, p, null, 'Cancelled the approval request', 'approval request');
  }
  function clearMyAsks(fileId) {            // the request is handled — take it off my notifications
    S.notifs.filter(n => n.fileId === fileId && n.type === 'approval-ask' && !n.read).forEach(n => { n.read = true; A.bg(A.col('notifications').doc(n.id).update({ read: true }), 'notification'); });
    A.updateBadge();
  }
  function approveFile(id) {
    const x = D.files.find(f => f.id === id), p = project(); if (!x || !canApprove(x)) return;
    const r = x.review;
    setReview(x, p, Object.assign({}, r, { state: 'approved', by: S.me.email, at: A.nowISO(), note: '' }), 'Approved', 'approval');
    A.notify([r.askedBy], A.firstName(S.me.email) + ' approved ' + nm(x) + ' — you can publish it to the client', p.id, 'approval-done', { fileId: x.id });
    clearMyAsks(id); A.toast('Approved — ' + A.firstName(r.askedBy) + ' has been told');
  }
  function changesModal(id) {
    const x = D.files.find(f => f.id === id); if (!x || !canApprove(x)) return;
    A.openModal('<div class="drawer-head"><div class="member-name">Ask for changes</div></div><div class="drawer-body"><div class="fld"><label>What should change?</label><textarea id="rvNote" rows="3" placeholder="e.g. Make the wood tone darker"></textarea></div></div>' +
      '<div class="drawer-foot"><button class="btn-secondary" onclick="app.closeModal()">Cancel</button><button class="btn-primary" onclick="app.V.askChanges(\'' + id + '\')">Send</button></div>');
    setTimeout(() => { const el = $('rvNote'); if (el) el.focus(); }, 80);
  }
  function askChanges(id) {
    const x = D.files.find(f => f.id === id), p = project(); if (!x || !canApprove(x)) return;
    const note = ($('rvNote').value || '').trim().slice(0, 500), r = x.review; A.closeModal();
    setReview(x, p, Object.assign({}, r, { state: 'changes', by: S.me.email, at: A.nowISO(), note }), 'Asked for changes' + (note ? ': ' + note : ''), 'approval');
    A.notify([r.askedBy], A.firstName(S.me.email) + ' asked for changes on ' + nm(x) + (note ? ': ' + note : ''), p.id, 'approval-done', { fileId: x.id });
    clearMyAsks(id);
  }
  // one chip per file: where it stands right now
  function chipOf(x) {
    if (x.shared) return x.status === 'approved' ? ['approved', 'Client approved'] : x.status === 'declined' ? ['declined', 'Client asked for changes'] : ['pub', 'With client'];
    const r = x.review; if (!r) return null;
    if (r.state === 'pending') return canApprove(x) ? ['need', 'Needs your approval'] : ['awaiting', 'Waiting for approval'];
    if (r.state === 'approved') return ['approved', 'Approved · ready to send'];
    if (r.state === 'changes') return ['declined', 'Changes asked'];
    return null;
  }
  function statusBlock(x, edit, isElev, st) {
    const r = x.review, id = "'" + x.id + "'"; let line, btns = '';
    const pub = cls => '<button class="' + cls + '" onclick="app.V.publishFile(' + id + ', true)">Publish to client</button>';
    if (x.shared) {
      line = '<b>Published</b> — the client can see it.' + (st ? '<br><span class="small">' + st + '</span>' : '');
      if (edit) btns = '<button class="btn-secondary" onclick="app.V.publishFile(' + id + ', false)">Unpublish</button>';
    } else if (r && r.state === 'pending') {
      const mine = canApprove(x);
      line = mine ? '<b>' + esc(A.firstName(r.askedBy)) + ' asks for your approval</b>' : '<b>Waiting for approval</b> — ' + esc(names(r.to)) + ' · ' + A.ago(r.askedAt);
      if (mine) btns = '<button class="btn-primary" onclick="app.V.approveFile(' + id + ')">Approve</button><button class="btn-secondary" onclick="app.V.changesModal(' + id + ')">Ask for changes</button>';
      else if (edit) btns = (r.askedBy === S.me.email ? '<button class="btn-secondary" onclick="app.V.cancelAsk(' + id + ')">Cancel request</button>' : '') + pub('btn-secondary');
    } else if (r && r.state === 'approved') {
      line = '<b>Approved by ' + esc(A.firstName(r.by)) + '</b> · ' + A.ago(r.at) + ' — ready for the client.';
      if (edit) btns = pub('btn-primary');
    } else if (r && r.state === 'changes') {
      line = '<b>' + esc(A.firstName(r.by)) + ' asked for changes</b>' + (r.note ? ' — ' + esc(r.note) : '');
      if (edit) btns = '<button class="btn-primary" onclick="app.V.askApproval(' + id + ')">Ask again</button>' + pub('btn-secondary');
    } else {
      line = '<b>Not published</b> — only the team sees it.' + (st ? '<br><span class="small">' + st + '</span>' : '');
      const canAsk = edit && approversFor(project()).length > 0;
      if (edit) btns = canAsk ? '<button class="btn-primary" onclick="app.V.askApproval(' + id + ')">Ask for approval</button>' + pub('btn-secondary') : pub('btn-primary');
    }
    if (edit && isElev && A.canSeeAll()) btns += '<button class="mini' + (x.status === 'approved' ? ' on' : '') + '" onclick="app.V.setFileStatus(' + id + ',\'approved\')" title="Use when the client approved outside the portal">Client approved</button>';
    const tone = x.shared ? ' on' : r && r.state === 'pending' && canApprove(x) ? ' need' : r && r.state === 'approved' ? ' ok' : '';
    return '<div class="fv-pub' + tone + '"><div class="fv-pub-text">' + line + '</div>' + (btns ? '<div class="fv-pub-actions">' + btns + '</div>' : '') + '</div>';
  }
  // open a file straight from a notification
  let wantFile = null;
  function gotoFile(pid, fid) {
    wantFile = fid; const h = '#/project/' + pid + '/files';
    if (location.hash === h) { landOnFile(); refresh(); } else location.hash = h;
  }
  function landOnFile() { const x = wantFile && D.files.find(f => f.id === wantFile); wantFile = null; if (x) { D.folder = x.folderId; D.file = x.id; } }
  // approve from the dashboard notification without opening the project
  async function approveFromNotif(nid) {
    const n = S.notifs.find(z => z.id === nid); if (!n || !n.fileId) return;
    const ref = A.col('projects').doc(n.projectId).collection('files').doc(n.fileId);
    try {
      const snap = await ref.get(); const f = snap.exists ? snap.data() : null;
      if (!f || !f.review || f.review.state !== 'pending') { A.toast('Already handled'); }
      else {
        const review = Object.assign({}, f.review, { state: 'approved', by: S.me.email, at: A.nowISO(), note: '' });
        const c = { id: 'c' + A.uid(), by: S.me.email, at: A.nowISO(), text: 'Approved', sys: true };
        await ref.update({ review, comments: firebase.firestore.FieldValue.arrayUnion(c) });
        const loc = D.project && D.project.id === n.projectId && D.files.find(z => z.id === n.fileId); if (loc) { loc.review = review; loc.comments = commentsOf(loc).concat([c]); }
        A.notify([f.review.askedBy], A.firstName(S.me.email) + ' approved ' + (n.fileTitle || f.title || 'your file') + ' — you can publish it to the client', n.projectId, 'approval-done', { fileId: n.fileId });
        A.toast('Approved — ' + A.firstName(f.review.askedBy) + ' has been told');
      }
      await A.markRead(nid);
    } catch (e) { A.toast('Could not approve — open the file and try again'); A.dlog('approval', e.code || e.message); }
  }

  // ---- file viewer: preview + client publishing + comments ----
  function fileView(id, edit) {
    const p = project(), x = D.files.find(f => f.id === id);
    if (!x) { D.file = null; return D.folder ? folderView(D.folder, edit) : tabFiles(); }
    const f = folderById(p, x.folderId) || { name: 'Files' };
    const isElev = inElev(x), img = isImage(x), vid = isVideo(x), list = commentsOf(x);
    const st = x.status === 'approved' ? 'Approved by the client' : x.status === 'declined' ? 'The client asked for changes' : (x.status === 'awaiting' && x.shared) ? 'Waiting for the client to approve' : '';
    const preview = img ? '<a href="' + attr(x.url) + '" target="_blank" rel="noopener"><img src="' + attr(x.thumbUrl || x.url) + '"' + (x.thumbUrl ? ' data-full="' + attr(x.url) + '" onload="app.V.fvUpgrade(this)"' : '') + ' alt="" decoding="async"/></a>'
      : vid ? '<div class="fv-video-wrap"><video class="fv-video" controls playsinline preload="metadata" src="' + attr(x.url) + '" onerror="app.V.videoFailed(this)"></video>' +
          '<div class="fv-video-fallback hidden"><div class="fv-ext">' + PLAY_ICON + '</div><div class="small" style="max-width:360px;line-height:1.5;">This browser can\'t play this video format (iPhone HEVC videos play on Safari and most phones, but not on every PC).</div><a class="btn-secondary" href="' + attr(x.url) + '" target="_blank" rel="noopener">Open file</a></div>' +
          '<div class="fv-video-foot"><a class="link" href="' + attr(x.url) + '" target="_blank" rel="noopener">Open in new tab</a></div></div>'
      : '<div class="fv-filetype"><div class="fv-ext">' + DOC_ICON + '</div><a class="btn-secondary" href="' + attr(x.url) + '" target="_blank" rel="noopener">Open file</a></div>';
    let html = '<div class="detail-back" onclick="app.V.closeFile()">&larr; ' + esc(pathLabel(p, x.folderId) || f.name) + '</div>' +
      '<div class="fv">' +
        '<div class="fv-preview' + (vid ? ' is-video' : '') + '">' + preview + '</div>' +
        '<div class="fv-side">' +
          '<div class="fv-title">' + esc(title(x)) + (edit ? '<span class="fv-rename link' + (title(x) ? '' : ' none') + '" onclick="app.V.renameModal(\'' + x.id + '\')">' + (title(x) ? 'Rename' : '+ Add a title') + '</span>' : '') + '</div>' +
          '<div class="small">' + esc(A.firstName(x.uploadedBy)) + ' · ' + A.ago(x.uploadedAt) + '</div>' +
          '<div class="fv-actions"><button class="btn-secondary dl" id="dlBtn" onclick="app.V.downloadFile(\'' + x.id + '\')">' + DL_ICON + 'Download</button><a class="link" href="' + attr(x.url) + '" target="_blank" rel="noopener">Open in new tab</a></div>' +
          '<div class="fv-section"><div class="fv-label">Status</div>' + statusBlock(x, edit, isElev, st) + '</div>' +
          '<div class="fv-section"><div class="fv-label">Comments &amp; approvals</div>' +
            '<div class="cm-list" id="cmList">' + (list.length ? list.map(c => c.sys ? '<div class="cm-sys"><b>' + esc(A.firstName(c.by)) + '</b> ' + esc(c.text.charAt(0).toLowerCase() + c.text.slice(1)) + ' <span class="small">· ' + A.ago(c.at) + '</span></div>' : '<div class="cm"><div class="cm-head"><span class="cm-who">' + esc(A.memberName(c.by)) + '</span><span class="small">' + A.ago(c.at) + '</span>' +
              ((c.by === S.me.email || A.isAdmin()) ? '<span class="cm-del" onclick="app.V.deleteComment(\'' + x.id + '\',\'' + c.id + '\')" title="Delete comment">&times;</span>' : '') + '</div><div class="cm-text">' + esc(c.text) + '</div></div>').join('') : '<div class="small" style="padding:6px 0 10px;">No comments yet. Notes here stay inside the team — the client never sees them.</div>') + '</div>' +
            '<div class="cm-new"><textarea id="cmText" rows="2" placeholder="Write a comment for the team…" onkeydown="if((event.metaKey||event.ctrlKey)&&event.key===\'Enter\'){app.V.addComment();}"></textarea><button class="btn-primary" id="cmBtn" onclick="app.V.addComment()">Comment</button></div>' +
          '</div>' +
          (edit ? '<div class="fv-foot"><span class="link" onclick="app.V.moveFileModal(\'' + x.id + '\')">Move to another folder…</span><span class="link danger" style="margin-left:14px;" onclick="app.V.deleteFile(\'' + x.id + '\')">Delete this file</span></div>' : '') +
        '</div></div>';
    return html;
  }
  const openFolder = id => { D.folder = id; D.file = null; refresh(); };
  const closeFolder = () => { D.folder = null; D.file = null; refresh(); };
  function openFile(id) {
    const x = D.files.find(f => f.id === id); if (!x) return;
    D.folder = x.folderId; D.file = id;
    const view = $('view'); let stage = document.getElementById('folderStage');
    const grid = view && view.querySelector('.file-grid'), fsOld = document.getElementById('fileStage');
    if (!fsOld && view && (stage || grid)) {
      // keep the folder we came from on the page (hidden) and lay the viewer over it — nothing reloads on the way back
      if (!stage) {
        stage = document.createElement('div'); stage.id = 'folderStage';
        const tabsEl = view.querySelector('.detail-tabs'); let after = false;
        [...view.children].forEach(k => { if (after) stage.appendChild(k); if (k === tabsEl) after = true; });
        view.appendChild(stage);
      }
      D.scrollBack = window.scrollY; stage.classList.add('hidden');
      const fs = document.createElement('div'); fs.id = 'fileStage'; fs.innerHTML = fileView(id, A.canEditProject(project()));
      view.appendChild(fs); window.scrollTo(0, 0);
      // decode the hidden thumbnails now, while the person is looking at the file, so going back paints at once
      if (window.requestIdleCallback) requestIdleCallback(() => stage.querySelectorAll('img').forEach(i => { if (i.decode) i.decode().catch(() => { }); }));
    } else refresh();
    markSeen(x);
  }
  function closeFile() {
    D.file = null;
    const stage = document.getElementById('folderStage'), fs = document.getElementById('fileStage');
    if (stage && fs) { fs.remove(); stage.classList.remove('hidden'); if (D.scrollBack != null) { window.scrollTo(0, D.scrollBack); D.scrollBack = null; } }
    else refresh();
  }
  function moveFileModal(id) {
    const p = project(), x = D.files.find(f => f.id === id); if (!x) return;
    const opts = foldersOf(p).filter(f => f.id !== x.folderId).map(f => '<option value="' + attr(f.id) + '">' + esc(pathLabel(p, f.id)) + '</option>').join('');
    A.openModal('<div class="drawer-head"><div class="member-name">Move ' + esc(title(x) ? '“' + title(x) + '”' : 'this ' + kindOf(x)) + '</div></div><div class="drawer-body">' +
      '<div class="fld"><label>Move to</label><select id="mvFolder">' + opts + '</select></div>' +
      '<div class="fld-hint">Now in: ' + esc(pathLabel(p, x.folderId)) + '. Comments and the client-portal setting travel with the file.</div></div>' +
      '<div class="drawer-foot"><button class="btn-secondary" onclick="app.closeModal()">Cancel</button><button class="btn-primary" onclick="app.V.moveFile(\'' + x.id + '\', document.getElementById(\'mvFolder\').value)">Move</button></div>');
  }
  function moveFile(id, toId) {
    const p = project(), x = D.files.find(f => f.id === id), to = folderById(p, toId); if (!x || !to || toId === x.folderId) { A.closeModal(); return; }
    const from = pathLabel(p, x.folderId);
    const patch = { folderId: toId };
    if (rootOf(p, toId) === '2d' && !x.status) patch.status = 'awaiting';      // a picture moved into the drawings folder needs the client's approval
    Object.assign(x, patch); A.closeModal();
    D.folder = toId; D.file = null; refresh();   // land in the destination folder
    A.bg(A.col('projects').doc(p.id).collection('files').doc(id).update(patch), 'move file');
    A.logActivity(p, cap1(nm(x)) + ' moved from ' + from + ' to ' + pathLabel(p, toId), 'file');
    if (x.shared) syncPortal(p);
    A.toast('Moved to ' + to.name);
  }
  async function markSeen(x) {   // remember that I have seen the latest comments (clears the "new" badge on every device)
    if (!x.lastCommentAt) return;
    const key = seenKey(S.me.email), now = A.nowISO();
    if (x.seen && x.seen[key] && x.seen[key] >= x.lastCommentAt) return;
    x.seen = Object.assign({}, x.seen || {}, { [key]: now });
    try { await A.col('projects').doc(project().id).collection('files').doc(x.id).update({ ['seen.' + key]: now }); } catch (e) { A.dlog('comment', 'seen update failed ' + (e.code || e.message)); }
  }
  async function addComment() {
    const x = D.files.find(f => f.id === D.file), p = project(); if (!x) return;
    const ta = $('cmText'), text = (ta.value || '').trim(); if (!text) { ta.focus(); return; }
    const c = { id: 'c' + A.uid(), by: S.me.email, at: A.nowISO(), text: text.slice(0, 2000) };
    const key = seenKey(S.me.email);
    // show it immediately; the write follows in the background (and is undone on the screen if the server refuses it)
    const others = [...new Set((p.assigned || []).concat([x.uploadedBy]).concat(commentsOf(x).map(z => z.by)))].filter(e => e && e !== S.me.email);
    x.comments = commentsOf(x).concat([c]); x.lastCommentAt = c.at; x.lastCommentBy = c.by; x.seen = Object.assign({}, x.seen || {}, { [key]: c.at });
    refresh(); setTimeout(() => { const l = $('cmList'); if (l) l.scrollTop = l.scrollHeight; }, 30);
    A.bg(A.col('projects').doc(p.id).collection('files').doc(x.id).update({ comments: firebase.firestore.FieldValue.arrayUnion(c), lastCommentAt: c.at, lastCommentBy: c.by, ['seen.' + key]: c.at }), 'comment')
      .then(ok => {
        if (!ok) { x.comments = commentsOf(x).filter(z => z.id !== c.id); const last = x.comments[x.comments.length - 1]; x.lastCommentAt = last ? last.at : null; x.lastCommentBy = last ? last.by : null; if (D.file === x.id) { refresh(); const t = $('cmText'); if (t) t.value = text; } return; }
        A.logActivity(p, A.firstName(S.me.email) + ' commented on ' + nm(x) + ': “' + (text.length > 60 ? text.slice(0, 60) + '…' : text) + '”', 'file');
        A.notify(others, A.firstName(S.me.email) + ' commented on ' + nm(x) + ' — ' + p.client, p.id, 'comment', { fileId: x.id });
      });
  }
  function deleteComment(fileId, cid) {
    const x = D.files.find(f => f.id === fileId), c = commentsOf(x).find(z => z.id === cid); if (!c) return;
    A.confirmBox('Delete this comment?', '“' + (c.text.length > 80 ? c.text.slice(0, 80) + '…' : c.text) + '”', 'Delete', () => {
      x.comments = commentsOf(x).filter(z => z.id !== cid);
      const last = x.comments[x.comments.length - 1];
      x.lastCommentAt = last ? last.at : null; x.lastCommentBy = last ? last.by : null;
      refresh();
      A.bg(A.col('projects').doc(project().id).collection('files').doc(x.id).update({ comments: firebase.firestore.FieldValue.arrayRemove(c), lastCommentAt: x.lastCommentAt, lastCommentBy: x.lastCommentBy }), 'comment delete');
    }, true);
  }
  function publishFile(id, on) {
    const x = D.files.find(f => f.id === id); const p = project(); if (!x || !!x.shared === !!on) return;
    const patch = { shared: !!on, sharedAt: on ? A.nowISO() : null };
    Object.assign(x, patch); refresh(); A.toast(on ? 'Published — the client can now see it' : 'Unpublished');
    A.bg(A.col('projects').doc(p.id).collection('files').doc(id).update(patch), on ? 'publish' : 'unpublish');
    A.logActivity(p, cap1(nm(x)) + (on ? ' published to the client' : ' unpublished'), 'file');
    if (on) clientNote(p, (inElev(x) ? 'New drawing for your approval' : 'New ' + kindOf(x) + ' shared with you') + (title(x) ? ': ' + title(x) : ''), inElev(x) ? 'approval' : 'file');
    syncPortal(p);
  }
  function startNewFolder() { $('addFolderCard').classList.add('hidden'); $('newFolderForm').classList.remove('hidden'); setTimeout(() => { const el = $('newFolderName'); if (el) el.focus(); }, 50); }
  function cancelNewFolder() { $('newFolderForm').classList.add('hidden'); $('addFolderCard').classList.remove('hidden'); }
  async function createFolder(parentId) {
    const name = ($('newFolderName').value || '').trim(); if (!name) return;
    const p = project(); const f = { id: 'f' + A.uid(), name }; if (parentId && folderById(p, parentId)) f.parentId = parentId;
    const folders = foldersOf(p).concat([f]);
    await A.saveProject(p, { folders }); await A.logActivity(p, (f.parentId ? 'Subfolder created: ' + pathLabel(p, f.id) : 'Folder created: ' + name), 'file'); refresh();
  }
  function deleteFolder(fid) {
    const p = project(); const f = folderById(p, fid); if (!f) return;
    const ids = subtree(p, fid), files = filesDeep(p, fid), subs = ids.length - 1;
    const what = [files.length ? files.length + (files.length === 1 ? ' file' : ' files') : '', subs ? subs + (subs === 1 ? ' subfolder' : ' subfolders') : ''].filter(Boolean).join(' and ');
    A.confirmBox('Delete folder "' + f.name + '"?', what ? 'It contains ' + what + '. They will be deleted too.' : 'The folder is empty.', 'Delete', async () => {
      for (const x of files) await removeFileDoc(x);
      const keep = new Set(ids);
      await A.saveProject(p, { folders: foldersOf(p).filter(x => !keep.has(x.id)) }); await A.logActivity(p, 'Folder deleted: ' + f.name, 'file');
      D.folder = f.parentId && folderById(p, f.parentId) ? f.parentId : null; D.file = null; refresh();
    }, true);
  }
  // choosing files opens a small sheet: one optional title per file (the saved file name is never shown)
  let pendingUp = [];
  function uploadFiles(list) {
    pendingUp = [...list]; if (!pendingUp.length) return;
    const inp = $('fileInput'); if (inp) inp.value = '';
    A.openModal('<div class="drawer-head"><div class="member-name">' + (pendingUp.length === 1 ? 'Add a title' : 'Add titles') + ' <span class="small">optional</span></div></div><div class="drawer-body up-list">' +
      pendingUp.map((f, i) => { const im = isImage(f), vd = isVideo(f); return '<div class="up-row"><div class="up-thumb">' + (im ? '<img src="' + attr(URL.createObjectURL(f)) + '" alt=""/>' : vd ? PLAY_ICON : DOC_ICON) + '</div><input type="text" class="up-title" maxlength="60" placeholder="Title (optional)" enterkeyhint="' + (i === pendingUp.length - 1 ? 'done' : 'next') + '" onkeydown="if(event.key===\'Enter\'){const n=document.querySelectorAll(\'.up-title\')[' + (i + 1) + ']; if(n) n.focus(); else app.V.startUpload();}"/></div>'; }).join('') + '</div>' +
      '<div class="drawer-foot"><button class="btn-secondary" onclick="app.closeModal()">Cancel</button><button class="btn-primary" id="upGo" onclick="app.V.startUpload()">Upload' + (pendingUp.length > 1 ? ' ' + pendingUp.length + ' files' : '') + '</button></div>');
    if (window.innerWidth > 700) setTimeout(() => { const el = document.querySelector('.up-title'); if (el) el.focus(); }, 80);
  }
  async function startUpload() {
    const p = project(), files = pendingUp; pendingUp = []; if (!files.length) return;
    const titles = [...document.querySelectorAll('.up-title')].map(e => (e.value || '').trim().slice(0, 60));
    A.closeModal();
    const prog = $('upProgress'), bar = prog.firstElementChild, st = $('upStatus'); prog.classList.remove('hidden'); st.classList.remove('hidden');
    let i = 0;
    for (const file of files) {
      i++; st.textContent = 'Uploading ' + i + ' of ' + files.length + (titles[i - 1] ? ': ' + titles[i - 1] : '');
      const path = 'projects/' + p.id + '/' + D.folder + '/' + Date.now() + '_' + file.name.replace(/[^\w.\-]+/g, '_');
      const task = A.storage().ref(path).put(file, { cacheControl: CACHE_LONG });
      await new Promise((res, rej) => task.on('state_changed', s => { bar.style.width = Math.round(s.bytesTransferred / s.totalBytes * 100) + '%'; }, rej, res));
      const url = await task.snapshot.ref.getDownloadURL();
      const doc = { folderId: D.folder, name: file.name, path, url, size: file.size, uploadedBy: S.me.email, uploadedAt: A.nowISO(), status: rootOf(p, D.folder) === '2d' ? 'awaiting' : null, shared: false, title: titles[i - 1] || '' };
      if (isImage({ name: file.name })) {      // small preview made on this device, so the folder opens instantly for everyone
        try { const t = await makeThumb(file); doc.thumbUrl = await uploadThumb(path, t.blob); doc.w = t.w; doc.h = t.h; } catch (e) { A.dlog('thumb', 'no thumbnail for ' + file.name + ': ' + (e.message || e)); }
      }
      const ref = await A.col('projects').doc(p.id).collection('files').add(doc);
      D.files.push({ id: ref.id, ...doc });
    }
    await A.logActivity(p, files.length === 1 ? 'Uploaded ' + (titles[0] || 'a file') : 'Uploaded ' + files.length + ' files', 'file');
    A.toast('Upload complete'); refresh();
  }
  function removeFileDoc(x) {
    D.files = D.files.filter(f => f.id !== x.id);
    A.bg(A.col('projects').doc(project().id).collection('files').doc(x.id).delete(), 'file delete');
    A.storage().ref(x.path).delete().catch(() => { /* already gone */ });
    if (x.thumbUrl) A.storage().ref(x.path + '.thumb.jpg').delete().catch(() => { });
    return Promise.resolve();
  }
  function deleteFile(id) {
    const x = D.files.find(f => f.id === id);
    A.confirmBox('Delete ' + (title(x) ? '"' + title(x) + '"' : 'this ' + kindOf(x)) + '?', 'This cannot be undone.', 'Delete', async () => { await removeFileDoc(x); if (D.file === id) D.file = null; await A.logActivity(project(), 'Deleted ' + nm(x), 'file'); await syncPortal(project()); refresh(); }, true);
  }
  function setFileStatus(id, status) {
    const x = D.files.find(f => f.id === id); const p = project(); if (!x) return;
    const s = x.status === status ? null : status;
    x.status = s; refresh();   // screen first, server in the background
    A.bg(A.col('projects').doc(p.id).collection('files').doc(id).update({ status: s }), 'file status');
    A.logActivity(p, cap1(nm(x)) + (s === 'approved' ? ' marked approved' : s === 'awaiting' ? ' awaiting client approval' : ' status cleared'), 'file');
    if (s === 'approved' && x.shared) clientNote(p, 'Drawing marked as approved' + (title(x) ? ': ' + title(x) : ''), 'approved');
    syncPortal(p);
  }
  const toggleShare = id => { const x = D.files.find(f => f.id === id); return x ? publishFile(id, !x.shared) : null; };

  // ---- client-facing update log (shown as the "Updates" table on the client's page; never includes internal notes) ----
  function clientNote(p, text, type) {
    const e = { id: 'u' + A.uid(), at: A.nowISO(), text: String(text).slice(0, 200), type: type || 'info' };
    p.clientLog = (p.clientLog || []).concat([e]).slice(-40);
    A.bg(A.col('projects').doc(p.id).update({ clientLog: p.clientLog }), 'client update');
    return e;
  }

  // ============================================================
  //  CLIENT CHECKLIST
  // ============================================================
  function tabChecklist() {
    const p = project(), c = p.checklist, edit = A.canEditProject(p);
    if (!c) return '<div class="empty">No checklist yet.' + (edit ? '<div style="margin-top:14px;display:flex;gap:8px;justify-content:center;align-items:center;"><span class="small">Sections:</span><input type="text" id="clCount" value="10" style="width:60px;height:32px;border:1px solid var(--border);border-radius:6px;text-align:center;font-family:var(--font);"/><button class="btn-primary" onclick="app.V.createChecklist()">Create checklist</button></div><div class="small" style="margin-top:10px;">One row per section of the wardrobe or cabinet. The client tells you what goes in each.</div>' : '') + '</div>';
    const filled = c.sections.filter(s => s.choice).length;
    const canConfirm = edit && !c.teamConfirmedAt && (c.clientConfirmedAt || A.canSeeAll());
    let status = c.teamConfirmedAt ? 'Confirmed by the team on ' + A.fmtLong(c.teamConfirmedAt.slice(0, 10)) + ' — production started'
      : c.clientConfirmedAt ? 'Client confirmed on ' + A.fmtLong(c.clientConfirmedAt.slice(0, 10)) + ' · ' + filled + ' of ' + c.sections.length + ' sections filled'
        : c.sentAt ? 'Sent to client on ' + A.fmtLong(c.sentAt.slice(0, 10)) + ' · ' + filled + ' of ' + c.sections.length + ' sections filled' : 'Not sent yet · ' + filled + ' of ' + c.sections.length + ' sections filled';
    let sub = c.teamConfirmedAt ? 'Any change from here goes through a change request.' : c.clientConfirmedAt ? 'Review the answers, then confirm to start production.' : c.sentAt ? 'Client hasn\'t confirmed yet' + (c.deadline ? ' · Deadline ' + A.fmtLong(c.deadline) : '') + (c.reminderAt ? ' · Last reminder ' + A.ago(c.reminderAt) : '') : 'Fill in what you already know, then send the link to the client.';
    let html = '<div class="cl-status"><div><div class="cl-status-title">' + esc(status) + '</div><div class="cl-status-sub">' + esc(sub) + '</div></div><div class="cl-actions">' +
      (edit && !c.teamConfirmedAt ? '<button class="btn-secondary" onclick="app.V.saveChecklist()">Save</button>' : '') +
      (edit && !c.teamConfirmedAt ? '<button class="btn-secondary" onclick="app.V.sendChecklist()">' + (c.sentAt ? 'Send reminder' : 'Send to client') + '</button>' : '') +
      (edit && !c.teamConfirmedAt ? '<button class="btn-primary"' + (canConfirm ? '' : ' disabled') + ' onclick="app.V.confirmChecklist()">Confirm &amp; start production</button>' : '') +
      (A.canSeeAll() ? '<button class="btn-secondary danger" id="clCancelBtn" onclick="app.V.cancelChecklist()">Cancel checklist</button>' : '') + '</div></div>' +
      '<div class="cl-note">Production can only start once the client confirms (an admin can confirm on their behalf after a call). Confirming freezes the choices.' + (A.canSeeAll() ? ' Cancelling removes the checklist completely (admin or manager only).' : '') + '</div>';
    const locked = c.teamConfirmedAt || !edit;
    const opts = (c.options || A.CHECKLIST_OPTIONS);
    html += '<div class="cl-table"><div class="cl-head"><div>Section</div><div>Client\'s choice</div><div>Note</div><div>Status</div></div>' + c.sections.map((s, i) =>
      '<div class="cl-row"><div class="cl-sec">' + (locked ? esc(s.label) : '<input type="text" value="' + attr(s.label) + '" oninput="app.V.clEdit(' + i + ',\'label\',this.value)"/>') + '</div>' +
      '<div>' + (locked ? '<span class="' + (s.custom ? 'cl-custom' : '') + '">' + esc(s.choice || 'Not filled') + '</span>'
        : '<select onchange="app.V.clChoice(' + i + ',this.value)"><option value="">— choose —</option>' + opts.map(o => '<option' + (s.choice === o ? ' selected' : '') + '>' + esc(o) + '</option>').join('') + '<option value="__custom"' + (s.custom ? ' selected' : '') + '>Custom…</option></select>' +
          (s.custom ? '<input type="text" style="margin-top:4px;" value="' + attr(s.choice) + '" placeholder="Describe it" oninput="app.V.clEdit(' + i + ',\'choice\',this.value)"/>' : '')) + '</div>' +
      '<div>' + (locked ? '<span class="cl-muted">' + esc(s.note || '—') + '</span>' : '<input type="text" value="' + attr(s.note || '') + '" placeholder="—" oninput="app.V.clEdit(' + i + ',\'note\',this.value)"/>') + '</div>' +
      '<div><span class="cl-pill ' + (s.choice ? 'filled' : 'empty') + '">' + (s.choice ? 'Filled' : 'Empty') + '</span></div></div>').join('') + '</div>';
    if (!locked) html += '<div style="display:flex;gap:8px;margin-top:10px;align-items:center;"><span class="q-add" onclick="app.V.clAddSection()">+ Add section</span><span class="small">·</span><span class="q-add" onclick="app.V.clRemoveSection()">− Remove last</span>' +
      '<span class="small" style="margin-left:auto;">Deadline:</span><div class="date-wrap" style="width:160px;"><input type="text" class="date-input" id="clDeadline" value="' + attr(c.deadline ? A.fmtLong(c.deadline) : '') + '" data-iso="' + attr(c.deadline || '') + '" placeholder="Pick a date" readonly onclick="app.openDatePicker(this, app.V.clDeadline)"/></div></div>';
    return html;
  }
  async function createChecklist() {
    const n = Math.max(1, Math.min(40, parseInt($('clCount').value, 10) || 10)); const p = project();
    const c = { sections: Array.from({ length: n }, (_, i) => ({ n: i + 1, label: 'Section ' + (i + 1), choice: '', note: '', custom: false })), options: A.CHECKLIST_OPTIONS, sentAt: null, deadline: null, clientConfirmedAt: null, teamConfirmedAt: null, reminderAt: null };
    await A.saveProject(p, { checklist: c }); await A.logActivity(p, 'Checklist created — ' + n + ' sections', 'checklist'); refresh();
  }
  function clEdit(i, k, v) { project().checklist.sections[i][k] = v; }
  function clChoice(i, v) { const s = project().checklist.sections[i]; if (v === '__custom') { s.custom = true; s.choice = ''; } else { s.custom = false; s.choice = v; } refresh(); }
  function clAddSection() { const c = project().checklist; c.sections.push({ n: c.sections.length + 1, label: 'Section ' + (c.sections.length + 1), choice: '', note: '', custom: false }); refresh(); }
  function clRemoveSection() { const c = project().checklist; if (c.sections.length > 1) c.sections.pop(); refresh(); }
  function clDeadline(v) { project().checklist.deadline = v || null; }
  async function saveChecklist(silent) { const p = project(); await A.saveProject(p, { checklist: p.checklist }); if (!silent) A.toast('Checklist saved'); }
  async function sendChecklist() {
    const p = project(), c = p.checklist; const first = !c.sentAt;
    if (first) c.sentAt = A.nowISO(); else c.reminderAt = A.nowISO();
    await A.saveProject(p, { checklist: c, waiting: 'Waiting on client checklist', waitingSince: p.waitingSince || A.nowISO() });
    await A.logActivity(p, first ? 'Checklist sent to client' : 'Checklist reminder sent to client', 'checklist');
    clientNote(p, first ? 'Checklist ready — please tell us what goes in each section' : 'Reminder: the checklist is waiting for your answers', 'todo');
    await syncPortal(p);
    shareLinkModal('Checklist ' + (first ? 'sent' : 'reminder'), 'Send this link to ' + p.client + ' on WhatsApp. They open it, fill in each section, and press Confirm — no app or login needed.');
    refresh();
  }
  function confirmChecklist() {
    const p = project();
    A.confirmBox('Confirm and start production?', 'This freezes the client\'s choices and moves the project to <b>Production</b>. Any change after this goes through a change request.', 'Confirm & start', async () => {
      p.checklist.teamConfirmedAt = A.nowISO();
      await A.saveProject(p, { checklist: p.checklist, stage: Math.max(p.stage, 2), waiting: null, waitingSince: null });
      await A.logActivity(p, 'Checklist confirmed by ' + S.me.name + ' — production started', 'stage');
      clientNote(p, 'Checklist confirmed — production has started', 'approved');
      await A.notify((p.assigned || []).filter(e => e !== S.me.email), p.client + ': checklist confirmed, production started', p.id, 'stage');
      await syncPortal(p); refresh();
    });
  }
  // admin / manager only: remove the checklist completely (and from the client's page)
  function cancelChecklist() {
    const p = project(), c = p.checklist; if (!c) return;
    if (!A.canSeeAll()) { A.toast('Only an admin or manager can cancel a checklist'); return; }
    const filled = c.sections.filter(s => s.choice).length;
    const what = c.teamConfirmedAt ? 'This checklist was <b>confirmed and production has started</b>. '
      : c.clientConfirmedAt ? 'The client has <b>already confirmed</b> this checklist. '
        : c.sentAt ? 'This checklist was <b>sent to the client</b>' + (filled ? ' and ' + filled + ' of ' + c.sections.length + ' sections are filled in' : '') + '. ' : (filled ? filled + ' of ' + c.sections.length + ' sections are filled in. ' : '');
    A.confirmBox('Cancel this checklist?', what + 'Cancelling deletes all ' + c.sections.length + ' sections and their answers, removes it from the client\'s page, and cannot be undone. You can create a new checklist afterwards.', 'Yes, cancel checklist', async () => {
      const wasWaiting = /checklist/i.test(p.waiting || '');
      // local first, then the background save — same pattern as the other actions
      p.checklist = null;
      if (wasWaiting) { p.waiting = null; p.waitingSince = null; }
      refresh(); A.toast('Checklist cancelled');
      A.saveProject(p, Object.assign({ checklist: null }, wasWaiting ? { waiting: null, waitingSince: null } : {}));
      A.logActivity(p, 'Checklist cancelled by ' + A.firstName(S.me.email), 'checklist');
      if (c.sentAt) clientNote(p, 'The checklist was withdrawn by the team', 'info');
      syncPortal(p);
    }, true, 'Keep checklist');
  }

  // ============================================================
  //  ACTIVITY + client responses
  // ============================================================
  function tabActivity() {
    const p = project(); const resp = S.responses.filter(r => r.projectId === p.id);
    let html = '';
    if (resp.length) html += '<div class="resp-panel"><div class="rp-title">Client responses waiting for review</div>' + resp.map(r =>
      '<div class="resp-row"><div>' + esc(A.V.responseSummary(r)) + '<div class="small">' + A.ago(r.at) + '</div></div><div style="display:flex;gap:6px;">' +
      (r.type === 'change'
        ? (A.canSeeAll() ? '<button class="btn-primary" style="height:30px;font-size:12px;" onclick="app.V.decideChange(\'' + r.id + '\', true)">Approve change</button><button class="btn-secondary" style="height:30px;font-size:12px;" onclick="app.V.decideChange(\'' + r.id + '\', false)">Decline</button>' : '<span class="small">Waiting for an admin or manager</span>')
        : '<button class="btn-primary" style="height:30px;font-size:12px;" onclick="app.V.applyResponse(\'' + r.id + '\')">Apply</button><button class="btn-secondary" style="height:30px;font-size:12px;" onclick="app.V.dismissResponse(\'' + r.id + '\')">Dismiss</button>') + '</div></div>').join('') + '</div>';
    const crs = (p.changeRequests || []).slice().reverse();
    if (crs.length) html += '<div class="cr-panel"><div class="rp-title">Change requests from the client</div>' + crs.map(c =>
      '<div class="cr-item"><div><b>' + esc(c.item && c.item.label || 'Item') + '</b> — ' + esc(c.text || '') + '<div class="small">' + A.ago(c.at) + (c.decidedAt ? ' · ' + (c.status === 'approved' ? 'approved' : 'declined') + ' by ' + esc(A.firstName(c.decidedBy)) + ' ' + A.ago(c.decidedAt) : '') + '</div></div>' +
      '<span class="cl-pill ' + (c.status === 'approved' ? 'filled' : c.status === 'declined' ? 'empty' : 'wait') + '">' + (c.status === 'approved' ? 'Approved' : c.status === 'declined' ? 'Declined' : 'Pending') + '</span></div>').join('') + '</div>';
    const dot = t => t === 'stage' || t === 'created' ? 'done' : (t === 'checklist' || t === 'waiting' || t === 'client' ? 'wait' : '');
    html += '<div class="timeline">' + (D.activity.length ? D.activity.map(a => '<div class="tl-item"><div class="tl-dot ' + dot(a.type) + '"></div><div class="tl-body"><div class="tl-text">' + esc(a.text) + '</div><div class="tl-meta">' + esc(a.by === 'client' ? 'Client' : A.firstName(a.by)) + ' · ' + A.fmtLong(a.at.slice(0, 10)) + ' · ' + A.ago(a.at) + '</div></div></div>').join('') : '<div class="small" style="padding:14px 0;">No activity yet.</div>') + '</div>';
    return html;
  }
  async function applyResponse(id) {
    const r = S.responses.find(x => x.id === id); const p = project(); const pl = r.payload || {};
    if (r.type === 'elevation') {
      const f = D.files.find(x => x.id === pl.fileId);
      if (f) { await A.col('projects').doc(p.id).collection('files').doc(f.id).update({ status: pl.decision === 'approved' ? 'approved' : 'declined' }); f.status = pl.decision === 'approved' ? 'approved' : 'declined'; }
      await A.logActivity(p, 'Client ' + (pl.decision === 'approved' ? 'approved ' : 'declined ') + (f ? nm(f) : 'a drawing') + (pl.comment ? ' — "' + pl.comment + '"' : ''), 'client');
      if (f) clientNote(p, (pl.decision === 'approved' ? 'You approved ' : 'You asked for changes to ') + nm(f), pl.decision === 'approved' ? 'approved' : 'info');
      const shared = D.files.filter(x => x.shared && inElev(x));
      if (shared.length && shared.every(x => x.status === 'approved') && p.waiting && /elevation/i.test(p.waiting)) await A.saveProject(p, { waiting: null, waitingSince: null });
    } else if (r.type === 'checklist' && p.checklist) {
      (pl.sections || []).forEach(s => { const t = p.checklist.sections.find(x => x.n === s.n); if (t) { t.choice = s.choice || ''; t.note = s.note || ''; t.custom = !!s.custom; } });
      if (pl.confirmed) { p.checklist.clientConfirmedAt = r.at; }
      await A.saveProject(p, { checklist: p.checklist, waiting: pl.confirmed ? null : p.waiting, waitingSince: pl.confirmed ? null : p.waitingSince });
      await A.logActivity(p, pl.confirmed ? 'Client confirmed the checklist' : 'Client filled in checklist answers', 'client');
      clientNote(p, pl.confirmed ? 'You confirmed the checklist' : 'Your checklist answers were received', pl.confirmed ? 'approved' : 'info');
    } else if (r.type === 'quote' && p.quote) {
      const other = pl.number && p.quote.number !== pl.number && (p.quotes || []).find(b => b.quote && b.quote.number === pl.number), swap = other ? activate(p, other.id) : null;
      p.quote.status = pl.decision === 'accepted' ? 'accepted' : 'changes';
      (p.quote.history = p.quote.history || []).unshift({ text: 'Version ' + p.quote.version + ' — ' + (pl.decision === 'accepted' ? 'accepted by client' : 'client requested changes') + (pl.comment ? ': ' + pl.comment : ''), by: 'client', at: r.at });
      await A.saveProject(p, Object.assign({ quote: p.quote }, swap || {}));
      await A.logActivity(p, 'Quotation ' + p.quote.number + ' ' + (pl.decision === 'accepted' ? 'accepted by client' : 'changes requested by client') + (pl.comment ? ' — "' + pl.comment + '"' : ''), 'client');
      clientNote(p, pl.decision === 'accepted' ? 'You accepted quotation ' + p.quote.number : 'You asked for changes to the quotation', pl.decision === 'accepted' ? 'approved' : 'info');
    }
    await A.col('portalResponses').doc(id).update({ handled: true, handledBy: S.me.email, handledAt: A.nowISO() });
    S.responses = S.responses.filter(x => x.id !== id); A.updateBadge(); await syncPortal(p); refresh(); A.toast('Applied');
  }
  async function dismissResponse(id) { await A.col('portalResponses').doc(id).update({ handled: true, handledBy: S.me.email, handledAt: A.nowISO() }); S.responses = S.responses.filter(x => x.id !== id); A.updateBadge(); refresh(); }
  // A change request on something the client already approved: approving it re-opens that item for rework; declining leaves it as agreed.
  function decideChange(id, approved) {
    const r = S.responses.find(x => x.id === id); const p = project(); if (!r) return;
    if (!A.canSeeAll()) { A.toast('Only an admin or manager can decide on change requests'); return; }
    const pl = r.payload || {}, item = pl.item || {}; const label = item.label || 'this item';
    A.confirmBox(approved ? 'Approve this change?' : 'Decline this change?',
      '<b>' + esc(label) + '</b> — “' + esc(pl.text || '') + '”<br><br>' + (approved
        ? (item.kind === 'file' ? 'The drawing goes back to <b>changes requested</b>; upload the revised version and publish it for approval again.'
          : item.kind === 'checklist' ? 'The checklist is <b>re-opened</b> (both confirmations are cleared) so the section can be changed and confirmed again.'
            : item.kind === 'quote' ? 'The quotation goes back to <b>changes requested</b>; send a new version when it\'s ready.' : 'The client will be told the change is approved.')
        : 'Nothing changes on the project; the client sees that the request was declined.') +
      '<div class="fld" style="margin-top:12px;"><label>Note to the client (optional)</label><input type="text" id="crReply" placeholder="e.g. We\'ll adjust section 4 and send a new drawing"/></div>',
      approved ? 'Approve change' : 'Decline', async () => {
        const reply = ($('crReply') && $('crReply').value || '').trim().slice(0, 300);
        const cr = { id: 'cr' + A.uid(), at: r.at, item, text: pl.text || '', status: approved ? 'approved' : 'declined', decidedAt: A.nowISO(), decidedBy: S.me.email, reply };
        p.changeRequests = (p.changeRequests || []).concat([cr]).slice(-60);
        const patch = { changeRequests: p.changeRequests };
        if (approved) {
          if (item.kind === 'file') { const f = D.files.find(x => x.id === item.id); if (f) { f.status = 'declined'; A.bg(A.col('projects').doc(p.id).collection('files').doc(f.id).update({ status: 'declined' }), 'file status'); } }
          else if (item.kind === 'checklist' && p.checklist) { p.checklist.teamConfirmedAt = null; p.checklist.clientConfirmedAt = null; patch.checklist = p.checklist; }
          else if (item.kind === 'quote' && p.quote) { const ob = item.id && p.quote.number !== item.id && (p.quotes || []).find(b => b.quote && b.quote.number === item.id); if (ob) Object.assign(patch, activate(p, ob.id)); p.quote.status = 'changes'; (p.quote.history = p.quote.history || []).unshift({ text: 'Version ' + p.quote.version + ' — change requested by client approved: ' + (pl.text || ''), by: S.me.email, at: A.nowISO() }); patch.quote = p.quote; }
        }
        A.saveProject(p, patch);
        A.logActivity(p, 'Change request ' + (approved ? 'approved' : 'declined') + ' by ' + A.firstName(S.me.email) + ' — ' + label + ': “' + (pl.text || '') + '”', approved ? 'checklist' : 'client');
        clientNote(p, (approved ? 'Change approved: ' : 'Change declined: ') + label + (reply ? ' — ' + reply : ''), approved ? 'approved' : 'info');
        A.bg(A.col('portalResponses').doc(id).update({ handled: true, handledBy: S.me.email, handledAt: A.nowISO() }), 'response');
        S.responses = S.responses.filter(x => x.id !== id); A.updateBadge(); syncPortal(p); refresh(); A.toast(approved ? 'Change approved' : 'Change declined');
      }, !approved);
  }

  // ============================================================
  //  SCHEDULE + per-project Gantt
  // ============================================================
  function tabSchedule() {
    const p = project(), edit = A.canEditProject(p), ph = p.phases || {};
    let html = '<div class="sched-grid">' + A.PHASES.map(k => '<div class="sched-card ' + k + '"><div class="np-step" style="font-size:13.5px;margin-bottom:10px;">' + A.PHASE_LABEL[k] + '</div>' +
      (edit ? A.dateField('ph_' + k + '_s', 'Start', ph[k] ? ph[k].start : '', { cb: 'app.V.phaseChanged' }) + A.dateField('ph_' + k + '_e', 'End', ph[k] ? ph[k].end : '', { minFrom: 'ph_' + k + '_s', cb: 'app.V.phaseChanged' })
        : '<div class="small">' + (ph[k] ? A.fmtLong(ph[k].start) + ' → ' + A.fmtLong(ph[k].end) : '—') + '</div>') + '</div>').join('') + '</div>';
    html += '<div class="pg-toolbar"><div class="gantt-legend"><span><i class="lg design"></i>Design</span><span><i class="lg review"></i>Client review</span><span><i class="lg production"></i>Production</span><span><i class="lg install"></i>Installation</span><span><i class="lg milestone"></i>Milestone</span></div>' +
      '<div class="pg-hint">Click a phase name to collapse it · Fri–Sat shaded · vertical line is today</div></div><div class="pg-wrap" id="projectGantt"></div>';
    return html;
  }
  async function phaseChanged() {
    const p = project(); const ph = {};
    A.PHASES.forEach(k => { const s = $('ph_' + k + '_s'), e = $('ph_' + k + '_e'); if (s && e && s.dataset.iso && e.dataset.iso) ph[k] = { start: s.dataset.iso, end: e.dataset.iso }; else if (p.phases && p.phases[k]) ph[k] = p.phases[k]; });
    await A.saveProject(p, { phases: ph }); renderProjectGantt(); A.toast('Schedule saved');
  }
  const SUBTASKS = { design: [['Site measurement', 0.2], ['2D layout & floor plan', 0.4], ['Elevations', 0.4]], production: [['Material ordering & cutting', 0.35], ['Assembly', 0.4], ['Finishing & QC', 0.25]], install: [['Delivery to site', 0.3], ['Installation', 0.5], ['Handover', 0.2]] };
  function buildTasks(p) {
    const rows = [], ph = p.phases || {};
    A.PHASES.forEach(k => {
      if (!ph[k]) return; const ps = A.d0(ph[k].start), pe = A.d0(ph[k].end); const key = k;
      rows.push({ level: 0, key, name: A.PHASE_LABEL[k], phase: k, start: ps, end: pe });
      if (k === 'review') {
        const ev = [];
        if (p.checklist && p.checklist.sentAt) ev.push([p.checklist.sentAt.slice(0, 10), 'Checklist sent to client']);
        if (p.checklist && p.checklist.clientConfirmedAt) ev.push([p.checklist.clientConfirmedAt.slice(0, 10), 'Client confirmed checklist']);
        D.activity.filter(a => a.type === 'client').forEach(a => ev.push([a.at.slice(0, 10), a.text]));
        if (!ev.length) ev.push([ph[k].start, 'Planned: send to client']);
        ev.sort((a, b) => a[0].localeCompare(b[0])).forEach(e => rows.push({ level: 1, key, name: e[1], phase: 'review', start: A.d0(e[0]), end: A.d0(e[0]), milestone: true }));
        return;
      }
      const total = Math.max(1, A.dayDiff(ps, pe)); let cursor = new Date(ps); const subs = SUBTASKS[k];
      subs.forEach((st, i) => { const len = Math.max(1, Math.round(total * st[1])); const s = new Date(cursor); let e = i === subs.length - 1 ? new Date(pe) : A.addDays(s, len); if (e <= s) e = A.addDays(s, 1); rows.push({ level: 1, key, name: st[0], phase: k, start: s, end: e, milestone: st[0] === 'Handover' }); cursor = e; });
    });
    return rows;
  }
  function renderProjectGantt() {
    const el = $('projectGantt'); if (!el) return; const p = project();
    const tasks = buildTasks(p); if (!tasks.length) { el.innerHTML = '<div class="pg-empty">Set the phase dates above to see the chart.</div>'; return; }
    const first = tasks[0].start, last = tasks[tasks.length - 1].end;
    const projStart = A.addDays(first, -first.getDay()), projEnd = A.addDays(last, 7 - last.getDay());
    const nDays = Math.max(7, A.dayDiff(projStart, projEnd)); const avail = Math.max(0, el.clientWidth - 401); const DAY_W = Math.max(14, avail / nDays); const width = nDays * DAY_W; const showDay = DAY_W >= 20;
    const T = A.today();
    let left = '<div class="pg-left"><div class="pg-lhead"><div>Task</div><div>Duration</div><div>Start</div><div>End</div></div>';
    tasks.forEach(t => { const attrs = t.level === 0 ? ' data-parent="' + t.key + '" onclick="app.V.toggleGroup(\'' + t.key + '\')"' : ' data-group="' + t.key + '"'; left += '<div class="pg-lrow lvl' + t.level + '"' + attrs + '><div class="pg-tname">' + (t.level === 0 ? '<span class="pg-caret">&#9662;</span>' : '') + esc(t.name) + '</div><div>' + (t.milestone ? '—' : A.dayDiff(t.start, t.end) + ' d') + '</div><div>' + A.fmtDate(t.start) + '</div><div>' + (t.milestone ? '—' : A.fmtDate(t.end)) + '</div></div>'; });
    left += '</div>';
    let right = '<div class="pg-right"><div class="pg-inner" style="width:' + width + 'px"><div class="pg-rhead">'; let wk = '', dr = '';
    for (let i = 0; i < nDays; i++) { const d = A.addDays(projStart, i), wd = d.getDay(); if (wd === 0) wk += '<div class="pg-week" style="left:' + (i * DAY_W) + 'px">' + A.fmtDate(d) + '</div>'; dr += '<div class="pg-day' + ((wd === 5 || wd === 6) ? ' we' : '') + '" style="left:' + (i * DAY_W) + 'px;width:' + DAY_W + 'px">' + (showDay ? A.DAY_LETTERS[wd] : '') + '</div>'; }
    right += '<div class="pg-weekrow">' + wk + '</div><div class="pg-dayrow">' + dr + '</div></div><div class="pg-body"><div class="pg-cols">';
    for (let i = 0; i < nDays; i++) { const wd = A.addDays(projStart, i).getDay(); right += '<div class="pg-col' + ((wd === 5 || wd === 6) ? ' we' : '') + '" style="left:' + (i * DAY_W) + 'px;width:' + DAY_W + 'px"></div>'; }
    const ti = A.dayDiff(projStart, T); if (ti >= 0 && ti <= nDays) right += '<div class="pg-today" style="left:' + (ti * DAY_W + DAY_W / 2) + 'px"></div>';
    right += '</div>';
    tasks.forEach(t => {
      const l = A.dayDiff(projStart, t.start) * DAY_W, w = Math.max(DAY_W, A.dayDiff(t.start, t.end) * DAY_W); const attrs = t.level === 0 ? ' data-parent="' + t.key + '"' : ' data-group="' + t.key + '"';
      right += '<div class="pg-rrow"' + attrs + '>';
      if (t.level === 0) right += '<div class="pg-sum" style="left:' + l + 'px;width:' + w + 'px" data-tip="' + attr(t.name + ' · ' + A.fmtDate(t.start) + ' – ' + A.fmtDate(t.end)) + '"></div>';
      else if (t.milestone) right += '<div class="pg-mile' + (t.phase === 'review' ? ' review' : '') + '" style="left:' + (t.phase === 'review' ? l + DAY_W / 2 : l + w) + 'px" data-tip="' + attr(t.name + ' · ' + A.fmtDate(t.start)) + '"></div>';
      else right += '<div class="pg-bar ' + t.phase + '" style="left:' + l + 'px;width:' + w + 'px" data-tip="' + attr(t.name + ' · ' + A.fmtDate(t.start) + ' – ' + A.fmtDate(t.end)) + '"></div>';
      right += '</div>';
    });
    right += '</div></div></div>'; el.innerHTML = left + right; el.querySelector('.pg-right').scrollLeft = 0;
  }
  function toggleGroup(key) { const parents = document.querySelectorAll('[data-parent="' + key + '"]'), children = document.querySelectorAll('[data-group="' + key + '"]'); const c = parents[0].classList.toggle('collapsed'); parents.forEach(x => x.classList.toggle('collapsed', c)); children.forEach(x => x.classList.toggle('hidden', c)); }


  // ============================================================
  //  OUR COST (admins & managers only — never sent to the client)
  //  One company price list (settings/prices) + a short list of materials per project (p.costs).
  // ============================================================
  const COST_CATS = ['Wood & boards', 'Hinges', 'Slides', 'Screws & fittings', 'Lights', 'Poles & rails', 'Handles', 'Other'];
  const PRICE_SEED = [['Wood & boards', 'Melamine board 18mm', 'sheet'], ['Wood & boards', 'MDF 18mm', 'sheet'], ['Wood & boards', 'Plywood 18mm', 'sheet'], ['Wood & boards', 'Edge banding', 'm'],
    ['Hinges', 'Soft-close hinge', 'pc'], ['Slides', 'Soft-close drawer slide', 'pair'], ['Screws & fittings', 'Screws', 'box'], ['Screws & fittings', 'Connectors', 'pc'],
    ['Lights', 'LED strip', 'm'], ['Lights', 'LED driver', 'pc'], ['Poles & rails', 'Hanging pole', 'm'], ['Handles', 'Handle', 'pc']];
  let PRICES = null, pricesLoading = false, PL = null;
  const num = v => parseFloat(String(v == null ? '' : v).replace(',', '.')) || 0;
  const n3 = v => (Number(v) || 0).toLocaleString('en-KW', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const costsOf = p => p.costs || (p.costs = []);
  const costTotal = p => costsOf(p).reduce((s, c) => s + num(c.qty) * num(c.cost), 0);
  const priceByName = n => (PRICES || []).find(x => x.name.trim().toLowerCase() === String(n || '').trim().toLowerCase());
  function loadPrices() {
    if (PRICES || pricesLoading) return; pricesLoading = true;
    A.col('settings').doc('prices').get().then(s => { PRICES = s.exists && Array.isArray(s.data().items) ? s.data().items : PRICE_SEED.map(r => ({ id: 'm' + A.uid(), cat: r[0], name: r[1], unit: r[2], cost: '' })); })
      .catch(e => { PRICES = []; A.dlog('prices', e.code || e.message); })
      .then(() => { pricesLoading = false; if (D.tab === 'quote' && project()) refresh(); });
  }
  function costRow(c, i) {
    const known = priceByName(c.name), canSave = !known && String(c.name || '').trim() && num(c.cost) > 0;
    return '<div class="c-row" data-i="' + i + '"><input type="text" class="c-name" list="priceNames" value="' + attr(c.name || '') + '" placeholder="Material" onchange="app.V.cName(' + i + ',this.value)" oninput="app.V.cSet(' + i + ',\'name\',this.value)"/>' +
      '<label class="c-f"><span>Qty</span><input type="text" inputmode="decimal" class="c-qty" value="' + attr(c.qty == null ? '' : c.qty) + '" oninput="app.V.cSet(' + i + ',\'qty\',this.value)"/></label>' +
      '<label class="c-f"><span>Unit</span><input type="text" class="c-unit" value="' + attr(c.unit || '') + '" oninput="app.V.cSet(' + i + ',\'unit\',this.value)"/></label>' +
      '<label class="c-f"><span>Cost each</span><input type="text" inputmode="decimal" class="c-cost" value="' + attr(c.cost == null ? '' : c.cost) + '" placeholder="0.000" oninput="app.V.cSet(' + i + ',\'cost\',this.value)"/></label>' +
      '<div class="c-f c-tot"><span>Total</span><b class="c-line">0.000</b></div><div class="q-del c-del" onclick="app.V.cRemove(' + i + ')" title="Remove">&times;</div>' +
      '<div class="c-save' + (canSave ? '' : ' hidden') + '"><span class="link" onclick="app.V.cKeep(' + i + ')">Save to price list</span></div></div>';
  }
  // costs belong to a quotation line (c.item = that line's id); anything else is a general cost for the whole job
  const itemId = it => it.id || (it.id = 'i' + A.uid());
  const itemIds = p => ((p.quote && p.quote.items) || []).map(itemId);
  const costIdx = (p, id) => { const ids = itemIds(p); return costsOf(p).map((c, i) => i).filter(i => id ? costsOf(p)[i].item === id : !ids.includes(costsOf(p)[i].item)); };
  const costSum = (p, idx) => idx.reduce((s, i) => s + num(costsOf(p)[i].qty) * num(costsOf(p)[i].cost), 0);
  const C_HEAD = '<div class="c-thead"><div>Material</div><div>Qty</div><div>Unit</div><div>Cost each</div><div>Total</div><div></div></div>';
  const openCost = {};
  function itemCost(p, it, i, locked) {      // the team-only strip under one quotation line
    const id = itemId(it), idx = costIdx(p, id), open = !!openCost[id];
    return '<div class="q-cost' + (open ? ' open' : '') + '" data-item="' + id + '"><div class="qc-bar"><span class="qc-tog" onclick="app.V.cToggle(\'' + id + '\')"><span class="qc-arrow">' + (open ? '▾' : '▸') + '</span> ' + (idx.length ? 'Our cost <b class="qc-c">0.000</b>' : '+ Add our cost') + '</span>' +
      '<span class="qc-fig' + (idx.length ? '' : ' hidden') + '">Profit <b class="qc-p">—</b></span>' +
      '<label class="qc-fig qc-m' + (idx.length ? '' : ' hidden') + '">Margin <input type="text" inputmode="decimal" class="qc-mi" onchange="app.V.qMargin(' + i + ',this.value)"' + (locked ? ' readonly' : '') + ' title="Type the margin you want and the price is set for you"/>%</label></div>' +
      (open ? '<div class="qc-rows">' + (idx.length ? C_HEAD : '') + idx.map(k => costRow(costsOf(p)[k], k)).join('') + '<div class="q-add" onclick="app.V.cAdd(\'' + id + '\')">+ Add material</div></div>' : '') + '</div>';
  }
  function costCard(p) {
    loadPrices();
    const idx = costIdx(p, null);
    return '<div class="np-card c-card"><div class="c-head"><div><div class="np-step" style="font-size:14px;">General costs</div><div class="small">Costs for the whole job, not one item — transport, shared hardware. Team only.</div></div><button class="btn-secondary c-pl" onclick="app.V.priceList()">Price list</button></div>' +
      '<datalist id="priceNames">' + (PRICES || []).filter(x => x.name).map(x => '<option value="' + attr(x.name) + '">').join('') + '</datalist>' +
      (idx.length ? C_HEAD : '') +
      '<div id="cRows">' + idx.map(k => costRow(costsOf(p)[k], k)).join('') + '</div>' +
      '<div class="q-add" onclick="app.V.cAdd()">+ Add material</div>' +
      // General costs have no price of their own: the items without a cost of their own pay for them, and this margin sets those items' prices.
      '<div class="qc-bar gc-bar' + (idx.length ? '' : ' hidden') + '"><span>General cost <b id="gcCost">0.000</b></span><span class="qc-fig">Covered by <b id="gcPays">—</b></span><span class="qc-fig">Profit <b id="gcProfit">—</b></span>' +
      '<label class="qc-fig qc-m">Margin <input type="text" inputmode="decimal" class="qc-mi" id="gcMargin" onchange="app.V.gMargin(this.value)"' + (p.quote && p.quote.status === 'accepted' ? ' readonly' : '') + ' title="Type the margin you want and the prices of the items without their own cost are set for you"/>%</label></div>' +
      '<div class="small gc-note' + (idx.length ? '' : ' hidden') + '">This margin sets the prices of the items that have no cost of their own. Items with their own cost keep their own margin.</div></div>';
  }
  const freeItems = p => (p.quote.items || []).map((it, i) => i).filter(i => !costIdx(p, itemId(p.quote.items[i])).length);
  function gMargin(v) {                     // "I want 40% on the general costs" → sets the prices of the items that carry no cost of their own
    const p = project(), q = p.quote, gc = costSum(p, costIdx(p, null)), m = num(v), free = freeItems(p);
    if (gc <= 0) { A.toast('Add the general costs first'); return qCalc(); }
    if (!(m > 0 && m < 95)) { A.toast('Margin must be between 1 and 94%'); return qCalc(); }
    if (!free.length) { A.toast('Every item has its own cost. Add an item to carry these costs, or use the items\' own margins.', 5000); return qCalc(); }
    const target = gc / (1 - m / 100), now = free.reduce((t, i) => t + (num(q.items[i].qty) || 1) * num(q.items[i].price), 0), inputs = document.querySelectorAll('#qRows .q-price');
    free.forEach(i => { const it = q.items[i], qty = num(it.qty) || 1;
      it.price = Math.round((now > 0 ? num(it.price) * target / now : target / free.length / qty) * 1000) / 1000; if (inputs[i]) inputs[i].value = it.price; });
    qCalc(); costSaveSoon();
  }
  let costTimer = null;
  function costSaveSoon() { clearTimeout(costTimer); const p = project(); costTimer = setTimeout(() => { if (p) A.saveProject(p, { costs: costsOf(p), quote: p.quote }); }, 1200); }
  const cRowEl = i => document.querySelector('.c-row[data-i="' + i + '"]');
  function cSet(i, k, v) {
    const p = project(), c = costsOf(p)[i]; if (!c) return; c[k] = v; qCalc(); costSaveSoon();
    const row = cRowEl(i); if (row) row.querySelector('.c-save').classList.toggle('hidden', !(!priceByName(c.name) && String(c.name || '').trim() && num(c.cost) > 0));
  }
  function cName(i, v) {                    // picking a material from the price list fills its unit and cost
    const p = project(), c = costsOf(p)[i], m = priceByName(v); if (!c) return; c.name = v;
    if (m) { c.unit = m.unit || c.unit || ''; if (m.cost !== '' && m.cost != null) c.cost = m.cost; if (c.qty === '' || c.qty == null) c.qty = 1; refresh(); const r = cRowEl(i), q = r && r.querySelector('.c-qty'); if (q) { q.focus(); q.select(); } }
    costSaveSoon();
  }
  function cAdd(id) { const p = project(); costsOf(p).push({ name: '', qty: 1, unit: '', cost: '', item: id || '' }); if (id) openCost[id] = true; refresh(); const r = cRowEl(costsOf(p).length - 1); if (r) r.querySelector('.c-name').focus(); }
  function cRemove(i) { costsOf(project()).splice(i, 1); refresh(); costSaveSoon(); }
  function cToggle(id) { const p = project(); openCost[id] = !openCost[id]; if (openCost[id] && !costIdx(p, id).length) return cAdd(id); refresh(); }
  function qMargin(i, v) {                  // "I want 40%" → sets the unit price from this line's cost
    const p = project(), it = p.quote.items[i]; if (!it) return; const cost = costSum(p, costIdx(p, itemId(it))), m = num(v), qty = num(it.qty) || 1;
    if (cost <= 0) { A.toast('Add this item\'s cost first'); return qCalc(); }
    if (!(m > 0 && m < 95)) { A.toast('Margin must be between 1 and 94%'); return qCalc(); }
    it.price = Math.round(cost / (1 - m / 100) / qty * 1000) / 1000;
    const inp = document.querySelectorAll('#qRows .q-price')[i]; if (inp) inp.value = it.price; qCalc(); costSaveSoon();
  }
  function cKeep(i) {
    const c = costsOf(project())[i]; if (!c || !PRICES) return;
    PRICES.push({ id: 'm' + A.uid(), cat: 'Other', name: String(c.name).trim(), unit: c.unit || '', cost: c.cost });
    A.bg(A.col('settings').doc('prices').set({ items: PRICES, updatedAt: A.nowISO(), updatedBy: S.me.email }), 'price list'); A.toast('Saved to the price list'); refresh();
  }
  // ---- price list: every material and what it costs us, edited in one place ----
  function priceList() {
    if (!PRICES) { A.toast('Loading the price list…'); loadPrices(); return; }
    PL = PRICES.map(x => Object.assign({}, x)); drawPriceList();
  }
  function drawPriceList() {
    const body = COST_CATS.map(cat => { const rows = PL.map((x, i) => [x, i]).filter(r => (COST_CATS.includes(r[0].cat) ? r[0].cat : 'Other') === cat);
      return '<div class="pl-cat"><div class="pl-cat-name">' + esc(cat) + '</div>' + rows.map(r => '<div class="pl-row"><input type="text" class="pl-name" value="' + attr(r[0].name || '') + '" placeholder="Material" oninput="app.V.plSet(' + r[1] + ',\'name\',this.value)"/><input type="text" class="pl-unit" value="' + attr(r[0].unit || '') + '" placeholder="unit" oninput="app.V.plSet(' + r[1] + ',\'unit\',this.value)"/><input type="text" inputmode="decimal" class="pl-cost" value="' + attr(r[0].cost == null ? '' : r[0].cost) + '" placeholder="0.000" oninput="app.V.plSet(' + r[1] + ',\'cost\',this.value)"/><div class="q-del" onclick="app.V.plDel(' + r[1] + ')" title="Remove">&times;</div></div>').join('') +
        '<div class="q-add pl-add" onclick="app.V.plAdd(\'' + cat.replace(/'/g, '') + '\')">+ Add</div></div>'; }).join('');
    A.openModal('<div class="drawer-head"><div class="member-name">Price list <span class="small">our cost in KWD</span></div></div><div class="drawer-body pl-body"><div class="pl-row pl-head"><div>Material</div><div>Unit</div><div>Cost</div><div></div></div>' + body + '</div>' +
      '<div class="drawer-foot"><button class="btn-secondary" onclick="app.closeModal()">Cancel</button><button class="btn-primary" id="plSave" onclick="app.V.plSave()">Save</button></div>');
  }
  const plSet = (i, k, v) => { if (PL[i]) PL[i][k] = v; };
  function plAdd(cat) { PL.push({ id: 'm' + A.uid(), cat, name: '', unit: 'pc', cost: '' }); const y = document.querySelector('.pl-body').scrollTop; drawPriceList(); document.querySelector('.pl-body').scrollTop = y; const c = [...document.querySelectorAll('.pl-cat')][COST_CATS.indexOf(cat)], ins = c && c.querySelectorAll('.pl-name'); if (ins && ins.length) ins[ins.length - 1].focus(); }
  function plDel(i) { PL.splice(i, 1); const y = document.querySelector('.pl-body').scrollTop; drawPriceList(); document.querySelector('.pl-body').scrollTop = y; }
  async function plSave() {
    const items = PL.filter(x => String(x.name || '').trim()).map(x => ({ id: x.id || 'm' + A.uid(), cat: COST_CATS.includes(x.cat) ? x.cat : 'Other', name: String(x.name).trim(), unit: String(x.unit || '').trim(), cost: x.cost === '' || x.cost == null ? '' : num(x.cost) }));
    try { await A.col('settings').doc('prices').set({ items, updatedAt: A.nowISO(), updatedBy: S.me.email }); PRICES = items; A.closeModal(); A.toast('Price list saved'); if (D.tab === 'quote') refresh(); }
    catch (e) { A.toast('Could not save the price list — check your connection'); A.dlog('prices', e.code || e.message); }
  }
  function useListPrices() {                // refresh this project's costs from the current price list
    const p = project(); let n = 0; costsOf(p).forEach(c => { const m = priceByName(c.name); if (m && m.cost !== '' && num(m.cost) !== num(c.cost)) { c.cost = m.cost; n++; } });
    A.toast(n ? n + (n === 1 ? ' cost' : ' costs') + ' updated from the price list' : 'Already matches the price list'); if (n) { refresh(); costSaveSoon(); }
  }

  // ============================================================
  //  QUOTATION (admins & managers)
  // ============================================================
  function newQuote(p) {
    const yr = new Date().getFullYear(); const n = S.projects.reduce((t, x) => t + (x.quote ? 1 : 0) + (x.quotes || []).filter(b => b.quote).length, 0) + 1;
    return { number: (A.CFG.companyName || 'RUF') + '-Q-' + yr + '-' + String(n).padStart(3, '0'), version: 1, status: 'draft', validUntil: A.iso(A.addDays(A.today(), 7)), duration: '6 weeks from deposit',
      items: (p.products || []).map(x => ({ desc: x, qty: 1, unit: 'unit', price: '' })).concat([{ desc: 'Delivery & installation', qty: 1, unit: 'lot', price: '' }]),
      discount: 0, depositPct: 50, balanceTerms: 'On installation', included: 'Site measurement, 2D & 3D design, materials as specified, fabrication, delivery and installation.', warranty: '', warrantyElec: '', excluded: 'Electrical work, painting of surrounding walls, removal of existing furniture unless listed above.', note: '', history: [], sentAt: null };
  }
  // ---- several quotations on one project ----
  // The quotation being worked on lives in p.quote / p.costs / p.invoice / p.payments, as before. The others wait in p.quotes,
  // each with its own costs, invoice and payments, and swap in when chosen. So every screen keeps working on "the" quotation.
  const curId = p => p.qid || 'q1';
  const bundleOf = p => ({ id: curId(p), label: p.qlabel || '', quote: p.quote || null, costs: p.costs || [], invoice: p.invoice || null, payments: p.payments || [] });
  const allQuotes = p => [Object.assign(bundleOf(p), { active: true })].concat(p.quotes || []).filter(b => b.quote).sort((a, b) => String(a.quote.number).localeCompare(String(b.quote.number)));
  function activate(p, id) {                // swaps another quotation in; returns what to save
    const others = p.quotes || [], k = others.findIndex(b => b.id === id); if (k < 0) return null;
    const t = others[k]; others[k] = bundleOf(p);
    p.quotes = others; p.qid = t.id; p.qlabel = t.label || ''; p.quote = t.quote; p.costs = t.costs || []; p.invoice = t.invoice || null; p.payments = t.payments || [];
    return { quotes: p.quotes, qid: p.qid, qlabel: p.qlabel, quote: p.quote, costs: p.costs, invoice: p.invoice, payments: p.payments };
  }
  const Q_WORD = { draft: 'draft', sent: 'sent', accepted: 'accepted', changes: 'changes asked' };
  function quoteBar(p, canAdd) {
    const all = allQuotes(p); if (all.length < 2 && !canAdd) return '';
    return '<div class="qs-bar">' + (all.length > 1 ? all.map(b => '<button class="chip' + (b.active ? ' active' : '') + '"' + (b.active ? '' : ' onclick="app.V.quoteSwitch(\'' + b.id + '\')"') + '>' + esc(b.label || b.quote.number) + ' <span class="qs-st">· ' + (Q_WORD[b.quote.status] || b.quote.status) + '</span></button>').join('') : '') +
      (canAdd ? '<button class="chip qs-add" onclick="app.V.quoteAddMenu()">+ Another quotation</button>' + (all.length > 1 && p.quote.status === 'draft' ? '<span class="link qs-del" onclick="app.V.quoteRemove()">Delete this draft</span>' : '') : '') + '</div>';
  }
  async function quoteSwitch(id) { const p = project(); clearTimeout(costTimer); const patch = activate(p, id); if (!patch) return; await A.saveProject(p, patch); refresh(); }
  function quoteAddMenu() {
    A.openModal('<div class="drawer-head"><div class="member-name">Another quotation</div></div><div class="drawer-body"><div style="font-size:13.5px;color:var(--muted);line-height:1.5;">Each quotation has its own number, prices, costs, invoice and payments, and the client answers each one separately. Copy this one to offer an option of the same job, or start blank for a separate job or extra work.</div></div>' +
      '<div class="drawer-foot"><button class="btn-secondary" onclick="app.closeModal()">Cancel</button><button class="btn-secondary" onclick="app.V.quoteAdd(true)">Copy this one</button><button class="btn-primary" onclick="app.V.quoteAdd(false)">Start blank</button></div>');
  }
  async function quoteAdd(copy) {
    const p = project(); clearTimeout(costTimer); A.closeModal();
    const old = bundleOf(p), nq = newQuote(p);
    if (copy && old.quote) { const c = JSON.parse(JSON.stringify(old.quote)); ['items', 'discount', 'depositPct', 'balanceTerms', 'included', 'excluded', 'warranty', 'warrantyElec', 'duration', 'note', 'terms'].forEach(k => { if (c[k] !== undefined) nq[k] = c[k]; }); }
    p.quotes = (p.quotes || []).concat([old]); p.qid = 'q' + A.uid(); p.qlabel = ''; p.quote = nq; p.costs = copy ? JSON.parse(JSON.stringify(old.costs)) : []; p.invoice = null; p.payments = [];
    await A.saveProject(p, { quotes: p.quotes, qid: p.qid, qlabel: p.qlabel, quote: p.quote, costs: p.costs, invoice: null, payments: [] });
    refresh(); A.toast('New quotation ' + nq.number); const el = $('qLabel'); if (el) el.focus();
  }
  function quoteRemove() {
    const p = project(); if (!p.quote || p.quote.status !== 'draft' || !(p.quotes || []).length) return;
    A.confirmBox('Delete this draft quotation?', p.quote.number + ' and its costs will be removed. The other quotations stay.', 'Delete', async () => {
      clearTimeout(costTimer); const gone = curId(p), patch = activate(p, p.quotes[0].id); p.quotes = p.quotes.filter(b => b.id !== gone); patch.quotes = p.quotes;
      await A.saveProject(p, patch); refresh(); A.toast('Draft deleted');
    }, true);
  }
  function quoteLabel(v) { const p = project(); p.qlabel = String(v || '').trim().slice(0, 60); A.saveProject(p, { qlabel: p.qlabel }); if (p.quote && p.quote.status !== 'draft') syncPortal(p); refresh(); }
  function tabQuote() {
    const p = project(); if (!p.quote) { p.quote = newQuote(p); }
    const q = p.quote; const locked = q.status === 'accepted';
    const st = { draft: ['draft', 'Draft'], sent: ['sent', 'Sent · waiting for client'], accepted: ['accepted', 'Accepted by client'], changes: ['sent', 'Client requested changes'] }[q.status] || ['draft', q.status];
    let html = '<div class="q-layout"><div class="q-main">' + quoteBar(p, true) + '<div class="q-head"><div><div class="q-title">Quotation <span>' + esc(q.number) + '</span></div><div class="q-sub">Version ' + q.version + ' · ' + (q.sentAt ? 'Sent ' + A.fmtLong(q.sentAt.slice(0, 10)) : 'Not sent') + '</div></div><span class="q-status ' + st[0] + '">' + st[1] + '</span></div>';
    html += '<div class="np-card"><div class="np-step" style="font-size:14px;margin-bottom:14px;">Details</div><div class="fld-row"><div class="fld"><label>Client</label><input type="text" value="' + attr(p.client) + '" readonly/></div><div class="fld"><label>Project</label><input type="text" value="' + attr(A.V.productsOf(p)) + '" readonly/></div></div>' +
      '<div class="fld-row">' + A.dateField('qValid', 'Valid until', q.validUntil, { cb: 'app.V.qValid' }) + '<div class="fld"><label>Estimated duration</label><input type="text" value="' + attr(q.duration) + '" oninput="app.V.qSet(\'duration\',this.value)"/></div></div>' +
      '<div class="fld"><label>Name of this quotation <span class="small">optional · the client sees it</span></label><input type="text" id="qLabel" maxlength="60" placeholder="e.g. Option A – oak, Kitchen, Extra shelves" value="' + attr(p.qlabel || '') + '" onchange="app.V.quoteLabel(this.value)"/></div></div>';
    html += '<div class="np-card"><div class="np-step" style="font-size:14px;margin-bottom:14px;">Items</div><div class="q-table"><div class="q-thead"><div>Description</div><div>Qty</div><div>Unit</div><div>Unit price (KWD)</div><div>Total</div><div></div></div><div id="qRows">' +
      q.items.map((it, i) => '<div class="q-row"><input type="text" class="q-desc" value="' + attr(it.desc) + '" placeholder="Describe the item" oninput="app.V.qItem(' + i + ',\'desc\',this.value)"' + (locked ? ' readonly' : '') + '/><input type="text" class="q-qty" value="' + attr(it.qty) + '" oninput="app.V.qItem(' + i + ',\'qty\',this.value)"' + (locked ? ' readonly' : '') + '/><input type="text" class="q-unit" value="' + attr(it.unit) + '" oninput="app.V.qItem(' + i + ',\'unit\',this.value)"' + (locked ? ' readonly' : '') + '/><input type="text" class="q-price" value="' + attr(it.price) + '" placeholder="0.000" oninput="app.V.qItem(' + i + ',\'price\',this.value)"' + (locked ? ' readonly' : '') + '/><div class="q-line-total">0.000</div>' + (locked ? '<div></div>' : '<div class="q-del" onclick="app.V.qRemove(' + i + ')" title="Remove">&times;</div>') + '</div>' + itemCost(p, it, i, locked)).join('') + '</div></div>' + (locked ? '' : '<div class="q-add" onclick="app.V.qAdd()">+ Add item</div>') + '</div>';
    html += costCard(p);
    html += '<div class="np-card"><div class="np-step" style="font-size:14px;margin-bottom:14px;">Terms &amp; notes</div><div class="fld-row"><div class="fld"><label>Deposit on approval</label><select onchange="app.V.qSet(\'depositPct\',parseInt(this.value,10)); app.V.qCalc()">' + [30, 40, 50, 60, 70].map(v => '<option value="' + v + '"' + (q.depositPct === v ? ' selected' : '') + '>' + v + '%</option>').join('') + '</select></div>' +
      '<div class="fld"><label>Balance</label><select onchange="app.V.qSet(\'balanceTerms\',this.value)">' + ['On installation', 'Before delivery', '50% before delivery, 50% on handover'].map(v => '<option' + (q.balanceTerms === v ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></div></div>' +
      '<div class="fld-row"><div class="fld"><label>Warranty <span class="small">choose every time</span></label><select id="qWarranty" onchange="app.V.qSet(\'warranty\',this.value)">' + [['', 'Choose…'], ['6 months', '6 months'], ['1 year', '1 year'], ['2 years', '2 years'], ['3 years', '3 years'], ['5 years', '5 years'], ['10 years', '10 years']].map(v => '<option value="' + v[0] + '"' + ((q.warranty || '') === v[0] ? ' selected' : '') + '>' + v[1] + '</option>').join('') + '</select></div>' +
      '<div class="fld"><label>Electrical items warranty</label><select id="qWarrantyElec" onchange="app.V.qSet(\'warrantyElec\',this.value)">' + [['', 'Choose…'], ['none', 'No electrical items'], ['3 months', '3 months'], ['6 months', '6 months'], ['1 year', '1 year'], ['2 years', '2 years']].map(v => '<option value="' + v[0] + '"' + ((q.warrantyElec || '') === v[0] ? ' selected' : '') + '>' + v[1] + '</option>').join('') + '</select></div></div>' +
      '<div class="fld"><label>Included</label><textarea rows="2" oninput="app.V.qSet(\'included\',this.value)">' + esc(q.included) + '</textarea></div><div class="fld"><label>Not included</label><textarea rows="2" oninput="app.V.qSet(\'excluded\',this.value)">' + esc(q.excluded) + '</textarea></div>' +
      '<div class="fld"><label>Note to client (optional)</label><textarea rows="2" placeholder="A short personal message that appears at the top of the quotation" oninput="app.V.qSet(\'note\',this.value)">' + esc(q.note || '') + '</textarea></div>' +
      '<div class="fld"><label>Terms &amp; conditions <span class="small">one per line</span></label><textarea rows="7" id="qTerms" oninput="app.V.qSet(\'terms\',this.value)">' + esc(q.terms != null ? q.terms : window.RUFDocs.defaultTerms(q.depositPct).join('\n')) + '</textarea><div class="fld-hint">The standard terms print in English and Arabic. If you change them here, your wording prints exactly as typed. The two warranty lines are added after the terms automatically. <span class="link" onclick="app.V.qSet(\'terms\',null); app.V.refresh()">Use the standard terms</span></div></div></div>';
    html += '<div class="np-card"><div class="np-step" style="font-size:14px;margin-bottom:14px;">History</div><div class="timeline" style="border:none;padding:0;">' + ((q.history || []).length ? q.history.map(h => '<div class="tl-item"><div class="tl-dot ' + (h.by === 'client' ? 'wait' : 'done') + '"></div><div class="tl-body"><div class="tl-text">' + esc(h.text) + '</div><div class="tl-meta">' + (h.by === 'client' ? 'Client' : A.firstName(h.by)) + ' · ' + A.fmtLong(h.at.slice(0, 10)) + '</div></div></div>').join('') : '<div class="small" style="padding:6px 0;">Nothing sent yet.</div>') + '</div></div></div>';
    html += '<div class="q-side"><div class="np-summary-card"><div class="ip-head">Summary</div><div class="np-sum-row"><span>Subtotal</span><span id="qSubtotal">—</span></div><div class="np-sum-row"><span>Discount</span><span class="q-disc"><input type="text" id="qDiscount" value="' + attr(q.discount || 0) + '" oninput="app.V.qSet(\'discount\',this.value); app.V.qCalc()"' + (locked ? ' readonly' : '') + '/> KWD</span></div><div class="np-sum-row q-total"><span>Total</span><span id="qTotal">—</span></div><div class="np-sum-row"><span>Deposit (<span id="qDepPct">' + q.depositPct + '</span>%)</span><span id="qDepositAmt">—</span></div><div class="np-sum-row"><span>Balance</span><span id="qBalance">—</span></div></div>' +
      '<div class="np-summary-card c-sum"><div class="ip-head">Profit <span class="small">team only</span></div><div class="np-sum-row"><span>Client pays</span><span id="cPays">—</span></div><div class="np-sum-row"><span>Our cost</span><span id="cCost">—</span></div><div class="np-sum-row q-total"><span>Profit</span><span id="cProfit">—</span></div><div class="np-sum-row"><span>Margin</span><span id="cMargin">—</span></div></div>' +
      '<div class="np-summary-card"><div class="ip-head">Send to client</div><div class="small" style="margin-bottom:10px;line-height:1.5;">Sending publishes it to the client\'s portal link. They can accept or ask for changes there, and you\'ll see it under Activity.</div>' +
      (locked ? '<div class="small">Accepted — to change anything, create a new version.</div>' : '') + '</div>' +
      (locked ? '<button class="btn-primary np-create" onclick="app.V.qNewVersion()">New version</button>' : '<button class="btn-primary np-create" onclick="app.V.qSend()">' + (q.status === 'draft' ? 'Send quotation' : 'Re-send (new version)') + '</button>') +
      '<button class="btn-secondary np-cancel" onclick="app.V.qPrint()">Preview / PDF</button>' + (locked ? '' : '<button class="btn-secondary np-cancel" onclick="app.V.qSave()">Save draft</button>') + '</div></div>';
    return html;
  }
  const qSet = (k, v) => { project().quote[k] = v; };
  const qValid = v => { project().quote.validUntil = v; };
  const qItem = (i, k, v) => { project().quote.items[i][k] = v; qCalc(); };
  const qAdd = () => { project().quote.items.push({ desc: '', qty: 1, unit: 'unit', price: '' }); refresh(); setTimeout(() => { const r = document.querySelectorAll('#qRows .q-desc'); if (r.length) r[r.length - 1].focus(); }, 50); };
  const qRemove = i => { project().quote.items.splice(i, 1); refresh(); };
  function qTotals(q) { let sub = 0; q.items.forEach(it => { sub += (parseFloat(it.qty) || 0) * (parseFloat(it.price) || 0); }); const disc = parseFloat(q.discount) || 0; const total = Math.max(0, sub - disc); return { sub, disc, total, deposit: total * (q.depositPct || 0) / 100 }; }
  function qCalc() {
    const p = project(); if (!p || !p.quote || !$('qSubtotal')) return; const q = p.quote; const t = qTotals(q);
    document.querySelectorAll('#qRows .q-row').forEach((row, i) => { const it = q.items[i]; row.querySelector('.q-line-total').textContent = ((parseFloat(it.qty) || 0) * (parseFloat(it.price) || 0)).toLocaleString('en-KW', { minimumFractionDigits: 3, maximumFractionDigits: 3 }); });
    const cost = costTotal(p), profit = t.total - cost;
    document.querySelectorAll('.c-row[data-i]').forEach(row => { const c = costsOf(p)[+row.dataset.i]; if (c) row.querySelector('.c-line').textContent = n3(num(c.qty) * num(c.cost)); });
    q.items.forEach(it => { const el = document.querySelector('.q-cost[data-item="' + itemId(it) + '"]'); if (!el) return; const c = costSum(p, costIdx(p, it.id)), line = num(it.qty) * num(it.price), pr = line - c;
      const ce = el.querySelector('.qc-c'); if (ce) ce.textContent = n3(c); const pe = el.querySelector('.qc-p'); pe.textContent = line > 0 && c > 0 ? n3(pr) : '—'; pe.className = 'qc-p' + (pr < 0 ? ' c-neg' : '');
      const mi = el.querySelector('.qc-mi'); if (document.activeElement !== mi) mi.value = line > 0 && c > 0 ? Math.round(pr / line * 100) : ''; });
    if ($('gcCost')) { const gc = costSum(p, costIdx(p, null)), pays = freeItems(p).reduce((s, i) => s + num(q.items[i].qty) * num(q.items[i].price), 0), gp = pays - gc, mi = $('gcMargin');
      $('gcCost').textContent = n3(gc); $('gcPays').textContent = pays > 0 ? n3(pays) : '—'; $('gcProfit').textContent = pays > 0 && gc > 0 ? n3(gp) : '—'; $('gcProfit').className = gp < 0 && pays > 0 ? 'c-neg' : '';
      if (document.activeElement !== mi) mi.value = pays > 0 && gc > 0 ? Math.round(gp / pays * 100) : ''; }
    if ($('cCost')) { $('cPays').textContent = A.kwd(t.total); $('cCost').textContent = A.kwd(cost); $('cProfit').textContent = (t.total || cost) ? A.kwd(profit) : '—'; $('cProfit').className = profit < 0 ? 'c-neg' : ''; $('cMargin').textContent = t.total > 0 && cost > 0 ? Math.round(profit / t.total * 100) + '%' : '—'; }
    $('qSubtotal').textContent = A.kwd(t.sub); $('qTotal').textContent = A.kwd(t.total); $('qDepPct').textContent = q.depositPct; $('qDepositAmt').textContent = A.kwd(t.deposit); $('qBalance').textContent = A.kwd(t.total - t.deposit);
  }
  async function qSave(silent) { const p = project(); clearTimeout(costTimer); await A.saveProject(p, { quote: p.quote, costs: costsOf(p) }); if (!silent) A.toast('Quotation saved'); }
  async function qSend() {
    const p = project(), q = p.quote;
    if (!q.warranty || !q.warrantyElec) { A.toast('Choose the warranty and the electrical warranty first'); const e = document.getElementById(q.warranty ? 'qWarrantyElec' : 'qWarranty'); if (e) { e.scrollIntoView({ block: 'center' }); e.focus(); } return; }
    if (q.status !== 'draft') q.version += 1;
    q.status = 'sent'; q.sentAt = A.nowISO();
    (q.history = q.history || []).unshift({ text: 'Version ' + q.version + ' — sent to client', by: S.me.email, at: q.sentAt });
    await A.saveProject(p, { quote: q, waiting: 'Waiting on quotation decision', waitingSince: p.waitingSince || A.nowISO() });
    await A.logActivity(p, 'Quotation v' + q.version + ' sent to client — total ' + A.kwd(qTotals(q).total), 'checklist');
    clientNote(p, 'Quotation ' + q.number + ' (version ' + q.version + ') is ready for your review', 'todo');
    await syncPortal(p);
    shareLinkModal('Quotation sent', 'Send this link to ' + p.client + '. They can review the quotation and accept it or request changes.');
    refresh();
  }
  async function qNewVersion() { const p = project(); p.quote.status = 'draft'; p.quote.version += 1; await qSave(true); refresh(); }
  function qPrint() {                       // same sheet design as the invoice; never includes our costs
    const p = project(), q = p.quote, t = qTotals(q);
    const d = { client: p.client, address: p.address || '', phone: p.phone || '', project: A.V.productsOf(p) + (p.description ? ' — ' + p.description : ''),
      quote: { number: q.number, version: q.version, date: q.sentAt || A.iso(A.today()), validUntil: q.validUntil, duration: q.duration, depositPct: q.depositPct, balanceTerms: q.balanceTerms, included: q.included, excluded: q.excluded, note: q.note || '', terms: q.terms == null ? null : q.terms, warranty: q.warranty || '', warrantyElec: q.warrantyElec || '' },
      items: q.items.map(it => ({ desc: it.desc, qty: it.qty, unit: it.unit, price: it.price })), totals: { sub: t.sub, disc: t.disc, total: t.total, deposit: t.deposit } };
    if (!window.RUFDocs.open(window.RUFDocs.quotation(d))) A.toast('Allow pop-ups for this site to open the document');
  }

  // ============================================================
  //  SETTINGS (admins & managers)
  // ============================================================
  function tabSettings() {
    const p = project(); const team = S.members.filter(m => m.active !== false);
    const link = portalLink(p);
    return '<div class="np-layout"><div class="np-form">' +
      '<div class="np-card"><div class="np-step" style="font-size:14px;">Client</div><div class="fld-row"><div class="fld"><label>Client name</label><input type="text" id="stClient" value="' + attr(p.client) + '"/></div><div class="fld"><label>WhatsApp number</label><input type="text" id="stPhone" value="' + attr(p.phone || '') + '"/></div></div>' +
      '<div class="fld-row"><div class="fld"><label>Email</label><input type="text" id="stEmail" value="' + attr(p.email || '') + '"/></div><div class="fld"><label>Site address</label><input type="text" id="stAddress" value="' + attr(p.address || '') + '"/></div></div></div>' +
      '<div class="np-card"><div class="np-step" style="font-size:14px;">Project</div><div class="fld"><label>Items</label>' + A.tglRow('stProducts', [...new Set([...S.settings.products, ...(p.products || [])])], p.products || []) + '</div>' +
      '<div class="fld"><label>Materials</label>' + A.tglRow('stMaterials', [...new Set([...S.settings.materials, ...(p.materials || [])])], p.materials || []) + '</div>' +
      '<div class="fld"><label>Short description</label><input type="text" id="stDescr" value="' + attr(p.description || '') + '"/></div><div class="fld"><label>Notes for the team</label><textarea id="stNotes" rows="3">' + esc(p.notes || '') + '</textarea></div></div>' +
      '<div class="np-card"><div class="np-step" style="font-size:14px;">Team &amp; dates</div><div class="fld"><label>Assigned to</label><div class="check-list two-col" id="stTeam">' + team.map(m => '<label class="chk"><input type="checkbox" data-email="' + attr(m.email) + '"' + ((p.assigned || []).includes(m.email) ? ' checked' : '') + '/><span>' + esc(m.name) + ' — ' + esc(m.job || A.cap(m.role)) + '</span></label>').join('') + '</div></div>' +
      '<div class="fld-row">' + A.dateField('stStart', 'Start date', p.start) + A.dateField('stEnd', 'Target handover', p.handover, { minFrom: 'stStart' }) + '</div></div>' +
      '<div class="np-card"><div class="np-step" style="font-size:14px;">Client portal link</div><div class="small" style="line-height:1.5;">Send this link to the client on WhatsApp. It shows their project stage, shared files, the checklist, and the quotation — no login needed.</div>' +
      '<div class="add-row"><input type="text" value="' + attr(link) + '" readonly onclick="this.select()"/><button class="btn-secondary" onclick="navigator.clipboard.writeText(\'' + attr(link) + '\'); app.toast(\'Link copied\')">Copy</button><a class="btn-secondary" href="https://wa.me/' + attr((p.phone || '').replace(/[^\d]/g, '')) + '?text=' + encodeURIComponent('Hello ' + p.client + ', here is your ' + (A.CFG.companyName || 'RUF') + ' project page: ' + link) + '" target="_blank" rel="noopener" style="text-decoration:none;">WhatsApp</a></div>' +
      '<div class="fld-hint">Generate a new link if the old one was shared with the wrong person. <span class="link" onclick="app.V.newPortalLink()">Generate new link</span></div></div>' +
      (A.isAdmin() ? '<div class="np-card"><div class="np-step" style="font-size:14px;">Danger zone</div><div style="display:flex;gap:8px;">' + (p.status === 'done' ? '<button class="btn-secondary" onclick="app.V.reopenProject()">Reopen project</button>' : '') + '<button class="btn-secondary danger" onclick="app.V.deleteProject()">Delete project</button></div></div>' : '') +
      '</div><div class="np-side"><button class="btn-primary np-create" onclick="app.V.saveSettings()">Save changes</button><button class="btn-secondary np-cancel" onclick="location.hash=\'#/project/' + p.id + '\'">Back to files</button></div></div>';
  }
  async function saveSettings() {
    const p = project();
    const patch = { client: $('stClient').value.trim() || p.client, phone: $('stPhone').value.trim(), email: $('stEmail').value.trim(), address: $('stAddress').value.trim(), products: A.tglValues('stProducts'), materials: A.tglValues('stMaterials'), description: $('stDescr').value.trim(), notes: $('stNotes').value.trim(), assigned: [...document.querySelectorAll('#stTeam input:checked')].map(i => i.dataset.email), start: $('stStart').dataset.iso || p.start, handover: $('stEnd').dataset.iso || '' };
    const newly = patch.assigned.filter(e => !(p.assigned || []).includes(e) && e !== S.me.email);
    await A.saveProject(p, patch); await A.logActivity(p, 'Project details updated', 'info');
    if (newly.length) await A.notify(newly, 'You were assigned to ' + p.client, p.id, 'assigned');
    await syncPortal(p); A.toast('Saved'); refresh();
  }
  async function newPortalLink() { const p = project(), old = p.portalToken; await A.saveProject(p, { portalToken: A.linkCode() }); if (old && old !== p.portalToken) A.bg(A.col('portal').doc(old).delete(), 'old client link'); await syncPortal(p); refresh(); A.toast('New link generated'); }
  function deleteProject() { const p = project(); A.confirmBox('Delete ' + p.client + '?', 'The project, its files and history will be permanently deleted.', 'Delete', async () => { for (const x of D.files) { try { await A.storage().ref(x.path).delete(); } catch (e) { } } await A.col('projects').doc(p.id).delete(); S.projects = S.projects.filter(x => x.id !== p.id); A.syncBoard(); D.project = null; location.hash = '#/projects'; A.toast('Deleted'); }, true); }
  async function reopenProject() { const p = project(); await A.saveProject(p, { status: 'active', stage: 3, completedAt: null }); await A.logActivity(p, 'Project reopened', 'stage'); refresh(); }

  // ============================================================
  //  CLIENT PORTAL SYNC
  // ============================================================
  function portalLink(p) {
    const base = A.publicUrl().replace(/index\.html$/, ''), root = base + (base.endsWith('/') ? '' : '/'), t = String(p.portalToken || '');
    // name in front, code behind: projects.ruf-partners.com/dala-al-shaya-k7f2p9x3qm (the code alone decides which page opens)
    if (/^[a-z0-9]+$/i.test(t) && /^https?:$/.test(location.protocol)) return root + (A.linkName(p.client) || A.linkName((p.products || [])[0]) || 'project') + '-' + t;
    return root + 'client.html?t=' + encodeURIComponent(t);
  }
  function syncPortal(p) {
    if (!p.portalToken) return Promise.resolve();
    const pqOf = x => x && x.status !== 'draft' ? { number: x.number, version: x.version, status: x.status, validUntil: x.validUntil, duration: x.duration, items: x.items, discount: x.discount, depositPct: x.depositPct, balanceTerms: x.balanceTerms, included: x.included, excluded: x.excluded, note: x.note || '', terms: x.terms == null ? null : x.terms, warranty: x.warranty || '', warrantyElec: x.warrantyElec || '', totals: qTotals(x) } : null;
    const q = pqOf(p.quote), sentAll = allQuotes(p).filter(b => b.quote.status !== 'draft').map(b => ({ id: b.id, label: b.label || '', quote: pqOf(b.quote), invoice: portalInvoice(Object.assign({}, p, { quote: b.quote, costs: b.costs, invoice: b.invoice, payments: b.payments })) }));
    const snap = {
      projectId: p.id, company: A.CFG.companyName || 'RUF', client: p.client, products: p.products || [], description: p.description || '', stage: p.status === 'done' ? 4 : (p.stage || 0), status: p.status,
      files: (D.project && D.project.id === p.id ? D.files : []).filter(f => f.shared).map(f => ({ id: f.id, name: f.name, title: title(f), url: f.url, thumbUrl: f.thumbUrl || null, folder: pathLabel(p, f.folderId) || '', status: f.status || null, isElevation: rootOf(p, f.folderId) === '2d' })),
      checklist: p.checklist && p.checklist.sentAt ? { sections: p.checklist.sections, options: p.checklist.options || A.CHECKLIST_OPTIONS, deadline: p.checklist.deadline, clientConfirmedAt: p.checklist.clientConfirmedAt, teamConfirmedAt: p.checklist.teamConfirmedAt } : null,
      quote: q, invoice: portalInvoice(p), quotes: sentAll.length > 1 ? sentAll : null, updatedAt: A.nowISO(),
      start: p.start || null, handover: p.handover || null, phases: p.phases || null,
      log: (p.clientLog || []).slice().reverse(),
      changeRequests: (p.changeRequests || []).map(c => ({ id: c.id, at: c.at, item: c.item, text: c.text, status: c.status, decidedAt: c.decidedAt || null, reply: c.reply || '' })),
    };
    return A.bg(A.col('portal').doc(p.portalToken).set(snap), 'client portal');
  }
  function shareLinkModal(title, text) {
    const p = project(), link = portalLink(p);
    A.openModal('<div class="drawer-head"><div class="member-name">' + esc(title) + '</div></div><div class="drawer-body"><div style="font-size:13.5px;color:var(--muted);line-height:1.5;margin-bottom:12px;">' + esc(text) + '</div>' +
      '<div class="add-row"><input type="text" value="' + attr(link) + '" readonly onclick="this.select()"/><button class="btn-secondary" onclick="navigator.clipboard.writeText(\'' + attr(link) + '\'); app.toast(\'Link copied\')">Copy</button></div></div>' +
      '<div class="drawer-foot"><button class="btn-secondary" onclick="app.closeModal()">Close</button><a class="btn-primary" style="text-decoration:none;" href="https://wa.me/' + attr((p.phone || '').replace(/[^\d]/g, '')) + '?text=' + encodeURIComponent('Hello ' + p.client + ', please open your ' + (A.CFG.companyName || 'RUF') + ' project page: ' + link) + '" target="_blank" rel="noopener">Open in WhatsApp</a></div>');
  }

  // ============================================================
  //  INVOICE & PAYMENTS (admins & managers) — filled in from the quotation
  // ============================================================
  const PAY_LABEL = { unpaid: 'Unpaid', partial: 'Partially paid', paid: 'Fully paid' };
  const PAY_METHODS = ['KNET', 'Payment link', 'Cash', 'Bank transfer', 'Cheque'];
  function payTotals(p) {
    const total = p.quote ? qTotals(p.quote).total : 0; let paid = 0;
    (p.payments || []).forEach(x => { paid += parseFloat(x.amount) || 0; });
    const remaining = Math.max(0, total - paid);
    return { total, paid, remaining, pct: total > 0 ? Math.min(100, paid / total * 100) : 0, status: paid <= 0 ? 'unpaid' : remaining < 0.0005 ? 'paid' : 'partial' };
  }
  function newInvoice() {
    const n = S.projects.filter(x => x.invoice).length + 1;
    return { number: (A.CFG.companyName || 'RUF') + '-INV-' + new Date().getFullYear() + '-' + String(n).padStart(3, '0'), date: A.iso(A.today()), status: 'draft', sentAt: null, note: '' };
  }
  // everything the printed sheets and the client page need — prices only, never our costs
  function docData(p) {
    const q = p.quote;
    return { client: p.client, address: p.address || '', phone: p.phone || '', project: A.V.productsOf(p), today: A.iso(A.today()),
      invoice: { number: p.invoice.number, date: p.invoice.date, delivery: p.invoice.delivery || '', note: p.invoice.note || '' }, quoteNumber: q.number,
      items: q.items.map(it => ({ desc: it.desc, qty: it.qty, unit: it.unit, price: it.price })), totals: qTotals(q),
      payments: (p.payments || []).filter(x => parseFloat(x.amount) > 0).map(x => ({ date: x.date || '', amount: parseFloat(x.amount) || 0, method: x.method || '', note: x.note || '' })), pay: payTotals(p) };
  }
  const portalInvoice = p => (p.invoice && p.invoice.status === 'sent' && p.quote) ? docData(p) : null;
  function tabInvoice() {
    const p = project();
    if (!p.quote || !qTotals(p.quote).total) return '<div class="empty">Fill in the quotation first. The invoice and the payment request are made from it. <span class="link" onclick="location.hash=\'#/project/' + p.id + '/quote\'">Open quotation</span></div>';
    if (!p.invoice) p.invoice = newInvoice(); if (!Array.isArray(p.payments)) p.payments = [];
    const inv = p.invoice, q = p.quote, t = qTotals(q), sent = inv.status === 'sent';
    let html = '<div class="q-layout"><div class="q-main">' + quoteBar(p, false) + '<div class="q-head"><div><div class="q-title">Invoice <span>' + esc(inv.number) + '</span></div><div class="q-sub">From quotation ' + esc(q.number) + ' · ' + (sent ? 'Sent to client ' + A.fmtLong(inv.sentAt.slice(0, 10)) : 'Only the team can see it') + '</div></div><span class="q-status ' + (sent ? 'accepted' : 'draft') + '">' + (sent ? 'Sent to client' : 'Draft') + '</span></div>';
    html += '<div class="np-card"><div class="np-step" style="font-size:14px;margin-bottom:14px;">Details</div><div class="fld-row"><div class="fld"><label>Invoice number</label><input type="text" value="' + attr(inv.number) + '" oninput="app.V.iSet(\'number\',this.value)"/></div>' +
      '<div class="fld"><label>Invoice date</label><input type="date" value="' + attr(inv.date || '') + '" onchange="app.V.iSet(\'date\',this.value)"/></div>' +
      '<div class="fld"><label>Delivery date</label><input type="date" id="iDelivery" value="' + attr(inv.delivery || '') + '" onchange="app.V.iSet(\'delivery\',this.value)"/></div></div>' +
      '<div class="fld"><label>Note on the invoice (optional)</label><textarea rows="2" placeholder="e.g. Payment by KNET link or bank transfer" oninput="app.V.iSet(\'note\',this.value)">' + esc(inv.note || '') + '</textarea></div></div>';
    html += '<div class="np-card"><div class="np-step" style="font-size:14px;margin-bottom:6px;">Items</div><div class="small" style="margin-bottom:10px;">Taken from the quotation. To change them, <span class="link" onclick="location.hash=\'#/project/' + p.id + '/quote\'">edit the quotation</span>.</div>' +
      q.items.map(it => '<div class="inv-item"><div><div class="inv-desc">' + esc(it.desc || '—') + '</div><div class="small">' + esc(it.qty) + ' ' + esc(it.unit) + ' × ' + n3(it.price) + '</div></div><b>' + n3((parseFloat(it.qty) || 0) * (parseFloat(it.price) || 0)) + '</b></div>').join('') +
      (t.disc ? '<div class="inv-item"><div class="inv-desc">Discount</div><b>− ' + n3(t.disc) + '</b></div>' : '') + '<div class="inv-item total"><div class="inv-desc">Total</div><b>' + A.kwd(t.total) + '</b></div></div>';
    html += '<div class="np-card"><div class="np-step" style="font-size:14px;margin-bottom:6px;">Payments received</div><div class="small" style="margin-bottom:10px;">Add each payment when it arrives. The remaining balance updates by itself.</div><div id="pRows">' +
      p.payments.map((x, i) => '<div class="pay-row"><input type="date" class="pay-date" value="' + attr(x.date || '') + '" onchange="app.V.pSet(' + i + ',\'date\',this.value)"/><input type="text" inputmode="decimal" class="pay-amt" value="' + attr(x.amount) + '" placeholder="Amount (KWD)" oninput="app.V.pSet(' + i + ',\'amount\',this.value)"/>' +
        '<select class="pay-method" onchange="app.V.pSet(' + i + ',\'method\',this.value)">' + PAY_METHODS.map(m => '<option' + (x.method === m ? ' selected' : '') + '>' + m + '</option>').join('') + '</select>' +
        '<input type="text" class="pay-note" value="' + attr(x.note || '') + '" placeholder="' + (i === 0 ? 'Deposit' : 'Payment ' + (i + 1)) + '" oninput="app.V.pSet(' + i + ',\'note\',this.value)"/><div class="q-del" onclick="app.V.pRemove(' + i + ')" title="Remove">&times;</div></div>').join('') +
      '</div>' + (p.payments.length ? '' : '<div class="small" style="padding:4px 2px 8px;">No payments yet.</div>') + '<div class="q-add" onclick="app.V.pAdd()">+ Add payment</div></div></div>';
    html += '<div class="q-side"><div class="np-summary-card"><div class="ip-head">Payment statement</div><div class="np-sum-row"><span>Contract total</span><span id="iTotal">—</span></div><div class="np-sum-row"><span>Total paid</span><span id="iPaid">—</span></div><div class="np-sum-row"><span>Paid</span><span id="iPct">—</span></div><div class="np-sum-row q-total"><span>Remaining</span><span id="iRemaining">—</span></div>' +
      '<div class="pay-bar"><i id="iBar"></i></div><div style="margin-top:10px;"><span class="pay-pill" id="iStatus"></span></div></div>' +
      '<div class="np-summary-card"><div class="ip-head">Send to client</div><div class="small" style="line-height:1.5;">' + (sent ? 'The client sees the invoice and the payment request on their page. Save after any change and their copy updates.' : 'Check it here first. When it is final, send it: the invoice and the payment request appear on the client\'s page.') + '</div></div>' +
      '<button class="btn-primary np-create" onclick="app.V.iSend()">' + (sent ? 'Save and update client copy' : 'Send to client') + '</button>' +
      '<button class="btn-secondary np-cancel" onclick="app.V.iPrint(\'invoice\')">Invoice · Preview / PDF</button><button class="btn-secondary np-cancel" onclick="app.V.iPrint(\'statement\')">Payment request · Preview / PDF</button>' +
      (sent ? '<div class="small" style="text-align:center;margin-top:4px;"><span class="link" onclick="app.V.iUnsend()">Hide from client</span></div>' : '<button class="btn-secondary np-cancel" onclick="app.V.iSave()">Save draft</button>') + '</div></div>';
    return html;
  }
  function iCalc() {
    const p = project(); if (!p || !$('iTotal')) return; const y = payTotals(p);
    $('iTotal').textContent = A.kwd(y.total); $('iPaid').textContent = A.kwd(y.paid); $('iPct').textContent = (Math.round(y.pct * 10) / 10) + '%'; $('iRemaining').textContent = A.kwd(y.remaining);
    $('iBar').style.width = Math.round(y.pct) + '%'; const s = $('iStatus'); s.textContent = PAY_LABEL[y.status]; s.className = 'pay-pill ' + y.status;
  }
  const iSet = (k, v) => { project().invoice[k] = v; };
  const pSet = (i, k, v) => { project().payments[i][k] = v; iCalc(); };
  const pAdd = () => { const p = project(); p.payments.push({ id: 'pay' + A.uid(), date: A.iso(A.today()), amount: '', method: PAY_METHODS[0], note: '' }); refresh(); setTimeout(() => { const r = document.querySelectorAll('#pRows .pay-amt'); if (r.length) r[r.length - 1].focus(); }, 50); };
  const pRemove = i => { project().payments.splice(i, 1); refresh(); };
  async function iSave(silent) {
    const p = project();
    await A.saveProject(p, { invoice: p.invoice, payments: p.payments });
    if (p.invoice.status === 'sent') await syncPortal(p);
    if (!silent) A.toast('Saved');
  }
  async function iSend() {
    const p = project(), inv = p.invoice, first = inv.status !== 'sent', y = payTotals(p);
    if (!String(inv.number || '').trim()) { A.toast('Add an invoice number first'); return; }
    const before = inv.sentPaid || 0;
    inv.status = 'sent'; if (first) inv.sentAt = A.nowISO(); inv.sentPaid = y.paid;
    if (first) clientNote(p, 'Invoice ' + inv.number + ' and your payment request are ready', 'invoice');
    else if (y.paid > before + 0.0005) clientNote(p, 'Payment received: ' + A.kwd(y.paid - before) + '. Remaining: ' + A.kwd(y.remaining), 'invoice');
    await A.saveProject(p, { invoice: inv, payments: p.payments });
    await syncPortal(p);
    if (first) {
      await A.logActivity(p, 'Invoice ' + inv.number + ' sent to client. Total ' + A.kwd(y.total) + ', remaining ' + A.kwd(y.remaining), 'checklist');
      shareLinkModal('Invoice sent', 'Send this link to ' + p.client + '. They can open the invoice and see what is paid and what remains.');
    } else A.toast('Saved. The client copy is updated.');
    refresh();
  }
  async function iUnsend() {
    const p = project(); p.invoice.status = 'draft';
    await A.saveProject(p, { invoice: p.invoice }); await syncPortal(p);
    await A.logActivity(p, 'Invoice ' + p.invoice.number + ' hidden from the client', 'info'); A.toast('Hidden from the client'); refresh();
  }
  function iPrint(kind) {
    const d = docData(project());
    if (!window.RUFDocs.open(kind === 'invoice' ? window.RUFDocs.invoice(d) : window.RUFDocs.statement(d))) A.toast('Allow pop-ups for this site to open the document');
  }

  Object.assign(A.V, { iSet, pSet, pAdd, pRemove, iSave, iSend, iUnsend, iPrint, iCalc });
  Object.assign(A.V, { cToggle, qMargin, gMargin, quoteSwitch, quoteAddMenu, quoteAdd, quoteRemove, quoteLabel, cSet, cName, cAdd, cRemove, cKeep, priceList, plSet, plAdd, plDel, plSave, useListPrices, startUpload, askApproval, cancelAsk, approveFile, changesModal, askChanges, renameModal, renameFile, gotoFile, approveFromNotif, openDetail, refresh, nextStage, waitingModal, setWaiting, openFolder, closeFolder, startNewFolder, cancelNewFolder, createFolder, deleteFolder, uploadFiles, deleteFile, setFileStatus, toggleShare, openFile, closeFile, addComment, deleteComment, publishFile, videoFailed, fvUpgrade, downloadFile, moveFileModal, moveFile,
    createChecklist, clEdit, clChoice, clAddSection, clRemoveSection, clDeadline, saveChecklist, sendChecklist, confirmChecklist, cancelChecklist, applyResponse, dismissResponse, decideChange, phaseChanged, toggleGroup, renderProjectGantt,
    qSet, qValid, qItem, qAdd, qRemove, qCalc, qSave, qSend, qNewVersion, qPrint, saveSettings, newPortalLink, deleteProject, reopenProject, syncPortal, portalLink });
})();
