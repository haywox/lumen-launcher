/* ==========================================================================
   Lumen Launcher — Minecraft Bedrock (Windows)
   ========================================================================== */
const BEDROCK_EDITIONS = {
  release: { name: 'Bedrock', full: 'Minecraft Bedrock', emoji: '🧊', desc: 'La version normale du jeu' },
  preview: { name: 'Preview', full: 'Minecraft Preview', emoji: '🧪', desc: 'La version bêta, avec les nouveautés en avance' },
};
const PACK_KINDS = {
  resources: { label: 'Pack de ressources', short: 'Ressources', emoji: '🎨' },
  behaviors: { label: 'Add-on (comportement)', short: 'Add-on', emoji: '🧩' },
  skins: { label: 'Pack de skins', short: 'Skins', emoji: '👕' },
  templates: { label: 'Modèle de monde', short: 'Modèle', emoji: '🗺️' },
};
const BEDROCK_EMOJIS = ['🧊', '🏝️', '🐉', '🏰', '🌋', '💎', '🌲', '🐝', '🦊', '🚀', '🎮', '🌊', '❄️', '🍄', '🔥', '🌙'];
const BEDROCK_SITES = [
  ['CurseForge', 'https://www.curseforge.com/minecraft-bedrock'],
  ['MCPEDL', 'https://mcpedl.com/'],
  ['Marketplace (dans le jeu)', 'https://www.minecraft.net/marketplace'],
];

Object.assign(state, { bedrock: [], bedrockStatus: null, bedrockId: null, bedrockTab: 'worlds', bedrockFilter: 'all' });

async function loadBedrock() {
  try {
    [state.bedrockStatus, state.bedrock] = await Promise.all([api.call('bedrock:status'), api.call('bedrock:list')]);
  } catch { state.bedrockStatus = { supported: false }; state.bedrock = []; }
}
const currentBedrock = () => state.bedrock.find(x => x.id === state.bedrockId);
const bedrockSession = () => (state.bedrockStatus && state.bedrockStatus.session) || null;
const bedrockBusy = id => { const s = bedrockSession(); return !!(s && (!id || s.id === id)); };
const sizeLabel = n => (n > 1024 ** 3 ? (n / 1024 ** 3).toFixed(1) + ' Go' : n > 1024 ** 2 ? Math.round(n / 1024 ** 2) + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' Ko');

api.on('bedrock', ev => {
  if (!state.bedrockStatus) return;
  state.bedrockStatus.session = ev.session;
  const inst = state.bedrock.find(x => x.id === ev.id);
  if (ev.event === 'started' && inst) toast(`${inst.name} est lancé`, 'Tes mondes et add-ons de cette instance sont chargés.', 'ok');
  if (ev.event === 'closed' && inst) toast('Partie terminée', `Les données de ${inst.name} sont rangées, ton Bedrock normal est revenu.`, 'ok');
  if (ev.event === 'error') toast('Problème Bedrock', ev.error, 'err');
  if (ev.event === 'closed' || ev.event === 'started') api.call('bedrock:list').then(l => { state.bedrock = l; refreshBedrock(); });
  refreshBedrock();
});

function refreshBedrock() {
  renderSidebar();
  if (state.view === 'bedrock') { renderToolbar(); renderView(); }
  if (state.view === 'bedrockInstance') renderBedrockHead();
}

async function playBedrock(id) {
  if (bedrockBusy()) return toast('Bedrock est déjà ouvert', 'Ferme le jeu pour changer d’instance.', 'err');
  state.bedrockStatus.session = { id, phase: 'starting' };
  refreshBedrock();
  try { await api.call('bedrock:play', id); } catch (e) {
    state.bedrockStatus.session = null;
    refreshBedrock();
    toast('Lancement impossible', e.message, 'err');
  }
}

function bedrockPlayLabel(id) {
  const s = bedrockSession();
  if (s && s.id === id) return s.phase === 'starting' ? 'Ouverture…' : s.phase === 'restoring' ? 'Rangement…' : 'En jeu';
  return 'Jouer';
}

/* ---------- Pas disponible ---------- */
function bedrockUnavailable(view) {
  const st = state.bedrockStatus || {};
  if (!st.supported) {
    view.innerHTML = `<div class="empty" style="padding-top:12vh"><div class="art">🧊</div><div class="t">Bedrock n’existe que sur Windows</div><div>Minecraft Bedrock n’a pas de version officielle pour ${api.platform === 'darwin' ? 'macOS' : 'Linux'}.<br>Tes instances Java, elles, marchent parfaitement ici.</div><button class="btn primary lg" id="bu-java">${icon('grid', 16)} Mes instances Java</button></div>`;
    $('#bu-java').addEventListener('click', () => go('library'));
    return true;
  }
  return false;
}

