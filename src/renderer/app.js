/* ==========================================================================
   Lumen Launcher — interface
   ========================================================================== */
const api = window.lumen;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeImg = u => (/^(https:\/\/|data:image\/)/.test(u || '') ? esc(u) : '');

const LOADERS = {
  vanilla: { name: 'Vanilla', emoji: '🍦', desc: 'Le jeu officiel, sans mods' },
  fabric: { name: 'Fabric', emoji: '🧵', desc: 'Léger et rapide, idéal pour les mods récents' },
  quilt: { name: 'Quilt', emoji: '🪡', desc: 'Compatible Fabric, avec plus d’outils' },
  forge: { name: 'Forge', emoji: '🔨', desc: 'Le classique, énormément de mods' },
  neoforge: { name: 'NeoForge', emoji: '🦊', desc: 'La relève moderne de Forge' },
};
const EMOJIS = ['🌲', '⛏️', '🗡️', '🏰', '🔥', '💎', '🌋', '🧱', '🌊', '🐉', '🧪', '🌸', '❄️', '🍄', '🐺', '🚀', '⚙️', '🌙', '☀️', '🏝️', '🎮', '🧭', '🪓', '🛡️', '🐝', '🦊', '🌌', '🏔️', '🎃', '📦'];
const GRADIENTS = [
  ['#34c759', '#0a84ff'], ['#ff9f0a', '#ff375f'], ['#5e5ce6', '#bf5af2'], ['#64d2ff', '#0a84ff'], ['#ffd60a', '#ff9f0a'], ['#ff375f', '#bf5af2'],
  ['#30d158', '#66d4cf'], ['#8e8e93', '#3a3a3c'], ['#ac8e68', '#6b4f2e'], ['#ff6482', '#ffb340'], ['#0a84ff', '#5e5ce6'], ['#1c1c1e', '#48484a'],
];
const ACCENTS = ['#0a84ff', '#5e5ce6', '#bf5af2', '#ff375f', '#ff3b30', '#ff9f0a', '#ffcc00', '#34c759', '#00c7be', '#8e8e93'];
const WALLPAPERS = { aurora: ['Aurore', '#7aa7ff', '#ffb4d1'], sunset: ['Coucher', '#ff9a5a', '#ff5e8a'], forest: ['Forêt', '#5fd38d', '#3f8fd2'], graphite: ['Graphite', '#9aa3b5', '#7b8496'] };
const CONTENT_TYPES = {
  mods: { label: 'Mods', icon: 'puzzle', modrinth: 'mod', ext: '.jar' },
  resourcepacks: { label: 'Packs de ressources', icon: 'paint', modrinth: 'resourcepack', ext: '.zip' },
  shaderpacks: { label: 'Shaders', icon: 'sparkles', modrinth: 'shader', ext: '.zip' },
};

const state = {
  view: 'library',
  instanceId: null,
  tab: 'mods',
  instances: [],
  accounts: { accounts: [], active: null },
  settings: {},
  info: {},
  filter: 'all',
  layout: localStorage.getItem('layout') || 'grid',
  query: '',
  running: new Set(),
  preparing: new Set(),
  logs: {},
  tasks: new Map(),
  versions: null,
  supported: {},
  discover: { type: 'modpack', query: '', mc: '', loader: '', sort: 'relevance', offset: 0, hits: [], total: 0 },
  updates: {},
  servers: [],
  serverId: null,
  serverTab: 'console',
  serverLogs: {},
};

/* ---------- Utilitaires ---------- */
const rtf = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });
function ago(ts) {
  if (!ts) return 'Jamais';
  const s = (ts - Date.now()) / 1000;
  const table = [[60, 'second'], [3600, 'minute', 60], [86400, 'hour', 3600], [604800, 'day', 86400], [2629800, 'week', 604800], [31557600, 'month', 2629800], [Infinity, 'year', 31557600]];
  for (const [lim, unit, div = 1] of table) if (Math.abs(s) < lim) return rtf.format(Math.round(s / div), unit);
  return '';
}
function playtime(sec) {
  if (!sec) return '0 min';
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h ? `${h} h ${m ? m + ' min' : ''}`.trim() : `${m} min`;
}
const compact = n => new Intl.NumberFormat('fr', { notation: 'compact', maximumFractionDigits: 1 }).format(n || 0);
const bytes = n => (n > 1048576 ? (n / 1048576).toFixed(1) + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' Ko');
const ramLabel = mb => (mb >= 1024 ? (mb / 1024).toFixed(mb % 1024 ? 1 : 0).replace('.', ',') + ' Go' : mb + ' Mo');
function debounce(fn, ms = 300) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`; }

function instArt(inst) {
  if (inst.iconUrl) return `<img src="${safeImg(inst.iconUrl)}" alt="">`;
  return `<span class="emoji">${esc((inst.icon || {}).emoji || '🌲')}</span>`;
}
function instBg(inst) {
  const c = (inst.icon && inst.icon.colors) || GRADIENTS[0];
  return `background: linear-gradient(135deg, ${esc(c[0])}, ${esc(c[1])})`;
}
function loaderBadge(inst) {
  const l = inst.loader || 'vanilla';
  return `<span class="badge ${l}">${esc(LOADERS[l].name)}</span>`;
}
function avatarUrl(acc) {
  if (!acc) return 'https://mc-heads.net/avatar/MHF_Steve/64';
  return acc.type === 'msa' ? `https://mc-heads.net/avatar/${encodeURIComponent(acc.uuid)}/64` : `https://mc-heads.net/avatar/${encodeURIComponent(acc.name)}/64`;
}
const activeAccount = () => state.accounts.accounts.find(a => a.id === state.accounts.active);
const currentInstance = () => state.instances.find(i => i.id === state.instanceId);

// Remplace les images cassées (avatars, icônes) par un repli discret
document.addEventListener('error', e => {
  const img = e.target;
  if (img.tagName !== 'IMG' || img.dataset.failed) return;
  img.dataset.failed = '1';
  if (!img.classList.contains('avatar')) {
    if (img.classList.contains('pi') || img.closest('.ico, .mini-icon, .sheet-head')) img.style.visibility = 'hidden';
    else img.style.display = 'none';
    return;
  }
  img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#8d6e4f"/><rect y="0" width="8" height="2" fill="#3b2a1a"/><rect x="1" y="3" width="2" height="1" fill="#fff"/><rect x="5" y="3" width="2" height="1" fill="#fff"/><rect x="2" y="3" width="1" height="1" fill="#4a3aa8"/><rect x="5" y="3" width="1" height="1" fill="#4a3aa8"/><rect x="3" y="5" width="2" height="1" fill="#5a3a26"/></svg>');
}, true);

// Liens externes (Markdown, pages Modrinth)
document.addEventListener('click', e => {
  const a = e.target.closest('[data-href]');
  if (a) { e.preventDefault(); api.call('shell:open', a.dataset.href); }
});

/* ---------- Markdown sûr (descriptions Modrinth) ---------- */
function markdown(src) {
  let s = esc(src || '');
  s = s.replace(/&lt;img[^&]*?src=&quot;(https:[^&]*?(?:&amp;[^&]*?)*)&quot;[\s\S]*?&gt;/gi, (m, u) => `<img src="${u}" alt="">`);
  s = s.replace(/&lt;br\s*\/?&gt;/gi, '<br>');
  s = s.replace(/&lt;\/?[a-zA-Z][\s\S]*?&gt;/g, '');
  s = s.replace(/!\[([^\]]*)\]\((https:\/\/[^)\s]+)[^)]*\)/g, (m, a, u) => `<img src="${u}" alt="${a}">`);
  s = s.replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)[^)]*\)/g, (m, t, u) => `<a href="#" data-href="${u}">${t}</a>`);
  s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/__([^_\n]+)__/g, '<b>$1</b>');
  return s.split(/\n{2,}/).map(block => {
    const h = /^(#{1,6})\s+(.*)$/.exec(block.trim());
    if (h) return `<h${Math.min(h[1].length + 1, 4)}>${h[2]}</h${Math.min(h[1].length + 1, 4)}>`;
    if (/^\s*[-*]\s/m.test(block)) return '<ul>' + block.split('\n').filter(l => l.trim()).map(l => `<li>${l.replace(/^\s*[-*]\s+/, '')}</li>`).join('') + '</ul>';
    return `<p>${block.replace(/\n/g, '<br>')}</p>`;
  }).join('');
}

/* ---------- Notifications et île d'activité ---------- */
function toast(title, message = '', kind = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = `<div class="ti">${icon(kind === 'ok' ? 'check' : kind === 'err' ? 'warning' : 'info', 17)}</div><div><div class="t">${esc(title)}</div>${message ? `<div class="m">${esc(message)}</div>` : ''}</div>`;
  $('#toasts').appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, kind === 'err' ? 7000 : 3800);
  el.addEventListener('click', () => el.remove());
}

function renderIsland() {
  const el = $('#island');
  const active = [...state.tasks.values()].filter(t => !t.done);
  const t = active[active.length - 1] || [...state.tasks.values()].pop();
  if (!t) { el.classList.remove('show'); return; }
  const p = t.progress;
  const C = 2 * Math.PI * 10;
  const ring = t.done
    ? `<div class="ring" style="display:grid;place-items:center;color:${t.error ? 'var(--red)' : 'var(--green)'}">${icon(t.error ? 'xmark' : 'check', 20)}</div>`
    : `<svg class="ring ${p == null ? 'spin' : ''}" viewBox="0 0 26 26"><circle class="bgc" cx="13" cy="13" r="10"/><circle class="fg" cx="13" cy="13" r="10" stroke-dasharray="${C}" stroke-dashoffset="${p == null ? C * 0.7 : C * (1 - p)}"/></svg>`;
  el.innerHTML = `${ring}<div class="txt"><div class="a">${esc(t.title)}</div><div class="b">${esc(t.text)}</div></div>${p != null && !t.done ? `<div class="pct">${Math.round(p * 100)}%</div>` : ''}${active.length > 1 ? `<div class="pct">+${active.length - 1}</div>` : ''}`;
  el.classList.add('show');
}

api.on('task', t => {
  state.tasks.set(t.id, t);
  if (t.done) {
    if (t.error) toast(t.title, t.text, 'err');
    setTimeout(() => { state.tasks.delete(t.id); renderIsland(); }, t.error ? 2500 : 1800);
  }
  renderIsland();
});

/* ---------- Feuilles, alertes, menus ---------- */
function openSheet({ title = '', body = '', foot = '', cls = '', onMount, onClose, head = true }) {
  const root = $('#sheet-root');
  const bd = document.createElement('div');
  bd.className = 'sheet-backdrop';
  bd.innerHTML = `<div class="sheet ${cls}">${head ? `<div class="sheet-head"><div class="t">${title}</div><button class="icon-btn plain sm" data-close>${icon('xmark', 15)}</button></div>` : ''}<div class="sheet-body">${body}</div>${foot ? `<div class="sheet-foot">${foot}</div>` : ''}</div>`;
  root.appendChild(bd);
  const sheet = bd.firstElementChild;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    bd.classList.add('closing');
    sheet.classList.add('closing');
    setTimeout(() => bd.remove(), 220);
    onClose && onClose();
  };
  bd.addEventListener('mousedown', e => { if (e.target === bd) close(); });
  $$('[data-close]', sheet).forEach(b => b.addEventListener('click', close));
  const ctx = { el: sheet, close, $: s => $(s, sheet), $$: s => $$(s, sheet) };
  onMount && onMount(ctx);
  return ctx;
}

function confirmDialog({ title, message = '', ok = 'Confirmer', cancel = 'Annuler', danger = false, emoji = '⚠️' }) {
  return new Promise(resolve => {
    let result = false;
    openSheet({
      cls: 'small', head: false,
      body: `<div class="alert"><div class="ai" style="${danger ? 'background:linear-gradient(135deg,#ff6b6b,#ff3b30)' : ''}">${esc(emoji)}</div><div class="t">${esc(title)}</div><div class="m">${esc(message)}</div><div class="btns"><button class="btn" data-close>${esc(cancel)}</button><button class="btn ${danger ? 'danger filled' : 'primary'}" data-ok>${esc(ok)}</button></div></div>`,
      onMount: s => { const b = s.$('[data-ok]'); b.focus(); b.addEventListener('click', () => { result = true; s.close(); }); },
      onClose: () => resolve(result),
    });
  });
}

function promptDialog({ title, message = '', placeholder = '', ok = 'OK', emoji = '✏️', value = '' }) {
  return new Promise(resolve => {
    let result = null;
    openSheet({
      cls: 'small', head: false,
      body: `<div class="alert"><div class="ai">${esc(emoji)}</div><div class="t">${esc(title)}</div><div class="m">${esc(message)}</div><input class="input" style="margin-top:16px;text-align:center" placeholder="${esc(placeholder)}" value="${esc(value)}"><div class="btns"><button class="btn" data-close>Annuler</button><button class="btn primary" data-ok>${esc(ok)}</button></div></div>`,
      onMount: s => {
        const inp = s.$('input');
        setTimeout(() => inp.focus(), 50);
        const go = () => { result = inp.value.trim(); s.close(); };
        s.$('[data-ok]').addEventListener('click', go);
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
      },
      onClose: () => resolve(result),
    });
  });
}