function bedrockInstallBanner() {
  const st = state.bedrockStatus || {};
  const e = st.editions || {};
  if (e.release && e.release.installed && e.release.ready) return '';
  if (e.preview && e.preview.ready && !(e.release && e.release.installed)) return '';
  const msg = e.release && e.release.installed
    ? 'Lance Minecraft Bedrock une fois depuis le menu Démarrer pour créer ton profil, puis reviens ici.'
    : st.legacyUwp
      ? 'Ta version de Bedrock est ancienne : mets-la à jour depuis le Microsoft Store ou l’app Xbox.'
      : 'Minecraft Bedrock n’est pas installé. Installe-le depuis le Microsoft Store ou l’app Xbox (il faut l’avoir acheté).';
  return `<div class="panel bedrock-banner">${icon('info', 18)}<div class="grow">${esc(msg)}</div><button class="btn sm" id="bb-store">Ouvrir le Store</button><button class="btn sm" id="bb-refresh">${icon('refresh', 13)} Vérifier</button></div>`;
}
function bindInstallBanner(view) {
  const s = $('#bb-store', view);
  if (s) s.addEventListener('click', () => api.call('shell:open', 'https://apps.microsoft.com/detail/9NBLGGH2JHXJ'));
  const r = $('#bb-refresh', view);
  if (r) r.addEventListener('click', async () => { await loadBedrock(); renderView(); });
}

/* ---------- Bibliothèque Bedrock ---------- */
function viewBedrock(view) {
  if (bedrockUnavailable(view)) return;
  const list = state.bedrock;
  if (!list.length) {
    view.innerHTML = `${bedrockInstallBanner()}<div class="empty" style="padding-top:9vh"><div class="art">🧊</div><div class="t">Tes instances Bedrock</div>
      <div>Chaque instance a ses propres mondes, add-ons, packs de textures et réglages.<br>Lumen lance ton Minecraft Bedrock avec l’instance choisie, puis remet tout en place.</div>
      <div style="display:flex;gap:10px;justify-content:center"><button class="btn primary lg" id="be-new">${icon('plus', 17)} Nouvelle instance Bedrock</button></div></div>`;
    $('#be-new').addEventListener('click', () => openBedrockCreator());
    bindInstallBanner(view);
    return;
  }
  const q = state.query.trim().toLowerCase();
  const shown = list.filter(i => (state.bedrockFilter === 'all' || (state.bedrockFilter === 'fav' ? i.favorite : i.edition === state.bedrockFilter)) && (!q || i.name.toLowerCase().includes(q)));
  const hero = !q && state.bedrockFilter === 'all' ? list[0] : null;
  let html = bedrockInstallBanner();
  if (hero) {
    const busy = bedrockBusy(hero.id);
    html += `<div class="hero bedrock" data-hero>
      <div class="bg" style="${instBg(hero)}"></div>
      <div class="big-emoji">${esc((hero.icon || {}).emoji || '🧊')}</div>
      <div class="inner">
        <div class="kicker">${hero.lastPlayed ? 'Reprendre' : 'Prêt à jouer'} · Bedrock</div>
        <div class="t">${esc(hero.name)}</div>
        <div class="s"><span>${esc(BEDROCK_EDITIONS[hero.edition].full)}</span>${hero.playTime ? `<span>·</span><span>${playtime(hero.playTime)} de jeu</span>` : ''}</div>
        <div class="actions"><button class="btn lg white" data-hero-play ${bedrockBusy() ? 'disabled' : ''}>${busy && bedrockSession().phase !== 'running' ? '<span class="spinner"></span>' : icon('play', 16)} ${bedrockPlayLabel(hero.id)}</button><button class="btn lg glass-w" data-hero-open>Détails</button></div>
      </div></div>`;
  }
  const editionsUsed = [...new Set(list.map(i => i.edition))];
  html += `<div class="chips">
    <button class="chip ${state.bedrockFilter === 'all' ? 'on' : ''}" data-bf="all">Toutes</button>
    <button class="chip ${state.bedrockFilter === 'fav' ? 'on' : ''}" data-bf="fav">${icon('star', 13)} Favoris</button>
    ${editionsUsed.length > 1 ? editionsUsed.map(e => `<button class="chip ${state.bedrockFilter === e ? 'on' : ''}" data-bf="${e}">${BEDROCK_EDITIONS[e].emoji} ${BEDROCK_EDITIONS[e].name}</button>`).join('') : ''}
  </div>`;
  if (!shown.length) html += `<div class="empty"><div class="art">🔍</div><div class="t">Aucun résultat</div></div>`;
  else html += `<div class="grid">${shown.map((i, n) => {
    const busy = bedrockBusy(i.id);
    return `<div class="inst-card ${busy ? 'running' : ''}" data-bid="${esc(i.id)}" style="animation-delay:${Math.min(n * 30, 400)}ms">
      ${i.favorite ? `<span class="fav">${icon('starFill', 16)}</span>` : ''}${busy ? '<span class="live">EN JEU</span>' : ''}
      <div class="art" style="${instBg(i)}"><span class="emoji">${esc((i.icon || {}).emoji || '🧊')}</span><button class="play-fab" data-play title="Jouer">${busy ? '<span class="spinner"></span>' : icon('play', 18)}</button></div>
      <div class="name">${esc(i.name)}</div>
      <div class="meta"><span class="badge bedrock">${BEDROCK_EDITIONS[i.edition].emoji} ${BEDROCK_EDITIONS[i.edition].name}</span><span>${i.lastPlayed ? 'joué ' + ago(i.lastPlayed) : 'jamais lancé'}</span></div>
    </div>`;
  }).join('')}</div>`;
  view.innerHTML = html;
  bindInstallBanner(view);
  if (hero) {
    $('[data-hero-play]', view).addEventListener('click', () => playBedrock(hero.id));
    $('[data-hero-open]', view).addEventListener('click', () => go('bedrockInstance', { bedrockId: hero.id }));
  }
  $$('[data-bf]', view).forEach(c => c.addEventListener('click', () => { state.bedrockFilter = c.dataset.bf; renderView(); }));
  $$('[data-bid]', view).forEach(card => {
    const id = card.dataset.bid;
    card.addEventListener('click', e => {
      if (e.target.closest('[data-play]')) { e.stopPropagation(); playBedrock(id); return; }
      go('bedrockInstance', { bedrockId: id });
    });
    card.addEventListener('contextmenu', e => { e.preventDefault(); bedrockMenu(state.bedrock.find(x => x.id === id), e.clientX, e.clientY); });
  });
}

function bedrockMenu(inst, x, y) {
  if (!inst) return;
  showMenu(x, y, [
    { label: 'Jouer', icon: 'play', action: () => playBedrock(inst.id) },
    { label: 'Ouvrir', icon: 'chevron', action: () => go('bedrockInstance', { bedrockId: inst.id }) },
    '-',
    { label: inst.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris', icon: 'star', action: () => updateBedrock(inst.id, { favorite: !inst.favorite }) },
    { label: 'Dupliquer', icon: 'copy', action: async () => { await api.call('bedrock:duplicate', inst.id); await loadBedrock(); refreshBedrock(); toast('Instance dupliquée', '', 'ok'); } },
    { label: 'Ouvrir le dossier', icon: 'folder', action: () => api.call('bedrock:openFolder', inst.id, 'user') },
    '-',
    { label: 'Supprimer', icon: 'trash', danger: true, action: () => deleteBedrock(inst) },
  ]);
}

async function updateBedrock(id, patch) {
  try {
    const next = await api.call('bedrock:update', id, patch);
    const i = state.bedrock.findIndex(x => x.id === id);
    if (i !== -1) state.bedrock[i] = next;
    refreshBedrock();
  } catch (e) { toast('Modification impossible', e.message, 'err'); }
}

async function deleteBedrock(inst) {
  const ok = await confirmDialog({ title: `Supprimer ${inst.name} ?`, message: 'Ses mondes et add-ons iront dans la corbeille. Ton Bedrock normal n’est pas touché.', ok: 'Supprimer', danger: true, emoji: '🗑️' });
  if (!ok) return;
  try { await api.call('bedrock:delete', inst.id); await loadBedrock(); go('bedrock'); toast('Instance supprimée', inst.name, 'ok'); } catch (e) { toast('Suppression impossible', e.message, 'err'); }
}

/* ---------- Création ---------- */
function openBedrockCreator() {
  const sel = { name: '', edition: 'release', copyFrom: 'empty', emoji: BEDROCK_EMOJIS[Math.floor(Math.random() * 8)], colors: GRADIENTS[3] };
  const others = state.bedrock;
  const s = openSheet({
    title: 'Nouvelle instance Bedrock', cls: 'wide',
    body: `<div class="creator">
      <div>
        <div class="icon-preview" id="bc-prev"></div>
        <div class="emoji-grid">${BEDROCK_EMOJIS.map(e => `<button data-e="${e}">${e}</button>`).join('')}</div>
        <div class="grad-grid">${GRADIENTS.map((g, i) => `<button data-g="${i}" style="background:linear-gradient(135deg,${g[0]},${g[1]})"></button>`).join('')}</div>
      </div>
      <div>
        <label class="field-label" style="margin-top:0">Nom</label><input class="input" id="bc-name" placeholder="Survie entre amis">
        <label class="field-label">Édition</label>
        <div class="loader-cards">${Object.entries(BEDROCK_EDITIONS).map(([k, e]) => `<button class="loader-card ${k === sel.edition ? 'on' : ''}" data-ed="${k}" title="${esc(e.desc)}"><span class="e">${e.emoji}</span>${e.name}</button>`).join('')}</div>
        <div class="small muted" id="bc-edesc" style="margin:8px 2px 0">${esc(BEDROCK_EDITIONS.release.desc)}</div>
        <label class="field-label">Pour commencer</label>
        <div class="choice-list">
          <label class="choice"><input type="radio" name="bc-from" value="empty" checked><div><div class="t">Instance vide</div><div class="s">Aucun monde ni add-on : tout neuf</div></div></label>
          <label class="choice"><input type="radio" name="bc-from" value="current"><div><div class="t">Copier mon Bedrock actuel</div><div class="s">Copie de tes mondes, packs et réglages actuels (l’original ne bouge pas)</div></div></label>
          ${others.length ? `<label class="choice"><input type="radio" name="bc-from" value="other"><div style="flex:1"><div class="t">Copier une autre instance</div><select class="input" id="bc-other" style="margin-top:6px">${others.map(o => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join('')}</select></div></label>` : ''}
        </div>
      </div></div>`,
    foot: `<button class="btn" data-close>Annuler</button><button class="btn primary" id="bc-ok">Créer l’instance</button>`,
  });
  const prev = s.$('#bc-prev');
  const drawPrev = () => { prev.style.background = `linear-gradient(135deg,${sel.colors[0]},${sel.colors[1]})`; prev.textContent = sel.emoji; };
  drawPrev();
  s.$$('[data-e]').forEach(b => { b.classList.toggle('on', b.dataset.e === sel.emoji); b.addEventListener('click', () => { sel.emoji = b.dataset.e; drawPrev(); s.$$('[data-e]').forEach(x => x.classList.toggle('on', x === b)); }); });
  s.$$('[data-g]').forEach(b => b.addEventListener('click', () => { sel.colors = GRADIENTS[b.dataset.g]; drawPrev(); s.$$('[data-g]').forEach(x => x.classList.toggle('on', x === b)); }));
  s.$$('[data-ed]').forEach(b => b.addEventListener('click', () => {
    sel.edition = b.dataset.ed;
    s.$$('[data-ed]').forEach(x => x.classList.toggle('on', x === b));
    s.$('#bc-edesc').textContent = BEDROCK_EDITIONS[sel.edition].desc;
  }));
  const nameEl = s.$('#bc-name');
  setTimeout(() => nameEl.focus(), 80);
  s.$('#bc-ok').addEventListener('click', async () => {
    const from = (s.$('input[name="bc-from"]:checked') || {}).value;
    const copyFrom = from === 'current' ? 'current' : from === 'other' ? s.$('#bc-other').value : null;
    const btn = s.$('#bc-ok');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner" style="border-top-color:#fff"></span> Création…';
    try {
      const inst = await api.call('bedrock:create', { name: nameEl.value.trim() || 'Mon monde Bedrock', edition: sel.edition, icon: { emoji: sel.emoji, colors: sel.colors }, copyFrom });
      s.close();
      await loadBedrock();
      go('bedrockInstance', { bedrockId: inst.id, bedrockTab: 'worlds' });
      toast('Instance créée', inst.name, 'ok');
    } catch (e) {
      btn.disabled = false;
      btn.textContent = 'Créer l’instance';
      toast('Création impossible', e.message, 'err');
    }
  });
}

/* ---------- Détail d'une instance ---------- */
function viewBedrockInstance(view) {
  if (bedrockUnavailable(view)) return;
  const inst = currentBedrock();
  if (!inst) return go('bedrock');
  const tabs = [['worlds', 'globe', 'Mondes'], ['addons', 'puzzle', 'Add-ons'], ['resources', 'paint', 'Packs de textures'], ['skins', 'person', 'Skins & modèles'], ['settings', 'sliders', 'Réglages']];
  if (!tabs.some(t => t[0] === state.bedrockTab)) state.bedrockTab = 'worlds';
  view.innerHTML = `<div id="bhead"></div>
    <div class="tabs-bar"><div class="segmented glassy lg">${tabs.map(([k, ic, l]) => `<button class="${state.bedrockTab === k ? 'on' : ''}" data-tab="${k}">${icon(ic, 14)} ${l}</button>`).join('')}</div></div>
    <div id="btab" class="fade-in"></div>`;
  renderBedrockHead();
  $$('[data-tab]', view).forEach(b => b.addEventListener('click', () => { state.bedrockTab = b.dataset.tab; viewBedrockInstance(view); }));
  renderBedrockTab();
}

function renderBedrockHead() {
  const el = $('#bhead');
  const inst = currentBedrock();
  if (!el || !inst) return;
  const busy = bedrockBusy(inst.id);
  el.innerHTML = `<div class="detail-head">
    <div class="ico" style="${instBg(inst)}" id="bico" title="Changer l’icône">${esc((inst.icon || {}).emoji || '🧊')}<div class="edit">Modifier</div></div>
    <div style="min-width:0">
      <div class="name selectable" contenteditable="true" spellcheck="false" id="b-name">${esc(inst.name)}</div>
      <div class="chips-line"><span class="badge">${BEDROCK_EDITIONS[inst.edition].emoji} ${esc(BEDROCK_EDITIONS[inst.edition].full)}</span><span class="badge">${inst.lastPlayed ? 'Joué ' + ago(inst.lastPlayed) : 'Jamais lancé'}</span>${inst.playTime ? `<span class="badge">${playtime(inst.playTime)} de jeu</span>` : ''}</div>
    </div>
    <div class="actions">
      <button class="icon-btn" id="bh-folder" title="Ouvrir le dossier">${icon('folder', 17)}</button>
      <button class="icon-btn" id="bh-more" title="Plus">${icon('ellipsis', 17)}</button>
      <button class="btn play-big green" id="bh-play" ${bedrockBusy() ? 'disabled' : ''}>${busy && bedrockSession().phase !== 'running' ? '<span class="spinner" style="border-top-color:#fff"></span>' : busy ? '<span class="run-dot" style="margin:0 2px 0 0"></span>' : icon('play', 17)} ${bedrockPlayLabel(inst.id)}</button>
    </div></div>`;
  const nameEl = $('#b-name');
  nameEl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); nameEl.blur(); } });
  nameEl.addEventListener('blur', () => { const v = nameEl.textContent.trim(); if (v && v !== inst.name) updateBedrock(inst.id, { name: v }); else nameEl.textContent = inst.name; });
  $('#bh-play').addEventListener('click', () => playBedrock(inst.id));
  $('#bh-folder').addEventListener('click', () => api.call('bedrock:openFolder', inst.id, 'user'));
  $('#bh-more').addEventListener('click', e => bedrockMenu(inst, e.clientX - 180, e.clientY + 14));
  $('#bico').addEventListener('click', () => openBedrockIcon(inst));
}