function showMenu(x, y, items) {
  closeMenu();
  const m = document.createElement('div');
  m.className = 'menu';
  m.innerHTML = items.map((it, i) => {
    if (it === '-') return '<div class="sep"></div>';
    if (it.header) return `<div class="mh">${esc(it.header)}</div>`;
    return `<div class="mi ${it.danger ? 'danger' : ''}" data-i="${i}">${it.icon ? icon(it.icon, 15) : ''}<span>${esc(it.label)}</span>${it.kbd ? `<span class="kbd">${esc(it.kbd)}</span>` : ''}</div>`;
  }).join('');
  $('#menu-root').appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
  m.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
  m.addEventListener('click', e => {
    const mi = e.target.closest('.mi');
    if (!mi) return;
    closeMenu();
    items[mi.dataset.i].action();
  });
}
function closeMenu() { $('#menu-root').innerHTML = ''; }
document.addEventListener('mousedown', e => { if (!e.target.closest('.menu')) closeMenu(); });
window.addEventListener('blur', closeMenu);

/* ---------- Thème ---------- */
function applyTheme() {
  const s = state.settings;
  const dark = s.theme === 'dark' || (s.theme === 'auto' && state.info.dark);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.setProperty('--accent', s.accent || '#0a84ff');
  document.documentElement.style.setProperty('--accent-rgb', hexToRgb(s.accent || '#0a84ff'));
  $('#wallpaper').dataset.w = s.wallpaper || 'aurora';
}
api.on('theme:system', ({ dark }) => { state.info.dark = dark; applyTheme(); });
window.addEventListener('focus', () => document.body.classList.add('focused'));
window.addEventListener('blur', () => document.body.classList.remove('focused'));

async function saveSettings(patch) {
  state.settings = await api.call('settings:set', patch);
  applyTheme();
}

/* ---------- Données ---------- */
async function loadInstances() {
  state.instances = await api.call('instances:list');
  state.instances.forEach(i => (i.running ? state.running.add(i.id) : state.running.delete(i.id)));
}
async function loadAccounts() { state.accounts = await api.call('accounts:list'); }
async function getVersions() {
  if (!state.versions) state.versions = await api.call('versions:list');
  return state.versions;
}
async function getSupported(loader) {
  if (loader === 'vanilla') return null;
  if (!state.supported[loader]) state.supported[loader] = new Set(await api.call('loaders:supported', loader));
  return state.supported[loader];
}

/* ---------- Navigation ---------- */
function go(view, extra = {}) {
  Object.assign(state, { view }, extra);
  closeMenu();
  render();
}

function render() {
  renderSidebar();
  renderToolbar();
  renderView();
}

/* ---------- Barre latérale ---------- */
function renderSidebar() {
  const sb = $('#sidebar');
  const isMac = api.platform === 'darwin';
  const acc = activeAccount();
  const fav = state.instances.filter(i => i.favorite);
  const recent = state.instances.filter(i => i.lastPlayed).slice(0, 5);
  const bedFav = state.bedrock.filter(i => i.favorite);
  const bedItem = i => `<div class="nav-item ${state.view === 'bedrockInstance' && state.bedrockId === i.id ? 'active' : ''}" data-bed="${esc(i.id)}"><div class="mini-icon" style="${instBg(i)}">${esc((i.icon || {}).emoji || '🧊')}</div><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(i.name)}</span><span class="tiny-tag">BE</span>${bedrockBusy(i.id) ? '<span class="run-dot"></span>' : ''}</div>`;
  const navItem = (view, ic, label, extra = '') => `<div class="nav-item ${state.view === view ? 'active' : ''}" data-nav="${view}">${icon(ic, 17)}<span>${label}</span>${extra}</div>`;
  const instItem = i => `<div class="nav-item ${state.view === 'instance' && state.instanceId === i.id ? 'active' : ''}" data-inst="${esc(i.id)}"><div class="mini-icon" style="${instBg(i)}">${i.iconUrl ? `<img src="${safeImg(i.iconUrl)}">` : esc((i.icon || {}).emoji || '🌲')}</div><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(i.name)}</span>${state.running.has(i.id) ? '<span class="run-dot"></span>' : ''}</div>`;
  const srvItem = x => `<div class="nav-item ${state.view === 'server' && state.serverId === x.id ? 'active' : ''}" data-srv="${esc(x.id)}"><div class="mini-icon" style="${instBg(x)}">${esc((x.icon || {}).emoji || '🏰')}</div><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.name)}</span>${x.state !== 'stopped' ? `<span class="run-dot ${x.state === 'running' ? '' : 'amber'}"></span>` : ''}</div>`;
  sb.innerHTML = `
    ${isMac ? '<div class="traffic mac"></div>' : `<div class="traffic"><button class="close" data-win="close"><svg viewBox="0 0 10 10"><path d="M2.5 2.5l5 5M7.5 2.5l-5 5"/></svg></button><button class="min" data-win="minimize"><svg viewBox="0 0 10 10"><path d="M2 5h6"/></svg></button><button class="max" data-win="maximize"><svg viewBox="0 0 10 10"><path d="M3 7V3h4M7 3v4H3" stroke-width="2"/></svg></button></div>`}
    <div class="side-scroll">
      <div class="side-section" style="margin-top:2px">Jouer</div>
      ${navItem('library', 'grid', 'Java', `<span class="count">${state.instances.length}</span>`)}
      ${navItem('bedrock', 'cube', 'Bedrock', bedrockSession() ? '<span class="run-dot"></span>' : `<span class="count">${state.bedrock.length || ''}</span>`)}
      <div class="side-section">Outils</div>
      ${navItem('servers', 'server', 'Serveurs', state.servers.some(x => x.state !== 'stopped') ? '<span class="run-dot"></span>' : `<span class="count">${state.servers.length || ''}</span>`)}
      ${navItem('discover', 'compass', 'Découvrir')}
      ${navItem('accounts', 'person', 'Comptes')}
      ${navItem('settings', 'gear', 'Réglages')}
      ${fav.length ? `<div class="side-section">Favoris</div>${fav.map(instItem).join('')}` : ''}
      ${recent.filter(i => !i.favorite).length ? `<div class="side-section">Récemment joué</div>${recent.filter(i => !i.favorite).map(instItem).join('')}` : ''}
      ${bedFav.length ? `<div class="side-section">Bedrock</div>${bedFav.map(bedItem).join('')}` : ''}
      ${state.servers.length ? `<div class="side-section">Serveurs</div>${state.servers.slice(0, 6).map(srvItem).join('')}` : ''}
    </div>
    ${updatePill()}
    <div class="account-chip" data-account-chip>
      <img class="avatar" src="${esc(avatarUrl(acc))}" alt="">
      <div style="min-width:0;flex:1"><div class="name">${acc ? esc(acc.name) : 'Aucun compte'}</div><div class="sub">${acc ? (acc.type === 'msa' ? 'Compte Microsoft' : 'Hors ligne') : 'Cliquer pour se connecter'}</div></div>
      ${icon('down', 14, 'muted')}
    </div>`;
  const up = $('[data-update]', sb);
  if (up) up.addEventListener('click', () => (state.update.state === 'ready' ? api.call('update:install') : api.call('update:openPage')));
  $$('[data-win]', sb).forEach(b => b.addEventListener('click', () => api.win[b.dataset.win]()));
  $$('[data-nav]', sb).forEach(n => n.addEventListener('click', () => go(n.dataset.nav)));
  $$('[data-bed]', sb).forEach(n => {
    n.addEventListener('click', () => go('bedrockInstance', { bedrockId: n.dataset.bed }));
    n.addEventListener('contextmenu', e => { e.preventDefault(); bedrockMenu(state.bedrock.find(i => i.id === n.dataset.bed), e.clientX, e.clientY); });
  });
  $$('[data-srv]', sb).forEach(n => n.addEventListener('click', () => go('server', { serverId: n.dataset.srv, serverTab: state.serverId === n.dataset.srv ? state.serverTab : 'console' })));
  $$('[data-inst]', sb).forEach(n => {
    n.addEventListener('click', () => go('instance', { instanceId: n.dataset.inst, tab: state.instanceId === n.dataset.inst ? state.tab : defaultTab(n.dataset.inst) }));
    n.addEventListener('contextmenu', e => { e.preventDefault(); instanceMenu(state.instances.find(i => i.id === n.dataset.inst), e.clientX, e.clientY); });
  });
  $('[data-account-chip]', sb).addEventListener('click', e => {
    const r = e.currentTarget.getBoundingClientRect();
    const items = [{ header: 'Changer de compte' }];
    for (const a of state.accounts.accounts) items.push({ label: a.name + (a.id === state.accounts.active ? '  ✓' : ''), icon: 'person', action: async () => { await api.call('accounts:setActive', a.id); await loadAccounts(); render(); } });
    if (state.accounts.accounts.length) items.push('-');
    items.push({ label: 'Ajouter un compte Microsoft', icon: 'key', action: addMicrosoft });
    items.push({ label: 'Gérer les comptes…', icon: 'gear', action: () => go('accounts') });
    showMenu(r.left, r.top - 10 - (items.length * 32), items);
  });
}

const defaultTab = id => {
  const i = state.instances.find(x => x.id === id);
  return i && i.loader === 'vanilla' ? 'resourcepacks' : 'mods';
};

/* ---------- Barre d'outils ---------- */
function renderToolbar() {
  const tb = $('#toolbar');
  const v = state.view;
  if (v === 'library') {
    tb.innerHTML = `
      <div class="title-wrap"><div class="page-title">Instances Java</div><div class="page-sub">${state.instances.length} instance${state.instances.length > 1 ? 's' : ''}${state.running.size ? ` · ${state.running.size} en cours` : ''}</div></div>
      <div class="spacer"></div>
      <label class="search">${icon('search', 15)}<input id="lib-search" placeholder="Rechercher" value="${esc(state.query)}"></label>
      <div class="pill-group"><button class="icon-btn ${state.layout === 'grid' ? 'on' : ''}" data-layout="grid" title="Grille">${icon('grid', 16)}</button><button class="icon-btn ${state.layout === 'list' ? 'on' : ''}" data-layout="list" title="Liste">${icon('list', 16)}</button></div>
      <button class="icon-btn" id="btn-import" title="Importer (.zip, .mrpack)">${icon('import', 17)}</button>
      <button class="icon-btn accent" id="btn-new" title="Nouvelle instance (Ctrl+N)">${icon('plus', 18)}</button>`;
    const inp = $('#lib-search');
    inp.addEventListener('input', () => { state.query = inp.value; renderView(); });
    $$('[data-layout]', tb).forEach(b => b.addEventListener('click', () => { state.layout = b.dataset.layout; localStorage.setItem('layout', state.layout); renderToolbar(); renderView(); }));
    $('#btn-new').addEventListener('click', () => openCreator());
    $('#btn-import').addEventListener('click', importInstance);
  } else if (v === 'bedrock') {
    const n = state.bedrock.length;
    tb.innerHTML = `<div class="title-wrap"><div class="page-title">Instances Bedrock</div><div class="page-sub">${n} instance${n > 1 ? 's' : ''}${bedrockSession() ? ' · 1 en cours' : ''}</div></div>
      <div class="spacer"></div>
      ${n ? `<label class="search">${icon('search', 15)}<input id="bed-search" placeholder="Rechercher" value="${esc(state.query)}"></label>` : ''}
      ${state.bedrockStatus && state.bedrockStatus.supported ? `<button class="icon-btn accent" id="btn-new-bed" title="Nouvelle instance Bedrock">${icon('plus', 18)}</button>` : ''}`;
    const inp = $('#bed-search');
    if (inp) inp.addEventListener('input', () => { state.query = inp.value; renderView(); });
    const nb = $('#btn-new-bed');
    if (nb) nb.addEventListener('click', () => openBedrockCreator());
  } else if (v === 'bedrockInstance') {
    const inst = currentBedrock();
    tb.innerHTML = `<button class="icon-btn" id="btn-back" title="Retour">${icon('back', 17)}</button><div class="title-wrap"><div class="page-title" style="font-size:17px">${esc(inst ? inst.name : '')}</div></div><div class="spacer"></div>`;
    $('#btn-back').addEventListener('click', () => go('bedrock'));
  } else if (v === 'servers') {
    tb.innerHTML = `<div class="title-wrap"><div class="page-title">Serveurs</div><div class="page-sub">${state.servers.length} serveur${state.servers.length > 1 ? 's' : ''}${state.servers.filter(x => x.state === 'running').length ? ` · ${state.servers.filter(x => x.state === 'running').length} en ligne` : ''}</div></div><div class="spacer"></div><button class="btn primary" id="btn-new-srv">${icon('plus', 15)} Nouveau serveur</button>`;
    $('#btn-new-srv').addEventListener('click', () => openServerCreator());
  } else if (v === 'server') {
    const srv = state.servers.find(x => x.id === state.serverId);
    tb.innerHTML = `<button class="icon-btn" id="btn-back" title="Retour">${icon('back', 17)}</button><div class="title-wrap"><div class="page-title" style="font-size:17px">${esc(srv ? srv.name : '')}</div></div><div class="spacer"></div>`;
    $('#btn-back').addEventListener('click', () => go('servers'));
  } else if (v === 'instance') {
    const inst = currentInstance();
    tb.innerHTML = `<button class="icon-btn" id="btn-back" title="Retour">${icon('back', 17)}</button><div class="title-wrap"><div class="page-title" style="font-size:17px">${esc(inst ? inst.name : '')}</div></div><div class="spacer"></div>`;
    $('#btn-back').addEventListener('click', () => go('library'));
  } else {
    const titles = { discover: ['Découvrir', 'Modpacks, mods, packs de ressources et shaders de Modrinth'], accounts: ['Comptes', 'Tes comptes Minecraft'], settings: ['Réglages', 'Personnalise ton launcher'] };
    const [t, s] = titles[v];
    tb.innerHTML = `<div class="title-wrap"><div class="page-title">${t}</div><div class="page-sub">${s}</div></div><div class="spacer"></div>`;
  }
}