function openBedrockIcon(inst) {
  let emoji = (inst.icon || {}).emoji || '🧊';
  let colors = (inst.icon || {}).colors || GRADIENTS[3];
  openSheet({
    title: 'Icône de l’instance', cls: 'small',
    body: `<div class="icon-preview" id="ip" style="background:linear-gradient(135deg,${esc(colors[0])},${esc(colors[1])})">${esc(emoji)}</div>
      <div class="emoji-grid">${BEDROCK_EMOJIS.concat(EMOJIS.slice(0, 14)).map(e => `<button class="${e === emoji ? 'on' : ''}" data-e="${e}">${e}</button>`).join('')}</div>
      <div class="grad-grid">${GRADIENTS.map((g, i) => `<button data-g="${i}" style="background:linear-gradient(135deg,${g[0]},${g[1]})"></button>`).join('')}</div>`,
    foot: `<button class="btn" data-close>Annuler</button><button class="btn primary" id="ip-ok">Enregistrer</button>`,
    onMount: s => {
      const prev = s.$('#ip');
      s.$$('[data-e]').forEach(b => b.addEventListener('click', () => { emoji = b.dataset.e; prev.textContent = emoji; s.$$('[data-e]').forEach(y => y.classList.toggle('on', y === b)); }));
      s.$$('[data-g]').forEach(b => b.addEventListener('click', () => { colors = GRADIENTS[b.dataset.g]; prev.style.background = `linear-gradient(135deg,${colors[0]},${colors[1]})`; }));
      s.$('#ip-ok').addEventListener('click', async () => { await updateBedrock(inst.id, { icon: { emoji, colors } }); s.close(); });
    },
  });
}