/* ---------- Vue ---------- */
function renderView() {
  const view = $('#view');
  view.className = 'view';
  const fn = { bedrock: viewBedrock, bedrockInstance: viewBedrockInstance, servers: viewServers, server: viewServer, library: viewLibrary, instance: viewInstance, discover: viewDiscover, accounts: viewAccounts, settings: viewSettings }[state.view];
  fn(view);
}

/* ===== Bibliothèque ===== */
function viewLibrary(view) {
  if (!state.instances.length) {
    view.innerHTML = `<div class="empty" style="padding-top:12vh"><div class="art">🏔️</div><div class="t">Bienvenue dans Lumen</div><div>Crée ta première instance pour commencer à jouer,<br>ou installe un modpack depuis Découvrir.</div>
      <div style="display:flex;gap:10px;justify-content:center"><button class="btn primary lg" id="e-new">${icon('plus', 17)} Nouvelle instance</button><button class="btn lg" id="e-disc">${icon('compass', 17)} Découvrir des modpacks</button></div></div>`;
    $('#e-new').addEventListener('click', () => openCreator());
    $('#e-disc').addEventListener('click', () => go('discover', { discover: { ...state.discover, type: 'modpack' } }));
    return;
  }
  const groups = [...new Set(state.instances.map(i => i.group).filter(Boolean))];
  const q = state.query.trim().toLowerCase();
  let list = state.instances.filter(i => {
    if (state.filter === 'fav' && !i.favorite) return false;
    if (state.filter.startsWith('g:') && i.group !== state.filter.slice(2)) return false;
    if (state.filter.startsWith('l:') && i.loader !== state.filter.slice(2)) return false;
    return !q || i.name.toLowerCase().includes(q) || i.mcVersion.includes(q) || (i.loader || '').includes(q);
  });
  const heroInst = !q && state.filter === 'all' ? (state.instances.find(i => i.lastPlayed) || state.instances[0]) : null;
  const loadersUsed = [...new Set(state.instances.map(i => i.loader))];

  let html = '';
  if (heroInst) {
    const run = state.running.has(heroInst.id);
    html += `<div class="hero" data-hero>
      <div class="bg" style="${instBg(heroInst)}">${heroInst.iconUrl ? `<img src="${safeImg(heroInst.iconUrl)}">` : ''}</div>
      ${heroInst.iconUrl ? `<img class="big-img" src="${safeImg(heroInst.iconUrl)}">` : `<div class="big-emoji">${esc((heroInst.icon || {}).emoji || '🌲')}</div>`}
      <div class="inner">
        <div class="kicker">${heroInst.lastPlayed ? 'Reprendre' : 'Prêt à jouer'}</div>
        <div class="t">${esc(heroInst.name)}</div>
        <div class="s"><span>Minecraft ${esc(heroInst.mcVersion)}</span><span>·</span><span>${esc(LOADERS[heroInst.loader || 'vanilla'].name)}</span>${heroInst.playTime ? `<span>·</span><span>${playtime(heroInst.playTime)} de jeu</span>` : ''}</div>
        <div class="actions"><button class="btn lg ${run ? 'danger filled' : 'white'}" data-hero-play>${icon(run ? 'stop' : 'play', 16)} ${run ? 'Arrêter' : state.preparing.has(heroInst.id) ? 'Préparation…' : 'Jouer'}</button><button class="btn lg glass-w" data-hero-open>Détails</button></div>
      </div></div>`;
  }
  html += `<div class="chips">
    <button class="chip ${state.filter === 'all' ? 'on' : ''}" data-f="all">Toutes</button>
    <button class="chip ${state.filter === 'fav' ? 'on' : ''}" data-f="fav">${icon('star', 13)} Favoris</button>
    ${loadersUsed.length > 1 ? loadersUsed.map(l => `<button class="chip ${state.filter === 'l:' + l ? 'on' : ''}" data-f="l:${l}">${LOADERS[l].emoji} ${LOADERS[l].name}</button>`).join('') : ''}
    ${groups.map(g => `<button class="chip ${state.filter === 'g:' + g ? 'on' : ''}" data-f="g:${esc(g)}">${icon('folder', 13)} ${esc(g)}</button>`).join('')}
  </div>`;

  if (!list.length) {
    html += `<div class="empty"><div class="art">🔍</div><div class="t">Aucun résultat</div><div>Essaie un autre mot ou un autre filtre.</div></div>`;
  } else if (state.layout === 'grid') {
    html += `<div class="grid">${list.map((i, n) => {
      const run = state.running.has(i.id);
      return `<div class="inst-card ${run ? 'running' : ''}" data-id="${esc(i.id)}" style="animation-delay:${Math.min(n * 30, 400)}ms">
        ${i.favorite ? `<span class="fav">${icon('starFill', 16)}</span>` : ''}${run ? '<span class="live">EN JEU</span>' : ''}
        <div class="art" style="${instBg(i)}">${instArt(i)}<button class="play-fab" data-play title="${run ? 'Arrêter' : 'Jouer'}">${state.preparing.has(i.id) ? '<span class="spinner"></span>' : icon(run ? 'stop' : 'play', 18)}</button></div>
        <div class="name">${esc(i.name)}</div>
        <div class="meta">${loaderBadge(i)}<span>${esc(i.mcVersion)}</span></div>
      </div>`;
    }).join('')}</div>`;
  } else {
    html += `<div class="inst-list">${list.map(i => {
      const run = state.running.has(i.id);
      return `<div class="inst-row" data-id="${esc(i.id)}"><div class="ico" style="${instBg(i)}">${i.iconUrl ? `<img src="${safeImg(i.iconUrl)}">` : esc((i.icon || {}).emoji || '🌲')}</div>
        <div class="grow"><div class="t">${esc(i.name)} ${i.favorite ? `<span style="color:#ffcc00">${icon('starFill', 12)}</span>` : ''}</div><div class="s">Minecraft ${esc(i.mcVersion)} · ${esc(LOADERS[i.loader || 'vanilla'].name)} · ${i.lastPlayed ? 'joué ' + ago(i.lastPlayed) : 'jamais lancé'}${i.playTime ? ' · ' + playtime(i.playTime) : ''}</div></div>
        <button class="btn sm ${run ? 'danger filled' : 'primary'}" data-play>${icon(run ? 'stop' : 'play', 12)} ${run ? 'Arrêter' : 'Jouer'}</button>
        <button class="icon-btn plain sm" data-more>${icon('ellipsis', 16)}</button></div>`;
    }).join('')}</div>`;
  }
  view.innerHTML = html;

  if (heroInst) {
    $('[data-hero-play]', view).addEventListener('click', () => togglePlay(heroInst.id));
    $('[data-hero-open]', view).addEventListener('click', () => go('instance', { instanceId: heroInst.id, tab: defaultTab(heroInst.id) }));
  }
  $$('[data-f]', view).forEach(c => c.addEventListener('click', () => { state.filter = c.dataset.f; renderView(); }));
  $$('[data-id]', view).forEach(card => {
    const id = card.dataset.id;
    const inst = state.instances.find(i => i.id === id);
    card.addEventListener('click', e => {
      if (e.target.closest('[data-play]')) { e.stopPropagation(); togglePlay(id); return; }
      if (e.target.closest('[data-more]')) { e.stopPropagation(); instanceMenu(inst, e.clientX, e.clientY); return; }
      go('instance', { instanceId: id, tab: defaultTab(id) });
    });
    card.addEventListener('dblclick', e => { if (!e.target.closest('button')) togglePlay(id); });
    card.addEventListener('contextmenu', e => { e.preventDefault(); instanceMenu(inst, e.clientX, e.clientY); });
  });
}

function instanceMenu(inst, x, y) {
  if (!inst) return;
  const run = state.running.has(inst.id);
  showMenu(x, y, [
    { label: run ? 'Arrêter' : 'Jouer', icon: run ? 'stop' : 'play', action: () => togglePlay(inst.id) },
    { label: 'Ouvrir', icon: 'chevron', action: () => go('instance', { instanceId: inst.id, tab: defaultTab(inst.id) }) },
    '-',
    { label: inst.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris', icon: 'star', action: () => updateInstance(inst.id, { favorite: !inst.favorite }) },
    { label: 'Ouvrir le dossier', icon: 'folder', action: () => api.call('instances:openFolder', inst.id) },
    { label: 'Dupliquer', icon: 'copy', action: async () => { await api.call('instances:duplicate', inst.id); await loadInstances(); render(); toast('Instance dupliquée', '', 'ok'); } },
    { label: 'Exporter…', icon: 'export', action: () => api.call('instances:export', inst.id).catch(e => toast('Export impossible', e.message, 'err')) },
    '-',
    { label: 'Supprimer…', icon: 'trash', danger: true, action: () => deleteInstance(inst) },
  ]);
}

async function updateInstance(id, patch) {
  await api.call('instances:update', id, patch);
  await loadInstances();
  render();
}

async function deleteInstance(inst) {
  const ok = await confirmDialog({ title: `Supprimer « ${inst.name} » ?`, message: 'L’instance, ses mods et ses mondes seront placés dans la corbeille.', ok: 'Supprimer', danger: true, emoji: '🗑️' });
  if (!ok) return;
  try {
    await api.call('instances:delete', inst.id);
    await loadInstances();
    go('library');
    toast('Instance supprimée', inst.name, 'ok');
  } catch (e) { toast('Suppression impossible', e.message, 'err'); }
}

async function importInstance() {
  try {
    const inst = await api.call('instances:import');
    if (inst) { await loadInstances(); go('instance', { instanceId: inst.id, tab: defaultTab(inst.id) }); }
  } catch (e) { /* message déjà affiché */ }
}

/* ---------- Jouer ---------- */
async function togglePlay(id) {
  if (state.running.has(id)) { api.call('game:kill', id); return; }
  if (state.preparing.has(id)) return;
  if (!state.accounts.accounts.length) {
    const ok = await confirmDialog({ title: 'Ajoute un compte pour jouer', message: 'Connecte ton compte Microsoft pour jouer en ligne, ou crée un profil hors ligne.', ok: 'Ajouter un compte', emoji: '👤' });
    if (ok) go('accounts');
    return;
  }
  state.preparing.add(id);
  state.logs[id] = [];
  refreshPlayState();
  try {
    await api.call('game:launch', id);
  } catch (e) {
    toast('Impossible de lancer le jeu', e.message, 'err');
  } finally {
    state.preparing.delete(id);
    refreshPlayState();
  }
}

function refreshPlayState() {
  renderSidebar();
  if (state.view === 'library') { renderToolbar(); renderView(); }
  if (state.view === 'instance') renderInstanceHead();
}

api.on('game', ev => {
  const id = ev.instanceId;
  if (ev.type === 'log') {
    (state.logs[id] = state.logs[id] || []).push(ev);
    if (state.logs[id].length > 5000) state.logs[id].splice(0, 1000);
    if (state.view === 'instance' && state.instanceId === id && state.tab === 'logs') appendLog(ev);
  } else if (ev.type === 'state') {
    if (ev.state === 'running') { state.running.add(id); state.preparing.delete(id); }
    if (ev.state === 'stopped') {
      state.running.delete(id);
      state.preparing.delete(id);
      if (ev.crashed) {
        const inst = state.instances.find(i => i.id === id);
        toast('Le jeu a planté', `${inst ? inst.name : ''} s'est arrêté (code ${ev.code}). Regarde le journal.`, 'err');
      }
      loadInstances().then(refreshPlayState);
      return;
    }
    refreshPlayState();
  }
});

/* ===== Détail d'une instance ===== */
function viewInstance(view) {
  const inst = currentInstance();
  if (!inst) { go('library'); return; }
  const tabs = [
    ['mods', 'puzzle', 'Mods'], ['resourcepacks', 'paint', 'Ressources'], ['shaderpacks', 'sparkles', 'Shaders'],
    ['worlds', 'globe', 'Mondes'], ['screenshots', 'photo', 'Captures'], ['logs', 'terminal', 'Journal'], ['settings', 'sliders', 'Réglages'],
  ];
  view.innerHTML = `<div id="ihead"></div>
    <div class="tabs-bar"><div class="segmented glassy lg">${tabs.map(([k, ic, l]) => `<button class="${state.tab === k ? 'on' : ''}" data-tab="${k}">${icon(ic, 14)} ${l}</button>`).join('')}</div></div>
    <div id="tabc" class="fade-in"></div>`;
  renderInstanceHead();
  $$('[data-tab]', view).forEach(b => b.addEventListener('click', () => { state.tab = b.dataset.tab; viewInstance(view); }));
  renderTab();
}

function renderInstanceHead() {
  const el = $('#ihead');
  const inst = currentInstance();
  if (!el || !inst) return;
  const run = state.running.has(inst.id);
  const prep = state.preparing.has(inst.id);
  el.innerHTML = `<div class="detail-head">
    <div class="ico" style="${instBg(inst)}" id="ico-edit" title="Changer l’icône">${inst.iconUrl ? `<img src="${safeImg(inst.iconUrl)}">` : esc((inst.icon || {}).emoji || '🌲')}<div class="edit">Modifier</div></div>
    <div style="min-width:0">
      <div class="name selectable" contenteditable="true" spellcheck="false" id="inst-name">${esc(inst.name)}</div>
      <div class="chips-line">${loaderBadge(inst)}<span class="badge">Minecraft ${esc(inst.mcVersion)}</span>${inst.loaderVersion ? `<span class="badge">${esc(String(inst.loaderVersion).replace(inst.mcVersion + '-', ''))}</span>` : ''}${inst.modpack ? `<span class="badge">📦 Modpack</span>` : ''}</div>
      <div class="chips-line"><span class="stat">${icon('clock', 13)} ${playtime(inst.playTime)} de jeu</span><span class="stat">${icon('play', 11)} ${inst.lastPlayed ? 'Joué ' + ago(inst.lastPlayed) : 'Jamais lancé'}</span></div>
    </div>
    <div class="actions">
      <button class="icon-btn" id="h-fav" title="Favori" style="${inst.favorite ? 'color:#ffcc00' : ''}">${icon(inst.favorite ? 'starFill' : 'star', 17)}</button>
      <button class="icon-btn" id="h-folder" title="Ouvrir le dossier">${icon('folder', 17)}</button>
      <button class="icon-btn" id="h-more" title="Plus">${icon('ellipsis', 17)}</button>
      <button class="btn play-big ${run ? 'danger filled' : 'green'}" id="h-play" ${prep ? 'disabled' : ''}>${prep ? '<span class="spinner" style="border-top-color:#fff"></span> Préparation…' : `${icon(run ? 'stop' : 'play', 17)} ${run ? 'Arrêter' : 'Jouer'}`}</button>
    </div></div>`;
  const nameEl = $('#inst-name');
  nameEl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); nameEl.blur(); } });
  nameEl.addEventListener('blur', async () => {
    const v = nameEl.textContent.trim();
    if (v && v !== inst.name) { await updateInstance(inst.id, { name: v }); toast('Instance renommée', v, 'ok'); }
    else nameEl.textContent = inst.name;
  });
  $('#h-play').addEventListener('click', () => togglePlay(inst.id));
  $('#h-fav').addEventListener('click', () => updateInstance(inst.id, { favorite: !inst.favorite }));
  $('#h-folder').addEventListener('click', () => api.call('instances:openFolder', inst.id));
  $('#h-more').addEventListener('click', e => instanceMenu(inst, e.clientX - 180, e.clientY + 14));
  $('#ico-edit').addEventListener('click', () => openIconEditor(inst));
}

function renderTab() {
  const el = $('#tabc');
  const inst = currentInstance();
  if (CONTENT_TYPES[state.tab]) return tabContent(el, inst, state.tab);
  ({ worlds: tabWorlds, screenshots: tabShots, logs: tabLogs, settings: tabInstSettings })[state.tab](el, inst);
}

/* --- Contenu (mods / packs / shaders) --- */
async function tabContent(el, inst, type) {
  const T = CONTENT_TYPES[type];
  if (type === 'mods' && inst.loader === 'vanilla') {
    el.innerHTML = `<div class="panel empty"><div class="art">🧩</div><div class="t">Les mods nécessitent un loader</div><div>Cette instance est en Vanilla. Choisis Fabric, Quilt, Forge ou NeoForge pour installer des mods.</div><button class="btn primary" id="chg">Changer de loader</button></div>`;
    $('#chg').addEventListener('click', () => openCreator(inst));
    return;
  }
  el.innerHTML = `<div class="content-tools">
      <label class="search">${icon('search', 15)}<input id="c-q" placeholder="Filtrer"></label>
      <div style="flex:1"></div>
      <button class="btn" id="c-upd">${icon('refresh', 15)} Mises à jour</button>
      <button class="btn" id="c-file">${icon('plus', 15)} Fichier</button>
      <button class="icon-btn" id="c-folder" title="Ouvrir le dossier">${icon('folder', 16)}</button>
      <button class="btn primary" id="c-browse">${icon('download', 15)} Parcourir Modrinth</button>
    </div>
    <div class="panel" style="position:relative" id="c-drop"><div class="drop-hint">Dépose tes fichiers ${esc(T.ext)} ici</div><div class="rows" id="c-rows"><div class="center"><span class="spinner"></span></div></div></div>`;
  $('#c-browse').addEventListener('click', () => openBrowser(inst, type));
  $('#c-file').addEventListener('click', async () => { const n = await api.call('content:pick', inst.id, type); if (n) { toast(`${n} fichier(s) ajouté(s)`, '', 'ok'); loadRows(); } });
  $('#c-folder').addEventListener('click', () => api.call('instances:openFolder', inst.id, type));
  $('#c-upd').addEventListener('click', () => checkUpdates(inst, type, loadRows));
  const drop = $('#c-drop');
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('dropping'); });
  drop.addEventListener('dragleave', e => { if (!drop.contains(e.relatedTarget)) drop.classList.remove('dropping'); });
  drop.addEventListener('drop', async e => {
    e.preventDefault();
    drop.classList.remove('dropping');
    const files = [...e.dataTransfer.files].map(f => api.pathForFile(f)).filter(p => p && /\.(jar|zip)$/i.test(p));
    if (!files.length) return toast('Format non pris en charge', `Dépose des fichiers ${T.ext}`, 'err');
    await api.call('content:addFiles', inst.id, type, files);
    toast(`${files.length} fichier(s) ajouté(s)`, '', 'ok');
    loadRows();
  });

  let items = [];
  const q = $('#c-q');
  q.addEventListener('input', () => draw());
  async function loadRows() {
    items = await api.call('content:list', inst.id, type);
    draw();
  }
  function draw() {
    const rows = $('#c-rows');
    if (!rows) return;
    const f = q.value.trim().toLowerCase();
    const list = items.filter(i => !f || i.title.toLowerCase().includes(f) || i.file.toLowerCase().includes(f));
    const upd = state.updates[inst.id + type] || {};
    if (!items.length) {
      rows.innerHTML = `<div class="empty"><div class="art">${{ mods: '🧩', resourcepacks: '🎨', shaderpacks: '✨' }[type]}</div><div class="t">Aucun élément pour l’instant</div><div>Parcours Modrinth ou glisse-dépose des fichiers ici.</div><button class="btn primary" id="e-browse">${icon('download', 15)} Parcourir Modrinth</button></div>`;
      $('#e-browse').addEventListener('click', () => openBrowser(inst, type));
      return;
    }
    rows.innerHTML = `<div class="small muted" style="padding:6px 10px 8px">${items.length} élément(s) · ${items.filter(i => i.enabled).length} activé(s)</div>` + list.map(i => `
      <div class="row ${i.enabled ? '' : 'disabled'}" data-file="${esc(i.file)}">
        <div class="ico">${i.icon ? `<img src="${safeImg(i.icon)}">` : icon(T.icon, 18)}</div>
        <div class="grow"><div class="t">${esc(i.title)} ${upd[i.file] ? '<span class="upd-badge">MISE À JOUR</span>' : ''}</div><div class="s">${esc(i.version || '')}${i.version ? ' · ' : ''}${esc(i.description || i.file)}</div></div>
        <div class="acts">${i.projectId ? `<button class="icon-btn plain sm" data-web title="Voir sur Modrinth">${icon('link', 14)}</button>` : ''}<button class="icon-btn plain sm" data-del title="Supprimer">${icon('trash', 15)}</button></div>
        <label class="switch" title="${i.enabled ? 'Désactiver' : 'Activer'}"><input type="checkbox" ${i.enabled ? 'checked' : ''} data-toggle><span></span></label>
      </div>`).join('');
    $$('.row', rows).forEach(r => {
      const file = r.dataset.file;
      const item = items.find(i => i.file === file);
      $('[data-toggle]', r).addEventListener('change', async () => { await api.call('content:toggle', inst.id, type, file); loadRows(); });
      $('[data-del]', r).addEventListener('click', async () => {
        if (await confirmDialog({ title: `Supprimer ${item.title} ?`, message: 'Le fichier sera supprimé de cette instance.', ok: 'Supprimer', danger: true, emoji: '🗑️' })) {
          await api.call('content:remove', inst.id, type, file); loadRows();
        }
      });
      const web = $('[data-web]', r);
      if (web) web.addEventListener('click', () => openProject(item.projectId, { instance: inst, type: T.modrinth }));
    });
  }
  loadRows();
}

async function checkUpdates(inst, type, reload) {
  toast('Recherche de mises à jour…');
  try {
    const ups = await api.call('modrinth:checkUpdates', inst.id, type);
    state.updates[inst.id + type] = Object.fromEntries(ups.map(u => [u.file, u]));
    await reload();
    if (!ups.length) return toast('Tout est à jour', 'Aucune mise à jour disponible', 'ok');
    const ok = await confirmDialog({ title: `${ups.length} mise(s) à jour disponible(s)`, message: 'Veux-tu tout mettre à jour maintenant ?', ok: 'Tout mettre à jour', emoji: '⬆️' });
    if (ok) {
      await api.call('modrinth:applyUpdates', inst.id, ups, type);
      state.updates[inst.id + type] = {};
      reload();
    }
  } catch (e) { toast('Vérification impossible', e.message, 'err'); }
}

/* --- Mondes --- */
async function tabWorlds(el, inst) {
  el.innerHTML = '<div class="center"><span class="spinner"></span></div>';
  const worlds = await api.call('worlds:list', inst.id);
  if (!worlds.length) {
    el.innerHTML = `<div class="panel empty"><div class="art">🌍</div><div class="t">Aucun monde</div><div>Tes mondes solo apparaîtront ici après ta première partie.</div></div>`;
    return;
  }
  el.innerHTML = `<div class="content-tools"><div class="muted small">${worlds.length} monde(s)</div><div style="flex:1"></div><button class="btn" id="w-folder">${icon('folder', 15)} Ouvrir le dossier saves</button></div>
    <div class="worlds">${worlds.map((w, n) => `<div class="world" style="animation-delay:${n * 30}ms">${w.icon ? `<img src="${safeImg(w.icon)}">` : '<div class="ph">🌍</div>'}<div style="min-width:0"><div class="t">${esc(w.name)}</div><div class="s">Joué ${ago(w.lastPlayed)}</div></div></div>`).join('')}</div>`;
  $('#w-folder').addEventListener('click', () => api.call('instances:openFolder', inst.id, 'saves'));
}

/* --- Captures d'écran --- */
async function tabShots(el, inst) {
  el.innerHTML = '<div class="center"><span class="spinner"></span></div>';
  const shots = await api.call('screenshots:list', inst.id);
  if (!shots.length) {
    el.innerHTML = `<div class="panel empty"><div class="art">📸</div><div class="t">Aucune capture</div><div>Appuie sur F2 en jeu pour prendre une capture d’écran.</div></div>`;
    return;
  }
  el.innerHTML = `<div class="content-tools"><div class="muted small">${shots.length} capture(s)</div><div style="flex:1"></div><button class="btn" id="s-folder">${icon('folder', 15)} Ouvrir le dossier</button></div><div class="shots">${shots.map(s => `<div class="shot" data-name="${esc(s.name)}"><img alt=""></div>`).join('')}</div>`;
  $('#s-folder').addEventListener('click', () => api.call('instances:openFolder', inst.id, 'screenshots'));
  // chargement progressif
  const io = new IntersectionObserver(entries => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      io.unobserve(en.target);
      api.call('screenshots:read', inst.id, en.target.dataset.name).then(src => { $('img', en.target).src = src; });
    }
  }, { root: $('#view'), rootMargin: '300px' });
  $$('.shot', el).forEach(s => {
    io.observe(s);
    s.addEventListener('click', () => lightbox($('img', s).src));
    s.addEventListener('contextmenu', e => { e.preventDefault(); showMenu(e.clientX, e.clientY, [{ label: 'Afficher dans le dossier', icon: 'folder', action: () => api.call('screenshots:show', inst.id, s.dataset.name) }]); });
  });
}