function renderBedrockTab() {
  const el = $('#btab');
  const inst = currentBedrock();
  if (!el || !inst) return;
  const t = state.bedrockTab;
  if (t === 'worlds') return tabBedrockWorlds(el, inst);
  if (t === 'settings') return tabBedrockSettings(el, inst);
  return tabBedrockPacks(el, inst, { addons: ['behaviors'], resources: ['resources'], skins: ['skins', 'templates'] }[t]);
}

// Import par bouton ou glisser-déposer
async function bedrockImport(inst, files, reload) {
  try {
    const res = files ? await api.call('bedrock:importFiles', inst.id, files) : await api.call('bedrock:pickImport', inst.id);
    if (!res.length) return;
    const worlds = res.filter(r => r.type === 'world').length;
    const packs = res.length - worlds;
    toast('Import réussi', [packs ? `${packs} pack(s)` : '', worlds ? `${worlds} monde(s)` : ''].filter(Boolean).join(' et ') + ' ajouté(s)', 'ok');
    if (res.some(r => r.experimental)) toast('Add-on expérimental', 'Active « Fonctionnalités expérimentales » dans les réglages du monde, dans le jeu.', 'info');
    reload && reload();
  } catch (e) { toast('Import impossible', e.message, 'err'); }
}
function bindBedrockDrop(el, inst, reload) {
  el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('dropping'); });
  el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) el.classList.remove('dropping'); });
  el.addEventListener('drop', e => {
    e.preventDefault();
    el.classList.remove('dropping');
    const files = [...e.dataTransfer.files].map(f => api.pathForFile(f)).filter(p => p && /\.(mcpack|mcaddon|mcworld|mctemplate|zip)$/i.test(p));
    if (!files.length) return toast('Format non pris en charge', 'Dépose des fichiers .mcpack, .mcaddon, .mcworld ou .mctemplate', 'err');
    bedrockImport(inst, files, reload);
  });
}
function sitesButtons() {
  return `<button class="btn" data-sites>${icon('globe', 15)} Trouver en ligne</button>`;
}
function bindSites(el) {
  const b = $('[data-sites]', el);
  if (!b) return;
  b.addEventListener('click', () => {
    const r = b.getBoundingClientRect();
    showMenu(r.left, r.bottom + 6, [{ header: 'Télécharger des add-ons' }, ...BEDROCK_SITES.map(([n, u]) => ({ label: n, icon: 'link', action: () => api.call('shell:open', u) }))]);
  });
}