function lightbox(src) {
  if (!src) return;
  const lb = document.createElement('div');
  lb.className = 'lightbox';
  lb.innerHTML = `<img src="${safeImg(src)}">`;
  lb.addEventListener('click', () => lb.remove());
  document.body.appendChild(lb);
}

/* --- Journal --- */
async function tabLogs(el, inst) {
  if (!state.logs[inst.id] || !state.logs[inst.id].length) state.logs[inst.id] = await api.call('game:logs', inst.id);
  const run = state.running.has(inst.id);
  el.innerHTML = `<div class="panel log-wrap console">
    <div class="bar">
      <label class="search" style="width:200px">${icon('search', 15)}<input id="l-q" placeholder="Filtrer le journal"></label>
      <div class="segmented" id="l-lvl"><button class="on" data-l="all">Tout</button><button data-l="WARN">Alertes</button><button data-l="ERROR">Erreurs</button></div>
      <div style="flex:1"></div>
      <label class="small muted" style="display:flex;gap:6px;align-items:center">Défilement auto <span class="switch"><input type="checkbox" id="l-auto" checked><span></span></span></label>
      <button class="icon-btn sm" id="l-copy" title="Copier">${icon('copy', 14)}</button>
      <button class="icon-btn sm" id="l-clear" title="Effacer">${icon('trash', 14)}</button>
      ${run ? `<button class="btn sm danger filled" id="l-kill">${icon('stop', 12)} Forcer l’arrêt</button>` : ''}
    </div>
    <div class="lines" id="l-lines"></div></div>`;
  const draw = () => {
    const lines = $('#l-lines');
    const f = $('#l-q').value.toLowerCase();
    const lvl = $('#l-lvl .on').dataset.l;
    const list = (state.logs[inst.id] || []).filter(l => (!f || l.line.toLowerCase().includes(f)) && (lvl === 'all' || l.level === lvl || (lvl === 'WARN' && l.level === 'ERROR')));
    lines.innerHTML = list.length ? list.slice(-3000).map(logHtml).join('') : `<div class="muted">${run ? 'En attente de sortie du jeu…' : 'Le journal apparaîtra ici quand tu lanceras le jeu.'}</div>`;
    lines.scrollTop = lines.scrollHeight;
  };
  $('#l-q').addEventListener('input', draw);
  $$('#l-lvl button').forEach(b => b.addEventListener('click', () => { $$('#l-lvl button').forEach(x => x.classList.remove('on')); b.classList.add('on'); draw(); }));
  $('#l-copy').addEventListener('click', () => { navigator.clipboard.writeText((state.logs[inst.id] || []).map(l => l.line).join('\n')); toast('Journal copié', '', 'ok'); });
  $('#l-clear').addEventListener('click', () => { state.logs[inst.id] = []; api.call('game:clearLogs', inst.id); draw(); });
  const kill = $('#l-kill');
  if (kill) kill.addEventListener('click', () => api.call('game:kill', inst.id));
  draw();
}
function logHtml(l) {
  const cls = l.line.startsWith('[Lumen]') ? 'l-lumen' : `l-${l.level}`;
  return `<div class="${cls}">${esc(l.line)}</div>`;
}
function appendLog(ev) {
  const lines = $('#l-lines');
  if (!lines) return;
  const f = ($('#l-q') || {}).value;
  const lvl = ($('#l-lvl .on') || { dataset: { l: 'all' } }).dataset.l;
  if ((f && !ev.line.toLowerCase().includes(f.toLowerCase())) || (lvl !== 'all' && ev.level !== lvl && !(lvl === 'WARN' && ev.level === 'ERROR'))) return;
  const ph = lines.querySelector('.muted');
  if (ph) ph.remove();
  lines.insertAdjacentHTML('beforeend', logHtml(ev));
  if (lines.childElementCount > 3000) lines.firstElementChild.remove();
  if ($('#l-auto') && $('#l-auto').checked) lines.scrollTop = lines.scrollHeight;
}

/* --- Réglages de l'instance --- */
function tabInstSettings(el, inst) {
  const s = state.settings;
  const total = state.info.totalRam || 8192;
  const custom = !!inst.maxRam;
  const ram = inst.maxRam || s.maxRam;
  el.innerHTML = `<div class="settings-wrap" style="max-width:760px">
    <div class="group-title">Général</div>
    <div class="group">
      <div class="item"><div class="sym" style="background:var(--blue)">${icon('cube', 16)}</div><div class="lbl"><div class="t">Version du jeu</div><div class="d">Minecraft ${esc(inst.mcVersion)} · ${esc(LOADERS[inst.loader].name)} ${esc(inst.loaderVersion || '')}</div></div><div class="ctl"><button class="btn sm" id="s-ver">Modifier…</button></div></div>
      <div class="item"><div class="sym" style="background:var(--orange)">${icon('folder', 16)}</div><div class="lbl"><div class="t">Groupe</div><div class="d">Range tes instances par catégorie</div></div><div class="ctl"><input class="input" style="width:200px" id="s-group" value="${esc(inst.group || '')}" placeholder="Aucun"></div></div>
    </div>
    <div class="group-title">Mémoire et Java</div>
    <div class="group">
      <div class="item"><div class="sym" style="background:var(--green)">${icon('sliders', 16)}</div><div class="lbl"><div class="t">Mémoire personnalisée</div><div class="d">Sinon, la valeur des réglages généraux est utilisée (${ramLabel(s.maxRam)})</div></div><div class="ctl"><label class="switch"><input type="checkbox" id="s-ramc" ${custom ? 'checked' : ''}><span></span></label></div></div>
      <div class="item col" id="s-ramrow" style="${custom ? '' : 'display:none'}"><div style="display:flex;align-items:center;gap:14px"><input type="range" id="s-ram" min="1024" max="${Math.max(2048, Math.floor(total * 0.85 / 512) * 512)}" step="512" value="${ram}"><div class="ram-val" id="s-ramv">${ramLabel(ram)}</div></div></div>
      <div class="item"><div class="sym" style="background:var(--red)">${icon('coffee', 16)}</div><div class="lbl"><div class="t">Java</div><div class="d" id="s-javad">${inst.javaPath ? esc(inst.javaPath) : 'Automatique (téléchargé par Lumen selon la version)'}</div></div><div class="ctl">${inst.javaPath ? '<button class="btn sm" id="s-javaauto">Automatique</button>' : ''}<button class="btn sm" id="s-java">Choisir…</button></div></div>
      <div class="item col"><div class="lbl"><div class="t">Arguments JVM</div><div class="d">Pour les utilisateurs avancés (ex. -XX:+UseG1GC)</div></div><textarea class="input" id="s-jvm" placeholder="${esc(s.jvmArgs || 'Aucun')}">${esc(inst.jvmArgs || '')}</textarea></div>
    </div>
    <div class="group-title">Fenêtre du jeu</div>
    <div class="group">
      <div class="item"><div class="sym" style="background:var(--indigo)">${icon('photo', 16)}</div><div class="lbl"><div class="t">Résolution</div><div class="d">Laisse vide pour la taille par défaut</div></div><div class="ctl"><input class="input" style="width:80px" id="s-w" placeholder="854" value="${esc(inst.width || '')}"> × <input class="input" style="width:80px" id="s-h" placeholder="480" value="${esc(inst.height || '')}"></div></div>
      <div class="item"><div class="sym" style="background:var(--purple)">${icon('grid', 16)}</div><div class="lbl"><div class="t">Plein écran</div></div><div class="ctl"><label class="switch"><input type="checkbox" id="s-fs" ${inst.fullscreen ? 'checked' : ''}><span></span></label></div></div>
      <div class="item"><div class="sym" style="background:var(--teal)">${icon('server', 16)}</div><div class="lbl"><div class="t">Rejoindre un serveur au lancement</div><div class="d">Adresse du serveur, ex. play.exemple.fr</div></div><div class="ctl"><input class="input" style="width:220px" id="s-srv" placeholder="Aucun" value="${esc(inst.joinServer || '')}"></div></div>
    </div>
    <div class="group-title">Notes</div>
    <div class="group"><div class="item col"><textarea class="input" id="s-notes" style="font-family:var(--font);font-size:13px" placeholder="Tes notes sur cette instance…">${esc(inst.notes || '')}</textarea></div></div>
    <div class="group-title">Actions</div>
    <div class="group">
      <div class="item"><div class="lbl"><div class="t">Dupliquer l’instance</div><div class="d">Crée une copie complète (mods, mondes, réglages)</div></div><button class="btn sm" id="s-dup">${icon('copy', 13)} Dupliquer</button></div>
      <div class="item"><div class="lbl"><div class="t">Exporter</div><div class="d">Sauvegarde l’instance dans un fichier .zip</div></div><button class="btn sm" id="s-exp">${icon('export', 13)} Exporter…</button></div>
      <div class="item"><div class="lbl"><div class="t" style="color:var(--red)">Supprimer l’instance</div><div class="d">Elle sera placée dans la corbeille</div></div><button class="btn sm danger" id="s-del">${icon('trash', 13)} Supprimer…</button></div>
    </div></div>`;

  const save = debounce(async patch => {
    await api.call('instances:update', inst.id, patch);
    await loadInstances();
    renderSidebar();
  }, 400);
  $('#s-ver').addEventListener('click', () => openCreator(inst));
  $('#s-group').addEventListener('input', e => save({ group: e.target.value.trim() }));
  const ramEl = $('#s-ram');
  const setP = () => ramEl.style.setProperty('--p', ((ramEl.value - ramEl.min) / (ramEl.max - ramEl.min) * 100) + '%');
  setP();
  $('#s-ramc').addEventListener('change', e => { $('#s-ramrow').style.display = e.target.checked ? '' : 'none'; save({ maxRam: e.target.checked ? Number(ramEl.value) : null }); });
  ramEl.addEventListener('input', () => { setP(); $('#s-ramv').textContent = ramLabel(Number(ramEl.value)); save({ maxRam: Number(ramEl.value) }); });
  $('#s-java').addEventListener('click', async () => {
    const p = await api.call('java:pick');
    if (!p) return;
    const t = await api.call('java:test', p);
    if (!t.ok) return toast('Java invalide', t.error, 'err');
    await api.call('instances:update', inst.id, { javaPath: p });
    await loadInstances();
    toast('Java configuré', `Version ${t.version}`, 'ok');
    renderTab();
  });
  const ja = $('#s-javaauto');
  if (ja) ja.addEventListener('click', async () => { await api.call('instances:update', inst.id, { javaPath: null }); await loadInstances(); renderTab(); });
  $('#s-jvm').addEventListener('input', e => save({ jvmArgs: e.target.value }));
  const num = v => (Number(v) > 0 ? Number(v) : null);
  $('#s-w').addEventListener('input', e => save({ width: num(e.target.value) }));
  $('#s-h').addEventListener('input', e => save({ height: num(e.target.value) }));
  $('#s-fs').addEventListener('change', e => save({ fullscreen: e.target.checked }));
  $('#s-srv').addEventListener('input', e => save({ joinServer: e.target.value.trim() || null }));
  $('#s-notes').addEventListener('input', e => save({ notes: e.target.value }));
  $('#s-dup').addEventListener('click', async () => { const c = await api.call('instances:duplicate', inst.id); await loadInstances(); go('instance', { instanceId: c.id }); toast('Instance dupliquée', c.name, 'ok'); });
  $('#s-exp').addEventListener('click', () => api.call('instances:export', inst.id).catch(e => toast('Export impossible', e.message, 'err')));
  $('#s-del').addEventListener('click', () => deleteInstance(inst));
}

/* --- Éditeur d'icône --- */
function openIconEditor(inst) {
  let emoji = (inst.icon || {}).emoji || '🌲';
  let colors = (inst.icon || {}).colors || GRADIENTS[0];
  openSheet({
    title: 'Icône de l’instance', cls: 'small',
    body: `<div class="icon-preview" id="ip" style="background:linear-gradient(135deg,${esc(colors[0])},${esc(colors[1])})">${esc(emoji)}</div>
      <div class="emoji-grid">${EMOJIS.map(e => `<button class="${e === emoji ? 'on' : ''}" data-e="${e}">${e}</button>`).join('')}</div>
      <div class="grad-grid">${GRADIENTS.map((g, i) => `<button data-g="${i}" style="background:linear-gradient(135deg,${g[0]},${g[1]})"></button>`).join('')}</div>`,
    foot: `<button class="btn left" id="ip-img">${icon('photo', 14)} Image personnalisée…</button><button class="btn" data-close>Annuler</button><button class="btn primary" id="ip-ok">Enregistrer</button>`,
    onMount: s => {
      const prev = s.$('#ip');
      s.$$('[data-e]').forEach(b => b.addEventListener('click', () => { emoji = b.dataset.e; prev.textContent = emoji; s.$$('[data-e]').forEach(x => x.classList.toggle('on', x === b)); }));
      s.$$('[data-g]').forEach(b => b.addEventListener('click', () => { colors = GRADIENTS[b.dataset.g]; prev.style.background = `linear-gradient(135deg,${colors[0]},${colors[1]})`; s.$$('[data-g]').forEach(x => x.classList.toggle('on', x === b)); }));
      s.$('#ip-ok').addEventListener('click', async () => { await updateInstance(inst.id, { icon: { emoji, colors }, iconFile: null }); s.close(); });
      s.$('#ip-img').addEventListener('click', async () => { const r = await api.call('instances:pickIcon', inst.id); if (r) { await loadInstances(); render(); s.close(); } });
    },
  });
}

/* ===== Création / modification d'instance ===== */
async function openCreator(editInst = null) {
  const sel = {
    name: editInst ? editInst.name : '',
    emoji: editInst ? (editInst.icon || {}).emoji || '🌲' : EMOJIS[Math.floor(Math.random() * 12)],
    colors: editInst ? (editInst.icon || {}).colors || GRADIENTS[0] : GRADIENTS[Math.floor(Math.random() * 7)],
    loader: editInst ? editInst.loader : 'vanilla',
    mc: editInst ? editInst.mcVersion : null,
    loaderVersion: editInst ? editInst.loaderVersion : null,
    snapshots: !!state.settings.showSnapshots,
    vq: '',
  };
  const s = openSheet({
    title: editInst ? 'Modifier la version' : 'Nouvelle instance', cls: 'wide',
    body: `<div class="creator">
      <div>
        <div class="icon-preview" id="cr-prev"></div>
        ${editInst ? '' : `<div class="emoji-grid">${EMOJIS.map(e => `<button data-e="${e}">${e}</button>`).join('')}</div><div class="grad-grid">${GRADIENTS.map((g, i) => `<button data-g="${i}" style="background:linear-gradient(135deg,${g[0]},${g[1]})"></button>`).join('')}</div>`}
      </div>
      <div>
        ${editInst ? '' : `<label class="field-label" style="margin-top:0">Nom</label><input class="input" id="cr-name" placeholder="Ma super instance" value="${esc(sel.name)}">`}
        <label class="field-label" ${editInst ? 'style="margin-top:0"' : ''}>Mod loader</label>
        <div class="loader-cards">${Object.entries(LOADERS).map(([k, l]) => `<button class="loader-card" data-l="${k}" title="${esc(l.desc)}"><span class="e">${l.emoji}</span>${l.name}</button>`).join('')}</div>
        <div class="small muted" id="cr-ldesc" style="margin:8px 2px 0"></div>
        <div style="display:flex;align-items:center;margin:14px 2px 6px;gap:10px"><span class="field-label" style="margin:0">Version de Minecraft</span><div style="flex:1"></div>
          <label class="search" style="width:160px;height:28px">${icon('search', 13)}<input id="cr-vq" placeholder="1.21…"></label>
          <label class="small muted" style="display:flex;gap:6px;align-items:center">Snapshots <span class="switch"><input type="checkbox" id="cr-snap" ${sel.snapshots ? 'checked' : ''}><span></span></span></label></div>
        <div class="version-list" id="cr-vlist"><div class="center"><span class="spinner"></span></div></div>
        <div id="cr-lvwrap" style="display:none"><label class="field-label">Version du loader</label><select class="input" id="cr-lv"></select></div>
      </div></div>`,
    foot: `<button class="btn" data-close>Annuler</button><button class="btn primary" id="cr-ok" disabled>${editInst ? 'Enregistrer' : 'Créer l’instance'}</button>`,
  });

  const prev = s.$('#cr-prev');
  const drawPrev = () => { prev.style.background = `linear-gradient(135deg,${sel.colors[0]},${sel.colors[1]})`; prev.innerHTML = editInst && editInst.iconUrl ? `<img src="${safeImg(editInst.iconUrl)}" style="width:100%;height:100%;object-fit:cover">` : esc(sel.emoji); };
  drawPrev();
  s.$$('[data-e]').forEach(b => { b.classList.toggle('on', b.dataset.e === sel.emoji); b.addEventListener('click', () => { sel.emoji = b.dataset.e; drawPrev(); s.$$('[data-e]').forEach(x => x.classList.toggle('on', x === b)); }); });
  s.$$('[data-g]').forEach(b => { b.classList.toggle('on', GRADIENTS[b.dataset.g] === sel.colors); b.addEventListener('click', () => { sel.colors = GRADIENTS[b.dataset.g]; drawPrev(); s.$$('[data-g]').forEach(x => x.classList.toggle('on', x === b)); }); });
  const nameEl = s.$('#cr-name');
  if (nameEl) { setTimeout(() => nameEl.focus(), 80); nameEl.addEventListener('input', () => { sel.name = nameEl.value; sel.nameTouched = true; validate(); }); }

  const ok = s.$('#cr-ok');
  const validate = () => { ok.disabled = !sel.mc || (sel.loader !== 'vanilla' && !sel.loaderVersion); };

  let versions = null;
  try { versions = await getVersions(); } catch (e) {
    s.$('#cr-vlist').innerHTML = `<div class="empty small">Impossible de charger les versions.<br>${esc(e.message)}</div>`;
    return;
  }

  async function drawVersions() {
    const box = s.$('#cr-vlist');
    let supported = null;
    if (sel.loader !== 'vanilla') {
      box.innerHTML = '<div class="center"><span class="spinner"></span></div>';
      try { supported = await getSupported(sel.loader); } catch (e) { box.innerHTML = `<div class="empty small">${esc(e.message)}</div>`; return; }
    }
    const list = versions.versions.filter(v => (sel.snapshots ? true : v.type === 'release') && (!supported || supported.has(v.id)) && (!sel.vq || v.id.includes(sel.vq)));
    if (!sel.mc || !list.some(v => v.id === sel.mc)) sel.mc = (list.find(v => v.type === 'release') || list[0] || {}).id || null;
    box.innerHTML = list.length ? list.map(v => `<div class="v ${v.id === sel.mc ? 'on' : ''}" data-v="${esc(v.id)}"><span>${esc(v.id)}${v.id === versions.latest.release ? ' <span class="badge" style="margin-left:6px">Dernière</span>' : ''}</span><span class="muted small">${v.type === 'release' ? '' : esc(v.type) + ' · '}${new Date(v.releaseTime).toLocaleDateString('fr')}</span></div>`).join('') : '<div class="empty small">Aucune version</div>';
    const on = box.querySelector('.v.on');
    if (on) on.scrollIntoView({ block: 'center' });
    $$('.v', box).forEach(r => r.addEventListener('click', () => { sel.mc = r.dataset.v; $$('.v', box).forEach(x => x.classList.toggle('on', x === r)); autoName(); drawLoaderVersions(); }));
    autoName();
    drawLoaderVersions();
  }

  async function drawLoaderVersions() {
    const wrap = s.$('#cr-lvwrap');
    const lv = s.$('#cr-lv');
    if (sel.loader === 'vanilla' || !sel.mc) { wrap.style.display = 'none'; sel.loaderVersion = null; validate(); return; }
    wrap.style.display = '';
    lv.innerHTML = '<option>Chargement…</option>';
    ok.disabled = true;
    try {
      const list = await api.call('loaders:versions', sel.loader, sel.mc);
      if (!list.length) { lv.innerHTML = '<option value="">Aucune version disponible</option>'; sel.loaderVersion = null; validate(); return; }
      const best = list.find(v => v.recommended) || list.find(v => v.stable) || list[0];
      const keep = list.some(v => v.id === sel.loaderVersion) && editInst && sel.mc === editInst.mcVersion;
      if (!keep) sel.loaderVersion = best.id;
      lv.innerHTML = list.map(v => `<option value="${esc(v.id)}" ${v.id === sel.loaderVersion ? 'selected' : ''}>${esc(v.label || v.id)}${v.recommended ? ' (recommandée)' : v.stable === false ? ' (bêta)' : ''}</option>`).join('');
    } catch (e) { lv.innerHTML = `<option value="">Erreur : ${esc(e.message)}</option>`; sel.loaderVersion = null; }
    validate();
  }
  s.$('#cr-lv').addEventListener('change', e => { sel.loaderVersion = e.target.value; validate(); });

  function autoName() {
    if (!nameEl || sel.nameTouched) return;
    sel.name = `${LOADERS[sel.loader].name === 'Vanilla' ? 'Minecraft' : LOADERS[sel.loader].name} ${sel.mc || ''}`.trim();
    nameEl.value = sel.name;
  }

  const drawLoaders = () => {
    s.$$('[data-l]').forEach(b => b.classList.toggle('on', b.dataset.l === sel.loader));
    s.$('#cr-ldesc').textContent = LOADERS[sel.loader].desc;
  };
  s.$$('[data-l]').forEach(b => b.addEventListener('click', () => { sel.loader = b.dataset.l; drawLoaders(); drawVersions(); }));
  drawLoaders();
  s.$('#cr-snap').addEventListener('change', e => { sel.snapshots = e.target.checked; drawVersions(); });
  s.$('#cr-vq').addEventListener('input', debounce(e => { sel.vq = e.target.value.trim(); drawVersions(); }, 150));
  drawVersions();

  ok.addEventListener('click', async () => {
    ok.disabled = true;
    try {
      if (editInst) {
        await api.call('instances:update', editInst.id, { mcVersion: sel.mc, loader: sel.loader, loaderVersion: sel.loaderVersion });
        await loadInstances();
        s.close();
        render();
        toast('Version modifiée', `Minecraft ${sel.mc} · ${LOADERS[sel.loader].name}`, 'ok');
      } else {
        const inst = await api.call('instances:create', { name: sel.name || `Minecraft ${sel.mc}`, mcVersion: sel.mc, loader: sel.loader, loaderVersion: sel.loaderVersion, icon: { emoji: sel.emoji, colors: sel.colors } });
        await loadInstances();
        s.close();
        go('instance', { instanceId: inst.id, tab: defaultTab(inst.id) });
        toast('Instance créée', `${inst.name} est prête. Clique sur Jouer !`, 'ok');
      }
    } catch (e) { toast('Erreur', e.message, 'err'); ok.disabled = false; }
  });
}

/* ===== Navigateur Modrinth pour une instance ===== */
function openBrowser(inst, type) {
  const T = CONTENT_TYPES[type];
  const st = { query: '', offset: 0, hits: [], total: 0, sort: 'relevance', installed: new Set() };
  const s = openSheet({
    title: `Ajouter des ${T.label.toLowerCase()} · <span class="muted" style="font-weight:500">${esc(inst.name)}</span>`, cls: 'wide',
    body: `<div class="filters" style="margin-top:4px"><label class="search" style="flex:1;max-width:none">${icon('search', 15)}<input id="b-q" placeholder="Rechercher sur Modrinth…"></label>
      <select class="input" id="b-sort"><option value="relevance">Pertinence</option><option value="downloads">Téléchargements</option><option value="follows">Popularité</option><option value="updated">Mis à jour</option><option value="newest">Nouveautés</option></select></div>
      <div class="small muted" style="margin:0 4px 12px">Compatibles avec Minecraft ${esc(inst.mcVersion)}${type === 'mods' ? ' · ' + esc(LOADERS[inst.loader].name) : ''}</div>
      <div class="results" id="b-res"></div><div class="center" id="b-more" style="padding:16px"></div>`,
    onMount: ctx => setTimeout(() => ctx.$('#b-q').focus(), 80),
  });
  api.call('content:list', inst.id, type).then(list => list.forEach(i => i.projectId && st.installed.add(i.projectId)));
  const run = async (append = false) => {
    if (!append) { st.offset = 0; s.$('#b-res').innerHTML = Array(6).fill('<div class="skeleton"></div>').join(''); }
    try {
      const r = await api.call('modrinth:search', { query: st.query, type: T.modrinth, mcVersion: inst.mcVersion, loader: type === 'mods' ? inst.loader : null, sort: st.sort, offset: st.offset });
      st.hits = append ? st.hits.concat(r.hits) : r.hits;
      st.total = r.total_hits;
      draw();
    } catch (e) { s.$('#b-res').innerHTML = `<div class="empty" style="grid-column:1/-1"><div class="art">📡</div><div class="t">Modrinth est injoignable</div><div>${esc(e.message)}</div></div>`; }
  };
  const draw = () => {
    s.$('#b-res').innerHTML = st.hits.length ? st.hits.map(h => projCard(h, st.installed.has(h.project_id))).join('') : '<div class="empty" style="grid-column:1/-1"><div class="art">🔍</div><div class="t">Aucun résultat</div></div>';
    s.$('#b-more').innerHTML = st.hits.length < st.total ? '<button class="btn" id="b-load">Afficher plus</button>' : '';
    const more = s.$('#b-load');
    if (more) more.addEventListener('click', () => { st.offset += 24; run(true); });
    s.$$('.proj').forEach(card => {
      const pid = card.dataset.pid;
      card.addEventListener('click', async e => {
        const get = e.target.closest('.get-btn');
        if (get) {
          e.stopPropagation();
          if (get.classList.contains('done')) return;
          get.innerHTML = '<span class="spinner" style="width:12px;height:12px"></span>';
          try {
            await api.call('modrinth:install', inst.id, pid, { type: T.modrinth });
            st.installed.add(pid);
            get.classList.add('done');
            get.textContent = 'INSTALLÉ';
            if (state.view === 'instance' && state.tab === type) renderTab();
          } catch (err) { get.textContent = 'OBTENIR'; }
          return;
        }
        openProject(pid, { instance: inst, type: T.modrinth, onInstalled: () => { st.installed.add(pid); draw(); if (state.tab === type) renderTab(); } });
      });
    });
  };
  s.$('#b-q').addEventListener('input', debounce(e => { st.query = e.target.value; run(); }, 350));
  s.$('#b-sort').addEventListener('change', e => { st.sort = e.target.value; run(); });
  run();
}