/* --- Mondes --- */
async function tabBedrockWorlds(el, inst) {
  el.innerHTML = '<div class="center"><span class="spinner"></span></div>';
  let worlds, packs;
  try { [worlds, packs] = await Promise.all([api.call('bedrock:worlds', inst.id), api.call('bedrock:packs', inst.id)]); } catch (e) { el.innerHTML = `<div class="panel empty">${esc(e.message)}</div>`; return; }
  const reload = () => tabBedrockWorlds(el, inst);
  el.innerHTML = `<div class="content-tools"><div class="muted small">${worlds.length} monde(s)</div><div style="flex:1"></div>
      <button class="btn" id="bw-import">${icon('import', 15)} Importer un monde (.mcworld)</button>
      <button class="icon-btn" id="bw-folder" title="Ouvrir le dossier">${icon('folder', 16)}</button></div>
    <div class="panel" style="position:relative" id="bw-drop"><div class="drop-hint">Dépose tes fichiers .mcworld ici</div>
    ${worlds.length ? `<div class="rows">${worlds.map(w => {
      const active = packs.filter(p => w.packs.includes(p.uuid));
      return `<div class="row" data-w="${esc(w.folder)}">
        <div class="ico world-ico">${w.iconUrl ? `<img src="${safeImg(w.iconUrl)}">` : '🌍'}</div>
        <div class="grow"><div class="t">${esc(w.name)}</div><div class="s">Joué ${ago(w.lastPlayed)} · ${sizeLabel(w.size)}${active.length ? ' · ' + active.map(p => esc(p.name)).join(', ') : ''}</div></div>
        <div class="acts" style="opacity:1"><button class="btn sm" data-packs>${icon('puzzle', 13)} Add-ons</button><button class="icon-btn plain sm" data-exp title="Exporter en .mcworld">${icon('export', 15)}</button><button class="icon-btn plain sm" data-del title="Supprimer">${icon('trash', 15)}</button></div>
      </div>`;
    }).join('')}</div>` : `<div class="empty"><div class="art">🌍</div><div class="t">Aucun monde</div><div>Crée un monde dans le jeu, ou importe un fichier .mcworld.</div></div>`}</div>`;
  $('#bw-import').addEventListener('click', () => bedrockImport(inst, null, reload));
  $('#bw-folder').addEventListener('click', () => api.call('bedrock:openFolder', inst.id, 'user'));
  bindBedrockDrop($('#bw-drop'), inst, reload);
  $$('[data-w]', el).forEach(r => {
    const w = worlds.find(x => x.folder === r.dataset.w);
    $('[data-packs]', r).addEventListener('click', () => openWorldPacks(inst, w, packs, reload));
    $('[data-exp]', r).addEventListener('click', async () => { try { await api.call('bedrock:exportWorld', inst.id, w.folder, w.name); } catch (e) { toast('Export impossible', e.message, 'err'); } });
    $('[data-del]', r).addEventListener('click', async () => {
      if (!(await confirmDialog({ title: `Supprimer ${w.name} ?`, message: 'Le monde ira dans la corbeille.', ok: 'Supprimer', danger: true, emoji: '🗑️' }))) return;
      try { await api.call('bedrock:deleteWorld', inst.id, w.folder); reload(); } catch (e) { toast('Suppression impossible', e.message, 'err'); }
    });
  });
}

// Choisir les add-ons et packs actifs dans un monde
function openWorldPacks(inst, world, packs, onDone) {
  const usable = packs.filter(p => p.kind === 'behaviors' || p.kind === 'resources');
  const on = new Set(world.packs);
  openSheet({
    title: `Add-ons de « ${world.name} »`,
    body: usable.length ? `<div class="small muted" style="margin-bottom:10px">Coche les add-ons et packs à activer dans ce monde. Les add-ons marqués « expérimental » demandent d’activer les fonctionnalités expérimentales dans les réglages du monde, dans le jeu.</div>
      <div class="rows">${usable.map(p => `<label class="row" style="cursor:pointer">
        <div class="ico">${p.iconUrl ? `<img src="${safeImg(p.iconUrl)}">` : PACK_KINDS[p.kind].emoji}</div>
        <div class="grow"><div class="t">${esc(p.name)} ${p.experimental ? '<span class="upd-badge">EXPÉRIMENTAL</span>' : ''}</div><div class="s">${PACK_KINDS[p.kind].label} · v${esc(p.versionLabel)}</div></div>
        <span class="switch"><input type="checkbox" data-u="${esc(p.uuid)}" ${on.has(p.uuid) ? 'checked' : ''}><span></span></span></label>`).join('')}</div>`
      : `<div class="empty"><div class="art">🧩</div><div class="t">Aucun add-on dans cette instance</div><div>Ajoute des add-ons dans l’onglet Add-ons.</div></div>`,
    foot: `<button class="btn primary" data-close>Terminé</button>`,
    onMount: s => {
      s.$$('[data-u]').forEach(cb => cb.addEventListener('change', async () => {
        try { await api.call('bedrock:setWorldPack', inst.id, world.folder, cb.dataset.u, cb.checked); } catch (e) { cb.checked = !cb.checked; toast('Erreur', e.message, 'err'); }
      }));
    },
    onClose: () => onDone && onDone(),
  });
}