function projCard(h, installed = false, btnLabel = 'OBTENIR') {
  return `<div class="proj" data-pid="${esc(h.project_id)}" data-type="${esc(h.project_type)}">
    <img class="pi" src="${safeImg(h.icon_url) || 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#8e8e93" opacity=".25"/></svg>')}" alt="">
    <div class="grow"><div class="t">${esc(h.title)}</div><div class="a">par ${esc(h.author)}</div><div class="d">${esc(h.description)}</div>
    <div class="foot"><span>${icon('download', 12)} ${compact(h.downloads)}</span><span>${icon('heart', 12)} ${compact(h.follows)}</span></div></div>
    <div class="get"><button class="get-btn ${installed ? 'done' : ''}">${installed ? 'INSTALLÉ' : btnLabel}</button></div></div>`;
}

/* ===== Fiche d'un projet Modrinth ===== */
async function openProject(projectId, { instance = null, type = null, onInstalled } = {}) {
  const s = openSheet({ title: '', cls: 'wide', body: '<div class="center" style="padding:80px"><span class="spinner"></span></div>' });
  let p;
  try { p = await api.call('modrinth:project', projectId); } catch (e) { s.$('.sheet-body').innerHTML = `<div class="empty"><div class="t">Erreur</div><div>${esc(e.message)}</div></div>`; return; }
  const isPack = p.project_type === 'modpack';
  const head = s.$('.sheet-head .t');
  head.innerHTML = `<div style="display:flex;gap:14px;align-items:center"><img src="${safeImg(p.icon_url)}" style="width:56px;height:56px;border-radius:14px;background:var(--fill)"><div><div>${esc(p.title)}</div><div class="small muted" style="font-weight:500">${compact(p.downloads)} téléchargements · ${esc((p.loaders || []).map(l => LOADERS[l] ? LOADERS[l].name : l).join(', '))}</div></div></div>`;
  s.$('.sheet-body').innerHTML = `
    <div style="display:flex;gap:10px;align-items:center;margin:6px 0 4px;flex-wrap:wrap">
      <button class="btn primary" id="p-inst">${icon('download', 15)} ${isPack ? 'Installer le modpack' : instance ? `Installer dans ${esc(instance.name)}` : 'Installer…'}</button>
      <button class="btn" data-href="https://modrinth.com/${esc(p.project_type)}/${esc(p.slug)}">${icon('link', 14)} Voir sur Modrinth</button>
      <div style="flex:1"></div>
      <span class="small muted">${esc(p.description)}</span>
    </div>
    ${(p.gallery || []).length ? `<div class="gallery">${p.gallery.slice(0, 10).map(g => `<img src="${safeImg(g.url)}" alt="">`).join('')}</div>` : ''}
    <div class="markdown">${markdown(p.body)}</div>`;
  s.$$('.gallery img').forEach(i => i.addEventListener('click', () => lightbox(i.src)));
  s.$('#p-inst').addEventListener('click', async e => {
    if (isPack) return installModpack(p.id, s);
    if (instance) {
      const b = e.currentTarget;
      b.disabled = true;
      try { await api.call('modrinth:install', instance.id, p.id, { type: type || p.project_type }); onInstalled && onInstalled(); s.close(); } catch { b.disabled = false; }
      return;
    }
    chooseInstanceFor(p, s);
  });
}

async function installModpack(projectId, sheet) {
  sheet && sheet.close();
  try {
    const inst = await api.call('modrinth:installModpack', projectId);
    await loadInstances();
    toast('Modpack installé', `${inst.name} est prêt à être lancé`, 'ok');
    go('instance', { instanceId: inst.id, tab: defaultTab(inst.id) });
  } catch (e) { /* déjà signalé */ }
}

function chooseInstanceFor(p, parentSheet) {
  const type = p.project_type;
  const compatible = i => (p.game_versions || []).includes(i.mcVersion) && (type !== 'mod' || (p.loaders || []).includes(i.loader) || (i.loader === 'quilt' && p.loaders.includes('fabric')));
  const list = [...state.instances].sort((a, b) => compatible(b) - compatible(a));
  if (!list.length) return toast('Aucune instance', 'Crée d’abord une instance', 'err');
  openSheet({
    title: `Installer ${esc(p.title)} dans…`, cls: 'small',
    body: `<div class="inst-list" style="box-shadow:none;background:transparent;padding:0">${list.map(i => `<div class="inst-row" data-id="${esc(i.id)}" style="${compatible(i) ? '' : 'opacity:.45'}"><div class="ico" style="${instBg(i)}">${i.iconUrl ? `<img src="${safeImg(i.iconUrl)}">` : esc((i.icon || {}).emoji || '🌲')}</div><div class="grow"><div class="t">${esc(i.name)}</div><div class="s">${esc(i.mcVersion)} · ${esc(LOADERS[i.loader].name)}${compatible(i) ? '' : ' · non compatible'}</div></div>${compatible(i) ? icon('chevron', 15, 'muted') : ''}</div>`).join('')}</div>`,
    onMount: s => s.$$('.inst-row').forEach(r => r.addEventListener('click', async () => {
      const inst = state.instances.find(i => i.id === r.dataset.id);
      if (!compatible(inst)) return toast('Version incompatible', `${p.title} n’existe pas pour ${inst.mcVersion} / ${LOADERS[inst.loader].name}`, 'err');
      s.close();
      parentSheet && parentSheet.close();
      api.call('modrinth:install', inst.id, p.id, { type }).catch(() => {});
    })),
  });
}