/* --- Add-ons / packs --- */
async function tabBedrockPacks(el, inst, kinds) {
  const main = kinds[0];
  const isRes = main === 'resources';
  const reload = () => tabBedrockPacks(el, inst, kinds);
  el.innerHTML = '<div class="center"><span class="spinner"></span></div>';
  let packs;
  try { packs = (await api.call('bedrock:packs', inst.id)).filter(p => kinds.includes(p.kind)); } catch (e) { el.innerHTML = `<div class="panel empty">${esc(e.message)}</div>`; return; }
  const what = { behaviors: 'add-ons', resources: 'packs de textures', skins: 'skins et modèles de monde' }[main];
  el.innerHTML = `<div class="content-tools">
      <label class="search">${icon('search', 15)}<input id="bp-q" placeholder="Filtrer"></label>
      <div style="flex:1"></div>
      ${sitesButtons()}
      <button class="icon-btn" id="bp-folder" title="Ouvrir le dossier">${icon('folder', 16)}</button>
      <button class="btn primary" id="bp-add">${icon('plus', 15)} Ajouter un fichier</button>
    </div>
    <div class="panel" style="position:relative" id="bp-drop"><div class="drop-hint">Dépose tes .mcpack, .mcaddon ou .mctemplate ici</div><div class="rows" id="bp-rows"></div></div>`;
  bindSites(el);
  $('#bp-add').addEventListener('click', () => bedrockImport(inst, null, reload));
  $('#bp-folder').addEventListener('click', () => api.call('bedrock:openFolder', inst.id, main === 'templates' ? 'user' : 'shared'));
  bindBedrockDrop($('#bp-drop'), inst, reload);
  const q = $('#bp-q');
  const draw = () => {
    const rows = $('#bp-rows');
    const f = q.value.trim().toLowerCase();
    const list = packs.filter(p => !f || p.name.toLowerCase().includes(f) || p.description.toLowerCase().includes(f));
    if (!packs.length) {
      rows.innerHTML = `<div class="empty"><div class="art">${PACK_KINDS[main].emoji}</div><div class="t">Aucun élément pour l’instant</div><div>Télécharge des ${what} (fichiers .mcpack ou .mcaddon) puis glisse-les ici.<br>Un .mcaddon peut contenir à la fois des add-ons, des textures et des mondes : Lumen range tout au bon endroit.</div></div>`;
      return;
    }
    rows.innerHTML = `<div class="small muted" style="padding:6px 10px 8px">${packs.length} élément(s)${isRes ? ` · ${packs.filter(p => p.global).length} actif(s) partout` : ''}${main === 'behaviors' ? ' · active-les monde par monde dans l’onglet Mondes' : ''}</div>` + list.map(p => `
      <div class="row" data-folder="${esc(p.folder)}">
        <div class="ico">${p.iconUrl ? `<img src="${safeImg(p.iconUrl)}">` : PACK_KINDS[p.kind].emoji}</div>
        <div class="grow"><div class="t">${esc(p.name)} ${p.experimental ? '<span class="upd-badge">EXPÉRIMENTAL</span>' : ''}${p.dev ? '<span class="badge" style="margin-left:6px">dev</span>' : ''}</div><div class="s">${PACK_KINDS[p.kind].short} · v${esc(p.versionLabel)}${p.description ? ' · ' + esc(p.description) : ''}</div></div>
        <div class="acts"><button class="icon-btn plain sm" data-del title="Supprimer">${icon('trash', 15)}</button></div>
        ${isRes ? `<label class="switch" title="Activer pour tous les mondes"><input type="checkbox" ${p.global ? 'checked' : ''} data-global><span></span></label>` : ''}
      </div>`).join('');
    $$('[data-folder]', rows).forEach(r => {
      const p = packs.find(x => x.folder === r.dataset.folder);
      const g = $('[data-global]', r);
      if (g) g.addEventListener('change', async () => { try { await api.call('bedrock:setGlobal', inst.id, p.uuid, g.checked); p.global = g.checked; draw(); } catch (e) { g.checked = !g.checked; toast('Erreur', e.message, 'err'); } });
      $('[data-del]', r).addEventListener('click', async () => {
        if (!(await confirmDialog({ title: `Supprimer ${p.name} ?`, message: 'Il sera retiré de cette instance et de ses mondes.', ok: 'Supprimer', danger: true, emoji: '🗑️' }))) return;
        try { await api.call('bedrock:removePack', inst.id, p.folder); reload(); } catch (e) { toast('Suppression impossible', e.message, 'err'); }
      });
    });
  };
  q.addEventListener('input', draw);
  draw();
}

/* --- Réglages --- */
function tabBedrockSettings(el, inst) {
  el.innerHTML = `<div class="settings-wrap" style="max-width:760px">
    <div class="group-title">Général</div>
    <div class="group">
      <div class="item"><div class="sym" style="background:var(--blue)">${icon('cube', 16)}</div><div class="lbl"><div class="t">Édition</div><div class="d">Quelle version de Minecraft Bedrock cette instance lance</div></div>
        <div class="ctl"><div class="segmented">${Object.entries(BEDROCK_EDITIONS).map(([k, e]) => `<button class="${inst.edition === k ? 'on' : ''}" data-ed="${k}">${e.emoji} ${e.name}</button>`).join('')}</div></div></div>
    </div>
    <div class="group-title">Dossiers</div>
    <div class="group">
      <div class="item"><div class="sym" style="background:var(--green)">${icon('globe', 16)}</div><div class="lbl"><div class="t">Mondes et réglages</div><div class="d">Mondes, options et modèles de monde de cette instance</div></div><div class="ctl"><button class="btn sm" data-open="user">${icon('folder', 13)} Ouvrir</button></div></div>
      <div class="item"><div class="sym" style="background:var(--orange)">${icon('puzzle', 16)}</div><div class="lbl"><div class="t">Packs</div><div class="d">Add-ons, packs de textures et de skins de cette instance</div></div><div class="ctl"><button class="btn sm" data-open="shared">${icon('folder', 13)} Ouvrir</button></div></div>
    </div>
    <div class="group-title">Comment ça marche ?</div>
    <div class="group">
      <div class="item"><div class="sym" style="background:var(--indigo)">${icon('info', 16)}</div><div class="lbl"><div class="d">Quand tu cliques sur Jouer, Lumen met tes données Bedrock habituelles de côté, installe celles de l’instance, puis remet tout comme avant quand tu fermes le jeu. Rien n’est supprimé. Ferme toujours Bedrock avant de changer d’instance.</div></div></div>
    </div>
  </div>`;
  $$('[data-ed]', el).forEach(b => b.addEventListener('click', async () => { await updateBedrock(inst.id, { edition: b.dataset.ed }); tabBedrockSettings(el, currentBedrock()); }));
  $$('[data-open]', el).forEach(b => b.addEventListener('click', () => api.call('bedrock:openFolder', inst.id, b.dataset.open)));
}