/* ===== Découvrir ===== */
async function viewDiscover(view) {
  const d = state.discover;
  const types = [['modpack', '📦 Modpacks'], ['mod', '🧩 Mods'], ['resourcepack', '🎨 Packs de ressources'], ['shader', '✨ Shaders']];
  view.innerHTML = `
    <div class="filters">
      <div class="segmented glassy lg">${types.map(([k, l]) => `<button class="${d.type === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
    </div>
    <div class="filters">
      <label class="search" style="width:320px">${icon('search', 15)}<input id="d-q" placeholder="Rechercher sur Modrinth" value="${esc(d.query)}"></label>
      <select class="input" id="d-mc"><option value="">Toutes les versions</option></select>
      ${d.type === 'mod' || d.type === 'modpack' ? `<select class="input" id="d-l"><option value="">Tous les loaders</option>${['fabric', 'quilt', 'forge', 'neoforge'].map(l => `<option value="${l}" ${d.loader === l ? 'selected' : ''}>${LOADERS[l].name}</option>`).join('')}</select>` : ''}
      <select class="input" id="d-sort">${[['relevance', 'Pertinence'], ['downloads', 'Téléchargements'], ['follows', 'Popularité'], ['updated', 'Mis à jour'], ['newest', 'Nouveautés']].map(([k, l]) => `<option value="${k}" ${d.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </div>
    <div class="results" id="d-res">${Array(9).fill('<div class="skeleton"></div>').join('')}</div>
    <div class="center" id="d-more" style="padding:20px"></div>`;
  $$('[data-t]', view).forEach(b => b.addEventListener('click', () => { d.type = b.dataset.t; d.offset = 0; d.hits = []; viewDiscover(view); }));
  $('#d-q').addEventListener('input', debounce(e => { d.query = e.target.value; search(); }, 350));
  $('#d-sort').addEventListener('change', e => { d.sort = e.target.value; search(); });
  const dl = $('#d-l');
  if (dl) dl.addEventListener('change', e => { d.loader = e.target.value; search(); });
  getVersions().then(v => {
    const sel = $('#d-mc');
    if (!sel) return;
    sel.innerHTML += v.versions.filter(x => x.type === 'release').map(x => `<option ${x.id === d.mc ? 'selected' : ''}>${esc(x.id)}</option>`).join('');
    sel.addEventListener('change', e => { d.mc = e.target.value; search(); });
  }).catch(() => {});

  async function search(append = false) {
    if (!append) d.offset = 0;
    try {
      const r = await api.call('modrinth:search', { query: d.query, type: d.type, mcVersion: d.mc || null, loader: d.loader || null, sort: d.sort, offset: d.offset });
      d.hits = append ? d.hits.concat(r.hits) : r.hits;
      d.total = r.total_hits;
      draw();
    } catch (e) {
      const res = $('#d-res');
      if (res) res.innerHTML = `<div class="empty" style="grid-column:1/-1"><div class="art">📡</div><div class="t">Modrinth est injoignable</div><div>${esc(e.message)}</div></div>`;
    }
  }
  function draw() {
    const res = $('#d-res');
    if (!res) return;
    res.innerHTML = d.hits.length ? d.hits.map((h, i) => projCard(h, false, d.type === 'modpack' ? 'INSTALLER' : 'OBTENIR').replace('class="proj"', `class="proj" style="animation-delay:${(i % 24) * 25}ms"`)).join('') : '<div class="empty" style="grid-column:1/-1"><div class="art">🔍</div><div class="t">Aucun résultat</div></div>';
    $('#d-more').innerHTML = d.hits.length < d.total ? '<button class="btn" id="d-load">Afficher plus</button>' : '';
    const more = $('#d-load');
    if (more) more.addEventListener('click', () => { d.offset += 24; search(true); });
    $$('.proj', res).forEach(card => card.addEventListener('click', async e => {
      const pid = card.dataset.pid;
      if (e.target.closest('.get-btn')) {
        e.stopPropagation();
        if (d.type === 'modpack') return installModpack(pid);
        const p = await api.call('modrinth:project', pid);
        return chooseInstanceFor(p);
      }
      openProject(pid);
    }));
  }
  if (d.hits.length) draw(); else search();
}

/* ===== Comptes ===== */
async function addMicrosoft() {
  try {
    const acc = await api.call('accounts:addMicrosoft');
    await loadAccounts();
    render();
    toast('Compte ajouté', `Bienvenue ${acc.name} !`, 'ok');
  } catch (e) {
    if (!/closed|gui/i.test(e.message)) toast('Connexion impossible', e.message, 'err');
  }
}
async function addOffline() {
  const name = await promptDialog({ title: 'Compte hors ligne', message: 'Choisis un pseudo. Tu pourras jouer en solo et sur les serveurs qui acceptent les comptes non officiels.', placeholder: 'Pseudo', ok: 'Ajouter', emoji: '🎮' });
  if (!name) return;
  try { await api.call('accounts:addOffline', name); await loadAccounts(); render(); toast('Compte ajouté', name, 'ok'); } catch (e) { toast('Pseudo invalide', e.message, 'err'); }
}

function viewAccounts(view) {
  const { accounts, active } = state.accounts;
  view.innerHTML = `<div class="settings-wrap">
    ${accounts.length ? `<div class="group-title">Tes comptes</div><div style="display:flex;flex-direction:column;gap:10px">${accounts.map((a, i) => `
      <div class="acc-card ${a.id === active ? 'on' : ''}" data-id="${esc(a.id)}" style="animation-delay:${i * 40}ms">
        <img class="avatar lg" src="${esc(avatarUrl(a))}" alt="">
        <div class="grow"><div class="t">${esc(a.name)}</div><div class="s">${a.type === 'msa' ? `${icon('microsoft', 12)} Compte Microsoft` : `${icon('person', 12)} Hors ligne`}${a.id === active ? ' · <b style="color:var(--accent)">Actif</b>' : ''}</div></div>
        ${a.id === active ? '' : '<button class="btn sm" data-use>Utiliser</button>'}
        <button class="icon-btn plain sm" data-rm title="Retirer">${icon('trash', 15)}</button>
      </div>`).join('')}</div>` : `<div class="empty" style="padding:30px 0 10px"><div class="art">👋</div><div class="t">Connecte-toi pour jouer</div><div>Ajoute ton compte Microsoft pour accéder au multijoueur et à ton skin.</div></div>`}
    <div class="group-title">Ajouter un compte</div>
    <div class="acc-big" style="margin-top:0">
      <button class="acc-add" id="a-ms"><div class="sym" style="background:#fff;box-shadow:var(--shadow-sm)">${icon('microsoft', 16)}</div><div class="t">Compte Microsoft</div><div class="d">Le compte officiel avec lequel tu as acheté Minecraft. Une fenêtre de connexion sécurisée Microsoft va s’ouvrir.</div></button>
      <button class="acc-add" id="a-off"><div class="sym" style="background:var(--orange)">${icon('person', 16)}</div><div class="t">Compte hors ligne</div><div class="d">Juste un pseudo, sans mot de passe. Pour jouer en solo ou en réseau local.</div></button>
    </div>
    <p class="small muted" style="margin:16px 6px">Tes identifiants ne passent jamais par Lumen : la connexion se fait directement chez Microsoft, et le jeton de session est chiffré sur ton ordinateur.</p></div>`;
  $('#a-ms').addEventListener('click', addMicrosoft);
  $('#a-off').addEventListener('click', addOffline);
  $$('.acc-card', view).forEach(c => {
    const id = c.dataset.id;
    const use = $('[data-use]', c);
    if (use) use.addEventListener('click', async () => { await api.call('accounts:setActive', id); await loadAccounts(); render(); });
    $('[data-rm]', c).addEventListener('click', async () => {
      const a = accounts.find(x => x.id === id);
      if (await confirmDialog({ title: `Retirer ${a.name} ?`, message: 'Tu pourras le rajouter plus tard.', ok: 'Retirer', danger: true, emoji: '👤' })) {
        await api.call('accounts:remove', id); await loadAccounts(); render();
      }
    });
  });
}

/* ===== Réglages ===== */
async function viewSettings(view) {
  const s = state.settings;
  const total = state.info.totalRam || 8192;
  const maxR = Math.max(2048, Math.floor(total * 0.85 / 512) * 512);
  const javas = await api.call('java:list').catch(() => []);
  view.innerHTML = `<div class="settings-wrap">
    <div class="group-title">Apparence</div>
    <div class="group">
      <div class="item"><div class="sym" style="background:var(--indigo)">${icon('paint', 16)}</div><div class="lbl"><div class="t">Thème</div></div><div class="ctl"><div class="segmented" id="st-theme">${[['auto', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre']].map(([k, l]) => `<button class="${s.theme === k ? 'on' : ''}" data-v="${k}">${l}</button>`).join('')}</div></div></div>
      <div class="item"><div class="sym" style="background:var(--pink)">${icon('sparkles', 16)}</div><div class="lbl"><div class="t">Couleur d’accentuation</div></div><div class="ctl"><div class="accent-dots">${ACCENTS.map(c => `<button data-c="${c}" class="${s.accent === c ? 'on' : ''}" style="background:${c};color:${c}"></button>`).join('')}</div></div></div>
      <div class="item"><div class="sym" style="background:var(--teal)">${icon('photo', 16)}</div><div class="lbl"><div class="t">Fond d’écran</div></div><div class="ctl"><div class="wall-opts">${Object.entries(WALLPAPERS).map(([k, [n, a, b]]) => `<button data-w="${k}" class="${s.wallpaper === k ? 'on' : ''}" style="background:linear-gradient(135deg,${a},${b})"><span>${n}</span></button>`).join('')}</div></div></div>
      <div class="item"><div class="sym" style="background:var(--purple)">${icon('refresh', 16)}</div><div class="lbl"><div class="t">Animations du fond</div><div class="d">Désactive-les pour économiser la batterie</div></div><div class="ctl"><label class="switch"><input type="checkbox" id="st-anim" ${s.reduceMotion ? '' : 'checked'}><span></span></label></div></div>
    </div>
    <div class="group-title">Jeu</div>
    <div class="group">
      <div class="item col"><div style="display:flex;align-items:center;gap:14px"><div class="sym" style="background:var(--green)">${icon('sliders', 16)}</div><div class="lbl"><div class="t">Mémoire allouée par défaut</div><div class="d">Ton ordinateur a ${ramLabel(total)} de RAM. 4 à 6 Go suffisent pour la plupart des modpacks.</div></div><div class="ram-val" id="st-ramv">${ramLabel(s.maxRam)}</div></div>
        <input type="range" id="st-ram" min="1024" max="${maxR}" step="512" value="${s.maxRam}"></div>
      <div class="item"><div class="sym" style="background:var(--blue)">${icon('photo', 16)}</div><div class="lbl"><div class="t">Résolution par défaut</div></div><div class="ctl"><input class="input" style="width:80px" id="st-w" placeholder="854" value="${esc(s.width || '')}"> × <input class="input" style="width:80px" id="st-h" placeholder="480" value="${esc(s.height || '')}"></div></div>
      <div class="item"><div class="sym" style="background:var(--orange)">${icon('arrowUp', 16)}</div><div class="lbl"><div class="t">Masquer le launcher pendant le jeu</div><div class="d">Il réapparaît automatiquement quand tu quittes Minecraft</div></div><div class="ctl"><label class="switch"><input type="checkbox" id="st-close" ${s.closeOnLaunch ? 'checked' : ''}><span></span></label></div></div>
      <div class="item"><div class="sym" style="background:var(--red)">${icon('warning', 16)}</div><div class="lbl"><div class="t">Afficher les snapshots</div><div class="d">Versions de test de Minecraft, parfois instables</div></div><div class="ctl"><label class="switch"><input type="checkbox" id="st-snap" ${s.showSnapshots ? 'checked' : ''}><span></span></label></div></div>
    </div>
    <div class="group-title">Java</div>
    <div class="group">
      <div class="item"><div class="sym" style="background:#e76f00">${icon('coffee', 16)}</div><div class="lbl"><div class="t">Java automatique</div><div class="d">${s.javaPath ? 'Désactivé : ' + esc(s.javaPath) : 'Lumen télécharge la bonne version de Java pour chaque instance (8, 17, 21…)'}</div></div><div class="ctl">${s.javaPath ? '<button class="btn sm" id="st-jauto">Réactiver</button>' : ''}<button class="btn sm" id="st-jpick">Java personnalisé…</button></div></div>
      ${javas.map(j => `<div class="item"><div class="lbl"><div class="t">Java ${j.major}</div><div class="d selectable">${esc(j.path)}</div></div><span class="badge vanilla">Installé</span></div>`).join('')}
      <div class="item col"><div class="lbl"><div class="t">Arguments JVM par défaut</div><div class="d">Appliqués à toutes les instances qui n’en définissent pas</div></div><textarea class="input" id="st-jvm" placeholder="-XX:+UseG1GC">${esc(s.jvmArgs || '')}</textarea></div>
    </div>
    <div class="group-title">Avancé</div>
    <div class="group">
      <div class="item"><div class="sym" style="background:var(--teal)">${icon('download', 16)}</div><div class="lbl"><div class="t">Téléchargements simultanés</div></div><div class="ctl"><select class="input" style="width:90px" id="st-thr">${[4, 8, 16, 32].map(n => `<option ${s.downloadThreads === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
      <div class="item"><div class="sym" style="background:#8e8e93">${icon('folder', 16)}</div><div class="lbl"><div class="t">Dossier des données</div><div class="d selectable">${esc(state.info.dataDir)}</div></div><div class="ctl"><button class="btn sm" id="st-data">Ouvrir</button></div></div>
    </div>
    <div class="group-title">À propos</div>
    <div class="group"><div class="item"><div class="sym" style="background:linear-gradient(135deg,var(--accent),#bf5af2)">${icon('cube', 16)}</div><div class="lbl"><div class="t">Lumen Launcher ${esc(state.info.version)}</div><div class="d">Launcher Minecraft libre. Mods et modpacks fournis par Modrinth. Non affilié à Mojang ou Microsoft.</div></div></div>
      <div class="item"><div class="sym" style="background:var(--green)">${icon('download', 16)}</div><div class="lbl"><div class="t">Mises à jour</div><div class="d" id="up-desc">${esc(updateText())}</div></div><div class="ctl"><button class="btn sm" id="up-check">${icon('refresh', 13)} Rechercher</button></div></div></div>
  </div>`;
  $$('#st-theme button').forEach(b => b.addEventListener('click', async () => { await saveSettings({ theme: b.dataset.v }); viewSettings(view); }));
  $$('[data-c]', view).forEach(b => b.addEventListener('click', async () => { await saveSettings({ accent: b.dataset.c }); viewSettings(view); renderSidebar(); }));
  $$('[data-w]', view).forEach(b => b.addEventListener('click', async () => { await saveSettings({ wallpaper: b.dataset.w }); viewSettings(view); }));
  $('#st-anim').addEventListener('change', async e => { await saveSettings({ reduceMotion: !e.target.checked }); document.body.classList.toggle('reduce-motion', !e.target.checked); });
  const ram = $('#st-ram');
  const setP = () => ram.style.setProperty('--p', ((ram.value - ram.min) / (ram.max - ram.min) * 100) + '%');
  setP();
  const saveD = debounce(p => saveSettings(p), 300);
  ram.addEventListener('input', () => { setP(); $('#st-ramv').textContent = ramLabel(Number(ram.value)); saveD({ maxRam: Number(ram.value) }); });
  const num = v => (Number(v) > 0 ? Number(v) : null);
  $('#st-w').addEventListener('input', e => saveD({ width: num(e.target.value) }));
  $('#st-h').addEventListener('input', e => saveD({ height: num(e.target.value) }));
  $('#st-close').addEventListener('change', e => saveSettings({ closeOnLaunch: e.target.checked }));
  $('#st-snap').addEventListener('change', e => saveSettings({ showSnapshots: e.target.checked }));
  $('#st-jvm').addEventListener('input', e => saveD({ jvmArgs: e.target.value }));
  $('#st-thr').addEventListener('change', e => saveSettings({ downloadThreads: Number(e.target.value) }));
  $('#st-data').addEventListener('click', () => api.call('shell:openData'));
  $('#st-jpick').addEventListener('click', async () => {
    const p = await api.call('java:pick');
    if (!p) return;
    const t = await api.call('java:test', p);
    if (!t.ok) return toast('Java invalide', t.error, 'err');
    await saveSettings({ javaPath: p });
    toast('Java configuré', `Version ${t.version}`, 'ok');
    viewSettings(view);
  });
  const ja = $('#st-jauto');
  if (ja) ja.addEventListener('click', async () => { await saveSettings({ javaPath: '' }); viewSettings(view); });
}

/* ---------- Mises à jour ---------- */
state.update = { state: 'idle' };
function updateText() {
  const u = state.update;
  return {
    checking: 'Recherche en cours…',
    downloading: `Téléchargement de la version ${u.version || ''}… ${u.progress ? Math.round(u.progress * 100) + ' %' : ''}`,
    ready: `Version ${u.version} prête : elle s’installera au prochain redémarrage.`,
    manual: `La version ${u.version} est disponible.`,
    uptodate: 'Tu as la dernière version.',
    error: `Vérification impossible : ${u.error || ''}`,
    dev: 'Mode développement : pas de mise à jour automatique.',
  }[u.state] || (u.auto ? 'Lumen se met à jour tout seul.' : 'Lumen te prévient quand une nouvelle version sort.');
}
function updatePill() {
  const u = state.update;
  if (u.state === 'ready') return `<button class="update-pill ready" data-update>${icon('arrowUp', 14)}<span>Redémarrer pour passer en ${esc(u.version)}</span></button>`;
  if (u.state === 'manual') return `<button class="update-pill" data-update>${icon('download', 14)}<span>Version ${esc(u.version)} disponible</span></button>`;
  return '';
}
api.on('update', u => {
  const before = state.update.state;
  state.update = u;
  if (u.state === 'ready' && before !== 'ready') toast('Mise à jour prête', `Lumen ${u.version} s’installera quand tu redémarreras le launcher.`, 'ok');
  if (u.state === 'manual' && before !== 'manual') toast('Nouvelle version de Lumen', `La version ${u.version} est sortie : clique sur la pastille en bas à gauche.`, 'info');
  renderSidebar();
  const d = $('#up-desc');
  if (d) d.textContent = updateText();
});
document.addEventListener('click', async e => {
  if (!e.target.closest('#up-check')) return;
  const u = await api.call('update:check').catch(err => ({ state: 'error', error: err.message }));
  state.update = { ...state.update, ...u };
  const d = $('#up-desc');
  if (d) d.textContent = updateText();
});

/* ---------- Raccourcis clavier ---------- */
document.addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey;
  if (e.key === 'Escape') {
    const bds = $$('.sheet-backdrop');
    const lb = $('.lightbox');
    if (lb) return lb.remove();
    if (bds.length) { bds[bds.length - 1].dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return; }
    closeMenu();
  }
  if (!mod) return;
  if (e.key === 'n') { e.preventDefault(); if (state.view.startsWith('bedrock') && state.bedrockStatus && state.bedrockStatus.supported) openBedrockCreator(); else openCreator(); }
  if (e.key === 'f') { e.preventDefault(); const s = $('#toolbar input, #view .search input'); if (s) s.focus(); }
  if (e.key === ',') { e.preventDefault(); go('settings'); }
  if (e.key === '1') go('library');
  if (e.key === '2') go('servers');
  if (e.key === '3') go('discover');
  if (e.key === '4') go('bedrock');
});

/* ---------- Démarrage ---------- */
// Démarre une fois tous les scripts chargés (servers-ui.js compris)
window.addEventListener('DOMContentLoaded', async function boot() {
  document.body.classList.toggle('focused', document.hasFocus());
  [state.info, state.settings] = await Promise.all([api.call('app:info'), api.call('settings:get')]);
  document.body.classList.toggle('reduce-motion', !!state.settings.reduceMotion);
  applyTheme();
  await Promise.all([loadInstances(), loadAccounts(), loadServers(), loadBedrock(), api.call('update:state').then(u => { state.update = u; }).catch(() => {})]);
  render();
  getVersions().catch(() => {}); // précharge la liste des versions
});
