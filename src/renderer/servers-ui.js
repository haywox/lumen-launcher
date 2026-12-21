/* ==========================================================================
   Lumen Launcher — serveurs
   ========================================================================== */
const SERVER_TYPES = {
  vanilla: { name: 'Vanilla', emoji: '🍦', desc: 'Le serveur officiel de Mojang, sans mods ni plugins' },
  paper: { name: 'Paper', emoji: '📄', desc: 'Ultra performant, compatible avec des milliers de plugins' },
  fabric: { name: 'Fabric', emoji: '🧵', desc: 'Pour jouer avec des mods Fabric entre amis' },
  forge: { name: 'Forge', emoji: '🔨', desc: 'Pour les gros modpacks Forge' },
  neoforge: { name: 'NeoForge', emoji: '🦊', desc: 'Pour les modpacks NeoForge récents' },
};
const STATE_LABEL = { stopped: 'Éteint', preparing: 'Préparation…', starting: 'Démarrage…', running: 'En ligne', stopping: 'Arrêt…' };
const SERVER_EMOJIS = ['🏰', '⚔️', '🌍', '🏝️', '🔥', '💎', '🐉', '🛡️', '🌲', '🚀', '🎮', '👑', '🏔️', '🌋', '🧱', '🌙', '⚙️', '🎃'];

async function loadServers() {
  state.servers = await api.call('servers:list');
}
const currentServer = () => state.servers.find(x => x.id === state.serverId);
const srvBusy = x => x && x.state !== 'stopped';
function statusPill(x) {
  const n = (x.players || []).length;
  return `<span class="status-pill ${esc(x.state)}">${STATE_LABEL[x.state] || x.state}${x.state === 'running' ? ` · ${n} joueur${n > 1 ? 's' : ''}` : ''}</span>`;
}

api.on('server', ev => {
  const id = ev.serverId;
  if (ev.type === 'log') {
    (state.serverLogs[id] = state.serverLogs[id] || []).push(ev);
    if (state.serverLogs[id].length > 5000) state.serverLogs[id].splice(0, 1000);
    if (state.view === 'server' && state.serverId === id && state.serverTab === 'console') appendServerLog(ev);
    return;
  }
  const x = state.servers.find(s => s.id === id);
  if (!x) return;
  if (ev.type === 'state') {
    x.state = ev.state;
    x.players = ev.players || [];
    if (ev.state === 'running') toast(`${x.name} est en ligne`, `Adresse : localhost${x.port !== 25565 ? ':' + x.port : ''}`, 'ok');
    if (ev.state === 'stopped' && ev.crashed) toast(`${x.name} s'est arrêté`, 'Regarde la console pour comprendre pourquoi.', 'err');
    if (ev.state === 'stopped') loadServers().then(refreshServers);
    refreshServerConsole(id);
  }
  if (ev.type === 'players') {
    const before = x.players || [];
    x.players = ev.players;
    const joined = ev.players.find(p => !before.includes(p));
    if (joined) toast(`${joined} a rejoint ${x.name}`, '', 'ok');
  }
  refreshServers();
});

function refreshServers() {
  renderSidebar();
  if (state.view === 'servers') { renderToolbar(); renderView(); }
  if (state.view === 'server') { renderServerHead(); if (state.serverTab === 'players') renderServerTab(); }
}
function refreshServerConsole(id) {
  if (state.view === 'server' && state.serverId === id && state.serverTab === 'console') renderServerTab();
}

async function startServer(id) {
  const x = state.servers.find(s => s.id === id);
  if (!x || srvBusy(x)) return;
  x.state = 'preparing';
  state.serverLogs[id] = [];
  refreshServers();
  try { await api.call('servers:start', id); } catch (e) { toast('Démarrage impossible', e.message, 'err'); }
}
async function stopServer(id) {
  try { await api.call('servers:stop', id); } catch (e) { toast('Erreur', e.message, 'err'); }
}
async function command(id, cmd) {
  try { await api.call('servers:command', id, cmd); return true; } catch (e) { toast('Le serveur est éteint', 'Démarre-le pour utiliser cette action.', 'err'); return false; }
}

// Lance une instance compatible et se connecte directement au serveur
async function joinServer(x) {
  const addr = `localhost:${x.port}`;
  const modded = ['fabric', 'forge', 'neoforge'].includes(x.type);
  let inst = state.instances.find(i => i.mcVersion === x.mcVersion && (modded ? i.loader === x.type : i.loader === 'vanilla'))
    || (!modded && state.instances.find(i => i.mcVersion === x.mcVersion));
  if (!inst) {
    const ok = await confirmDialog({ title: 'Créer une instance pour rejoindre ?', message: `Il te faut Minecraft ${x.mcVersion}${modded ? ' avec ' + SERVER_TYPES[x.type].name : ''}. Lumen peut créer l’instance et te connecter directement.`, ok: 'Créer et jouer', emoji: '🎮' });
    if (!ok) return;
    let loaderVersion = null;
    if (modded) {
      if (x.loaderVersion && x.type !== 'paper') loaderVersion = x.loaderVersion;
      else { const l = await api.call('loaders:versions', x.type, x.mcVersion); loaderVersion = (l.find(v => v.recommended) || l.find(v => v.stable) || l[0]).id; }
    }
    inst = await api.call('instances:create', { name: `${x.name} (client)`, mcVersion: x.mcVersion, loader: modded ? x.type : 'vanilla', loaderVersion, icon: x.icon });
    await loadInstances();
    renderSidebar();
  }
  if (modded) toast('Pense aux mods', 'Les joueurs doivent avoir les mêmes mods que le serveur dans leur instance.');
  if (!state.accounts.accounts.length) return togglePlay(inst.id);
  state.preparing.add(inst.id);
  refreshPlayState();
  try { await api.call('game:launch', inst.id, { joinServer: addr }); } catch (e) { toast('Impossible de lancer le jeu', e.message, 'err'); }
  finally { state.preparing.delete(inst.id); refreshPlayState(); }
}

/* ===== Liste des serveurs ===== */
function viewServers(view) {
  if (!state.servers.length) {
    view.innerHTML = `<div class="empty" style="padding-top:12vh"><div class="art">🏰</div><div class="t">Crée ton propre serveur</div><div>Héberge un monde pour toi et tes amis en quelques clics :<br>Vanilla, Paper avec plugins, ou avec des mods.</div>
      <button class="btn primary lg" id="e-srv">${icon('plus', 17)} Nouveau serveur</button></div>`;
    $('#e-srv').addEventListener('click', () => openServerCreator());
    return;
  }
  view.innerHTML = `<div class="srv-grid" style="margin-top:6px">${state.servers.map((x, n) => {
    const busy = srvBusy(x);
    return `<div class="srv-card" data-id="${esc(x.id)}" style="animation-delay:${n * 40}ms">
      <div class="top"><div class="ico" style="${instBg(x)}">${esc((x.icon || {}).emoji || '🏰')}</div>
        <div style="min-width:0;flex:1"><div class="t">${esc(x.name)}</div><div class="s"><span class="badge ${x.type === 'paper' ? 'vanilla' : esc(x.type)}">${esc(SERVER_TYPES[x.type].name)}</span>${esc(x.mcVersion)}</div></div></div>
      <div class="bottom">${statusPill(x)}<div style="flex:1"></div>
        <button class="icon-btn plain sm" data-more>${icon('ellipsis', 16)}</button>
        <button class="btn sm ${busy ? 'danger filled' : 'green'}" data-toggle ${x.state === 'preparing' || x.state === 'stopping' ? 'disabled' : ''}>${icon(busy ? 'stop' : 'play', 12)} ${busy ? 'Arrêter' : 'Démarrer'}</button></div>
    </div>`;
  }).join('')}</div>`;
  $$('.srv-card', view).forEach(c => {
    const x = state.servers.find(s => s.id === c.dataset.id);
    c.addEventListener('click', e => {
      if (e.target.closest('[data-toggle]')) { e.stopPropagation(); return srvBusy(x) ? stopServer(x.id) : startServer(x.id); }
      if (e.target.closest('[data-more]')) { e.stopPropagation(); return serverMenu(x, e.clientX, e.clientY); }
      go('server', { serverId: x.id, serverTab: 'console' });
    });
    c.addEventListener('contextmenu', e => { e.preventDefault(); serverMenu(x, e.clientX, e.clientY); });
  });
}

function serverMenu(x, px, py) {
  const busy = srvBusy(x);
  showMenu(px, py, [
    { label: busy ? 'Arrêter' : 'Démarrer', icon: busy ? 'stop' : 'play', action: () => (busy ? stopServer(x.id) : startServer(x.id)) },
    { label: 'Rejoindre en jeu', icon: 'compass', action: () => joinServer(x) },
    { label: 'Ouvrir', icon: 'chevron', action: () => go('server', { serverId: x.id, serverTab: 'console' }) },
    '-',
    { label: 'Ouvrir le dossier', icon: 'folder', action: () => api.call('servers:openFolder', x.id) },
    '-',
    { label: 'Supprimer…', icon: 'trash', danger: true, action: () => deleteServer(x) },
  ]);
}

async function deleteServer(x) {
  if (!await confirmDialog({ title: `Supprimer « ${x.name} » ?`, message: 'Le serveur et son monde seront placés dans la corbeille.', ok: 'Supprimer', danger: true, emoji: '🗑️' })) return;
  try { await api.call('servers:delete', x.id); await loadServers(); go('servers'); toast('Serveur supprimé', x.name, 'ok'); } catch (e) { toast('Suppression impossible', e.message, 'err'); }
}

/* ===== Détail d'un serveur ===== */
function viewServer(view) {
  const x = currentServer();
  if (!x) return go('servers');
  const modded = x.type !== 'vanilla';
  const tabs = [['console', 'terminal', 'Console'], ['players', 'person', 'Joueurs'], ['settings', 'sliders', 'Réglages'], ...(modded ? [['content', x.type === 'paper' ? 'puzzle' : 'puzzle', x.type === 'paper' ? 'Plugins' : 'Mods']] : []), ['world', 'globe', 'Monde']];
  if (!tabs.some(t => t[0] === state.serverTab)) state.serverTab = 'console';
  view.innerHTML = `<div id="shead"></div>
    <div class="tabs-bar"><div class="segmented glassy lg">${tabs.map(([k, ic, l]) => `<button class="${state.serverTab === k ? 'on' : ''}" data-tab="${k}">${icon(ic, 14)} ${l}</button>`).join('')}</div></div>
    <div id="stab" class="fade-in"></div>`;
  renderServerHead();
  $$('[data-tab]', view).forEach(b => b.addEventListener('click', () => { state.serverTab = b.dataset.tab; viewServer(view); }));
  renderServerTab();
}

async function renderServerHead() {
  const el = $('#shead');
  const x = currentServer();
  if (!el || !x) return;
  const busy = srvBusy(x);
  if (!x.addresses) { try { Object.assign(x, await api.call('servers:get', x.id)); } catch {} }
  const local = `localhost${x.port !== 25565 ? ':' + x.port : ''}`;
  const lan = (x.addresses || [])[0];
  el.innerHTML = `<div class="detail-head">
    <div class="ico" style="${instBg(x)}" id="sico" title="Changer l’icône">${esc((x.icon || {}).emoji || '🏰')}<div class="edit">Modifier</div></div>
    <div style="min-width:0">
      <div class="name selectable" contenteditable="true" spellcheck="false" id="srv-name">${esc(x.name)}</div>
      <div class="chips-line">${statusPill(x)}<span class="badge">${esc(SERVER_TYPES[x.type].emoji)} ${esc(SERVER_TYPES[x.type].name)}</span><span class="badge">Minecraft ${esc(x.mcVersion)}</span><span class="badge">${ramLabel(x.ram)}</span></div>
      <div class="chips-line">
        <button class="addr" data-copy="${esc(local)}" title="Copier">${icon('house', 12)} ${esc(local)}</button>
        ${lan ? `<button class="addr" data-copy="${esc(lan + (x.port !== 25565 ? ':' + x.port : ''))}" title="Adresse pour tes amis sur le même Wi-Fi">${icon('globe', 12)} ${esc(lan)}${x.port !== 25565 ? ':' + x.port : ''}</button>` : ''}
      </div>
    </div>
    <div class="actions">
      <button class="icon-btn" id="sh-folder" title="Ouvrir le dossier">${icon('folder', 17)}</button>
      <button class="icon-btn" id="sh-more" title="Plus">${icon('ellipsis', 17)}</button>
      <button class="btn lg" id="sh-join" title="Lancer Minecraft et se connecter">${icon('compass', 16)} Rejoindre</button>
      <button class="btn play-big ${busy ? 'danger filled' : 'green'}" id="sh-toggle" ${x.state === 'preparing' || x.state === 'stopping' ? 'disabled' : ''}>${x.state === 'preparing' ? '<span class="spinner" style="border-top-color:#fff"></span> Préparation…' : x.state === 'stopping' ? 'Arrêt…' : `${icon(busy ? 'stop' : 'play', 17)} ${busy ? 'Arrêter' : 'Démarrer'}`}</button>
    </div></div>`;
  const nameEl = $('#srv-name');
  nameEl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); nameEl.blur(); } });
  nameEl.addEventListener('blur', async () => {
    const v = nameEl.textContent.trim();
    if (v && v !== x.name) { await api.call('servers:update', x.id, { name: v }); x.name = v; renderSidebar(); renderToolbar(); } else nameEl.textContent = x.name;
  });
  $$('[data-copy]', el).forEach(b => b.addEventListener('click', () => { navigator.clipboard.writeText(b.dataset.copy); toast('Adresse copiée', b.dataset.copy, 'ok'); }));
  $('#sh-toggle').addEventListener('click', () => (srvBusy(x) ? stopServer(x.id) : startServer(x.id)));
  $('#sh-join').addEventListener('click', () => joinServer(x));
  $('#sh-folder').addEventListener('click', () => api.call('servers:openFolder', x.id));
  $('#sh-more').addEventListener('click', e => serverMenu(x, e.clientX - 180, e.clientY + 14));
  $('#sico').addEventListener('click', () => openServerIcon(x));
}

function openServerIcon(x) {
  let emoji = (x.icon || {}).emoji || '🏰';
  let colors = (x.icon || {}).colors || GRADIENTS[2];
  openSheet({
    title: 'Icône du serveur', cls: 'small',
    body: `<div class="icon-preview" id="ip" style="background:linear-gradient(135deg,${esc(colors[0])},${esc(colors[1])})">${esc(emoji)}</div>
      <div class="emoji-grid">${SERVER_EMOJIS.concat(EMOJIS.slice(0, 12)).map(e => `<button class="${e === emoji ? 'on' : ''}" data-e="${e}">${e}</button>`).join('')}</div>
      <div class="grad-grid">${GRADIENTS.map((g, i) => `<button data-g="${i}" style="background:linear-gradient(135deg,${g[0]},${g[1]})"></button>`).join('')}</div>`,
    foot: `<button class="btn" data-close>Annuler</button><button class="btn primary" id="ip-ok">Enregistrer</button>`,
    onMount: s => {
      const prev = s.$('#ip');
      s.$$('[data-e]').forEach(b => b.addEventListener('click', () => { emoji = b.dataset.e; prev.textContent = emoji; s.$$('[data-e]').forEach(y => y.classList.toggle('on', y === b)); }));
      s.$$('[data-g]').forEach(b => b.addEventListener('click', () => { colors = GRADIENTS[b.dataset.g]; prev.style.background = `linear-gradient(135deg,${colors[0]},${colors[1]})`; }));
      s.$('#ip-ok').addEventListener('click', async () => { await api.call('servers:update', x.id, { icon: { emoji, colors } }); x.icon = { emoji, colors }; s.close(); refreshServers(); });
    },
  });
}

function renderServerTab() {
  const el = $('#stab');
  const x = currentServer();
  if (!el || !x) return;
  ({ console: tabServerConsole, players: tabServerPlayers, settings: tabServerSettings, content: tabServerContent, world: tabServerWorld })[state.serverTab](el, x);
}

/* --- Console --- */
const cmdHistory = [];
async function tabServerConsole(el, x) {
  if (!state.serverLogs[x.id] || !state.serverLogs[x.id].length) state.serverLogs[x.id] = await api.call('servers:logs', x.id);
  const quick = [['☀️ Jour', 'time set day'], ['🌧️ Beau temps', 'weather clear'], ['🎨 Créatif pour tous', 'gamemode creative @a'], ['⛏️ Survie pour tous', 'gamemode survival @a'], ['💾 Sauvegarder', 'save-all'], ['👥 Joueurs', 'list']];
  el.innerHTML = `<div class="panel srv-log-wrap console">
    <div class="bar"><label class="search" style="width:200px">${icon('search', 15)}<input id="sl-q" placeholder="Filtrer"></label><div style="flex:1"></div>
      <button class="icon-btn sm" id="sl-copy" title="Copier">${icon('copy', 14)}</button>
      ${srvBusy(x) ? `<button class="btn sm danger" id="sl-kill">${icon('xmark', 12)} Forcer l’arrêt</button>` : ''}</div>
    <div class="lines" id="sl-lines"></div>
    <div class="quick-cmds">${quick.map(([l, c]) => `<button class="chip" data-cmd="${esc(c)}">${l}</button>`).join('')}</div>
    <div class="cmd-bar"><input class="input" id="sl-cmd" placeholder="${srvBusy(x) ? 'Tape une commande (ex. op Pseudo) puis Entrée' : 'Démarre le serveur pour envoyer des commandes'}" ${srvBusy(x) ? '' : 'disabled'}><button class="btn primary sm" id="sl-send" ${srvBusy(x) ? '' : 'disabled'}>Envoyer</button></div></div>`;
  const draw = () => {
    const lines = $('#sl-lines');
    const f = $('#sl-q').value.toLowerCase();
    const list = (state.serverLogs[x.id] || []).filter(l => !f || l.line.toLowerCase().includes(f));
    lines.innerHTML = list.length ? list.slice(-3000).map(srvLogHtml).join('') : `<div class="muted">${srvBusy(x) ? 'Démarrage en cours…' : 'Clique sur Démarrer pour lancer ton serveur. La console s’affichera ici.'}</div>`;
    lines.scrollTop = lines.scrollHeight;
  };
  $('#sl-q').addEventListener('input', draw);
  $('#sl-copy').addEventListener('click', () => { navigator.clipboard.writeText((state.serverLogs[x.id] || []).map(l => l.line).join('\n')); toast('Console copiée', '', 'ok'); });
  const kill = $('#sl-kill');
  if (kill) kill.addEventListener('click', () => api.call('servers:kill', x.id));
  const inp = $('#sl-cmd');
  let hi = -1;
  const send = async () => {
    const v = inp.value.trim();
    if (!v) return;
    cmdHistory.unshift(v);
    hi = -1;
    inp.value = '';
    await command(x.id, v);
  };
  inp.addEventListener('keydown', e => {
    if (e.key === 'Enter') send();
    if (e.key === 'ArrowUp' && cmdHistory[hi + 1]) { hi++; inp.value = cmdHistory[hi]; e.preventDefault(); }
    if (e.key === 'ArrowDown') { hi = Math.max(-1, hi - 1); inp.value = hi >= 0 ? cmdHistory[hi] : ''; e.preventDefault(); }
  });
  $('#sl-send').addEventListener('click', send);
  $$('[data-cmd]', el).forEach(b => b.addEventListener('click', () => command(x.id, b.dataset.cmd)));
  draw();
  if (srvBusy(x)) setTimeout(() => inp.focus(), 50);
}
function srvLogHtml(l) {
  const cls = l.line.startsWith('[Lumen]') ? 'l-lumen' : `l-${l.level}`;
  return `<div class="${cls}">${esc(l.line)}</div>`;
}
function appendServerLog(ev) {
  const lines = $('#sl-lines');
  if (!lines) return;
  const f = ($('#sl-q') || {}).value;
  if (f && !ev.line.toLowerCase().includes(f.toLowerCase())) return;
  const ph = lines.querySelector('.muted');
  if (ph) ph.remove();
  const atBottom = lines.scrollHeight - lines.scrollTop - lines.clientHeight < 60;
  lines.insertAdjacentHTML('beforeend', srvLogHtml(ev));
  if (lines.childElementCount > 3000) lines.firstElementChild.remove();
  if (atBottom) lines.scrollTop = lines.scrollHeight;
}

/* --- Joueurs --- */
async function tabServerPlayers(el, x) {
  const lists = await api.call('servers:lists', x.id).catch(() => ({ ops: [], whitelist: [], banned: [] }));
  const props = await api.call('servers:properties', x.id).catch(() => ({}));
  const head = n => `https://mc-heads.net/avatar/${encodeURIComponent(n)}/32`;
  const online = x.players || [];
  el.innerHTML = `<div class="two-col">
    <div>
      <div class="group-title" style="margin-top:4px">En ligne (${online.length})</div>
      <div class="group" style="padding:6px">${online.length ? online.map(p => `<div class="player" data-p="${esc(p)}"><img class="avatar" src="${esc(head(p))}"><div class="grow">${esc(p)}</div><div class="acts">
        <button class="btn sm" data-a="op">Op</button><button class="btn sm" data-a="kick">Expulser</button><button class="btn sm danger" data-a="ban">Bannir</button></div></div>`).join('') : `<div class="muted small" style="padding:14px">${srvBusy(x) ? 'Personne n’est connecté pour l’instant.' : 'Le serveur est éteint.'}</div>`}</div>
      <div class="group-title">Ajouter un joueur</div>
      <div class="group"><div class="item"><input class="input" id="pl-name" placeholder="Pseudo Minecraft"><button class="btn sm" id="pl-op">Donner op</button><button class="btn sm" id="pl-wl">Liste blanche</button></div></div>
      <p class="small muted" style="margin:8px 6px">Ces actions utilisent la console : le serveur doit être allumé.</p>
    </div>
    <div>
      <div class="group-title" style="margin-top:4px">Liste blanche</div>
      <div class="group">
        <div class="item"><div class="lbl"><div class="t">Activer la liste blanche</div><div class="d">Seuls les joueurs de la liste peuvent se connecter</div></div><label class="switch"><input type="checkbox" id="pl-wlon" ${props['white-list'] === 'true' ? 'checked' : ''}><span></span></label></div>
        ${lists.whitelist.map(p => `<div class="item"><img class="avatar" style="width:26px;height:26px" src="${esc(head(p.name))}"><div class="lbl"><div class="t">${esc(p.name)}</div></div><button class="icon-btn plain sm" data-unwl="${esc(p.name)}">${icon('xmark', 14)}</button></div>`).join('')}
      </div>
      <div class="group-title">Opérateurs</div>
      <div class="group">${lists.ops.length ? lists.ops.map(p => `<div class="item"><img class="avatar" style="width:26px;height:26px" src="${esc(head(p.name))}"><div class="lbl"><div class="t">${esc(p.name)}</div><div class="d">Niveau ${esc(p.level)}</div></div><button class="icon-btn plain sm" data-deop="${esc(p.name)}">${icon('xmark', 14)}</button></div>`).join('') : '<div class="item muted small">Aucun opérateur</div>'}</div>
      ${lists.banned.length ? `<div class="group-title">Bannis</div><div class="group">${lists.banned.map(p => `<div class="item"><div class="lbl"><div class="t">${esc(p.name)}</div><div class="d">${esc(p.reason || '')}</div></div><button class="btn sm" data-pardon="${esc(p.name)}">Débannir</button></div>`).join('')}</div>` : ''}
    </div></div>`;
  const reload = () => setTimeout(() => tabServerPlayers(el, x), 800);
  $$('.player', el).forEach(r => $$('[data-a]', r).forEach(b => b.addEventListener('click', async () => {
    const p = r.dataset.p;
    if (b.dataset.a === 'ban' && !await confirmDialog({ title: `Bannir ${p} ?`, ok: 'Bannir', danger: true, emoji: '🚫' })) return;
    if (await command(x.id, `${b.dataset.a} ${p}`)) reload();
  })));
  const nameOf = () => { const v = $('#pl-name').value.trim(); if (!/^[A-Za-z0-9_]{3,16}$/.test(v)) { toast('Pseudo invalide', '3 à 16 caractères : lettres, chiffres, _', 'err'); return null; } return v; };
  $('#pl-op').addEventListener('click', async () => { const n = nameOf(); if (n && await command(x.id, `op ${n}`)) reload(); });
  $('#pl-wl').addEventListener('click', async () => { const n = nameOf(); if (n && await command(x.id, `whitelist add ${n}`)) reload(); });
  $('#pl-wlon').addEventListener('change', async e => {
    await api.call('servers:setProperties', x.id, { 'white-list': String(e.target.checked) });
    if (srvBusy(x)) command(x.id, `whitelist ${e.target.checked ? 'on' : 'off'}`);
  });
  $$('[data-unwl]', el).forEach(b => b.addEventListener('click', async () => { if (await command(x.id, `whitelist remove ${b.dataset.unwl}`)) reload(); }));
  $$('[data-deop]', el).forEach(b => b.addEventListener('click', async () => { if (await command(x.id, `deop ${b.dataset.deop}`)) reload(); }));
  $$('[data-pardon]', el).forEach(b => b.addEventListener('click', async () => { if (await command(x.id, `pardon ${b.dataset.pardon}`)) reload(); }));
}

/* --- Réglages --- */
async function tabServerSettings(el, x) {
  const p = await api.call('servers:properties', x.id).catch(() => ({}));
  const total = state.info.totalRam || 8192;
  const maxR = Math.max(2048, Math.floor(total * 0.85 / 512) * 512);
  const seg = (key, opts) => `<div class="segmented" data-seg="${key}">${opts.map(([v, l]) => `<button class="${(p[key] || opts[0][0]) === v ? 'on' : ''}" data-v="${v}">${l}</button>`).join('')}</div>`;
  const sw = key => `<label class="switch"><input type="checkbox" data-sw="${key}" ${p[key] === 'true' ? 'checked' : ''}><span></span></label>`;
  el.innerHTML = `<div class="settings-wrap" style="max-width:760px">
    <div class="group-title" style="margin-top:4px">Général</div>
    <div class="group">
      <div class="item col"><div class="lbl"><div class="t">Message d’accueil (MOTD)</div><div class="d">Affiché dans la liste des serveurs de tes amis</div></div><input class="input" data-in="motd" value="${esc(p.motd || '')}"></div>
      <div class="item"><div class="sym" style="background:var(--blue)">${icon('person', 16)}</div><div class="lbl"><div class="t">Joueurs maximum</div></div><input class="input" style="width:90px" type="number" min="1" max="500" data-in="max-players" value="${esc(p['max-players'] || 20)}"></div>
      <div class="item"><div class="sym" style="background:var(--green)">${icon('cube', 16)}</div><div class="lbl"><div class="t">Mode de jeu</div></div>${seg('gamemode', [['survival', 'Survie'], ['creative', 'Créatif'], ['adventure', 'Aventure'], ['spectator', 'Spectateur']])}</div>
      <div class="item"><div class="sym" style="background:var(--red)">${icon('warning', 16)}</div><div class="lbl"><div class="t">Difficulté</div></div>${seg('difficulty', [['peaceful', 'Paisible'], ['easy', 'Facile'], ['normal', 'Normale'], ['hard', 'Difficile']])}</div>
      <div class="item"><div class="lbl"><div class="t">Hardcore</div><div class="d">Une seule vie, difficulté maximale</div></div>${sw('hardcore')}</div>
      <div class="item"><div class="lbl"><div class="t">Combat entre joueurs (PvP)</div></div>${sw('pvp')}</div>
    </div>
    <div class="group-title">Accès</div>
    <div class="group">
      <div class="item"><div class="sym" style="background:var(--indigo)">${icon('key', 16)}</div><div class="lbl"><div class="t">Vérifier les comptes Microsoft</div><div class="d">Désactive pour autoriser les comptes hors ligne (moins sécurisé)</div></div>${sw('online-mode')}</div>
      <div class="item"><div class="sym" style="background:var(--teal)">${icon('server', 16)}</div><div class="lbl"><div class="t">Port</div><div class="d">25565 par défaut. Change-le si tu lances plusieurs serveurs.</div></div><input class="input" style="width:100px" type="number" data-in="server-port" value="${esc(p['server-port'] || x.port)}"></div>
      <div class="item"><div class="lbl"><div class="t">Autoriser le vol</div><div class="d">Évite les expulsions avec certains mods</div></div>${sw('allow-flight')}</div>
      <div class="item"><div class="lbl"><div class="t">Blocs de commande</div></div>${sw('enable-command-block')}</div>
    </div>
    <div class="group-title">Monde et performances</div>
    <div class="group">
      <div class="item col"><div style="display:flex;align-items:center;gap:14px"><div class="sym" style="background:var(--green)">${icon('sliders', 16)}</div><div class="lbl"><div class="t">Mémoire du serveur</div><div class="d">2 Go pour quelques amis en vanilla, 4 à 8 Go avec des mods</div></div><div class="ram-val" id="ss-ramv">${ramLabel(x.ram)}</div></div>
        <input type="range" id="ss-ram" min="1024" max="${maxR}" step="512" value="${x.ram}"></div>
      <div class="item"><div class="lbl"><div class="t">Distance d’affichage</div><div class="d">En chunks (2 à 32)</div></div><input class="input" style="width:80px" type="number" min="2" max="32" data-in="view-distance" value="${esc(p['view-distance'] || 10)}"></div>
      <div class="item"><div class="lbl"><div class="t">Distance de simulation</div></div><input class="input" style="width:80px" type="number" min="2" max="32" data-in="simulation-distance" value="${esc(p['simulation-distance'] || 10)}"></div>
      <div class="item"><div class="lbl"><div class="t">Protection du spawn</div><div class="d">Rayon en blocs où seuls les ops peuvent construire</div></div><input class="input" style="width:80px" type="number" min="0" data-in="spawn-protection" value="${esc(p['spawn-protection'] || 0)}"></div>
      <div class="item"><div class="lbl"><div class="t">Nether</div></div>${sw('allow-nether')}</div>
    </div>
    <div class="group-title">Version</div>
    <div class="group"><div class="item"><div class="sym" style="background:var(--orange)">${icon('cube', 16)}</div><div class="lbl"><div class="t">${esc(SERVER_TYPES[x.type].name)} · Minecraft ${esc(x.mcVersion)}</div><div class="d">${esc(x.loaderVersion || '')}</div></div><button class="btn sm" id="ss-ver" ${srvBusy(x) ? 'disabled' : ''}>Modifier…</button></div></div>
    <div class="group-title">Zone dangereuse</div>
    <div class="group"><div class="item"><div class="lbl"><div class="t" style="color:var(--red)">Supprimer le serveur</div><div class="d">Le dossier part à la corbeille</div></div><button class="btn sm danger" id="ss-del">${icon('trash', 13)} Supprimer…</button></div></div>
    <p class="small muted" style="margin:12px 6px">Les réglages sont enregistrés automatiquement. S’il est allumé, redémarre le serveur pour les appliquer.</p>
  </div>`;
  const save = debounce(patch => api.call('servers:setProperties', x.id, patch).catch(e => toast('Erreur', e.message, 'err')), 350);
  $$('[data-seg]', el).forEach(sg => $$('button', sg).forEach(b => b.addEventListener('click', () => { $$('button', sg).forEach(y => y.classList.toggle('on', y === b)); save({ [sg.dataset.seg]: b.dataset.v }); })));
  $$('[data-sw]', el).forEach(c => c.addEventListener('change', () => save({ [c.dataset.sw]: String(c.checked) })));
  $$('[data-in]', el).forEach(i => i.addEventListener('input', () => {
    if (i.dataset.in === 'server-port') { const v = Number(i.value); if (v >= 1024 && v <= 65535) { x.port = v; save({ 'server-port': v }); } return; }
    save({ [i.dataset.in]: i.value.replace(/\n/g, ' ') });
  }));
  const ram = $('#ss-ram');
  const setP = () => ram.style.setProperty('--p', ((ram.value - ram.min) / (ram.max - ram.min) * 100) + '%');
  setP();
  const saveRam = debounce(v => api.call('servers:update', x.id, { ram: v }), 300);
  ram.addEventListener('input', () => { setP(); x.ram = Number(ram.value); $('#ss-ramv').textContent = ramLabel(x.ram); saveRam(x.ram); });
  $('#ss-ver').addEventListener('click', () => openServerCreator(x));
  $('#ss-del').addEventListener('click', () => deleteServer(x));
}

/* --- Mods / plugins --- */
async function tabServerContent(el, x) {
  const label = x.type === 'paper' ? 'plugins' : 'mods';
  el.innerHTML = `<div class="content-tools"><div class="muted small" id="sc-count"></div><div style="flex:1"></div>
    <button class="icon-btn" id="sc-folder" title="Ouvrir le dossier">${icon('folder', 16)}</button>
    <button class="btn primary" id="sc-browse">${icon('download', 15)} Ajouter des ${label}</button></div>
    <div class="panel"><div class="rows" id="sc-rows"><div class="center"><span class="spinner"></span></div></div></div>`;
  $('#sc-folder').addEventListener('click', () => api.call('servers:openFolder', x.id, label));
  $('#sc-browse').addEventListener('click', () => openServerBrowser(x, load));
  async function load() {
    const items = await api.call('servers:content', x.id);
    const rows = $('#sc-rows');
    if (!rows) return;
    $('#sc-count').textContent = `${items.length} ${label}`;
    if (!items.length) {
      rows.innerHTML = `<div class="empty"><div class="art">${x.type === 'paper' ? '🔌' : '🧩'}</div><div class="t">Aucun ${label.slice(0, -1)}</div><div>${x.type === 'paper' ? 'Ajoute des plugins comme EssentialsX, LuckPerms ou WorldEdit.' : 'Ajoute des mods compatibles serveur depuis Modrinth.'}</div><button class="btn primary" id="sc-e">${icon('download', 15)} Parcourir Modrinth</button></div>`;
      $('#sc-e').addEventListener('click', () => openServerBrowser(x, load));
      return;
    }
    rows.innerHTML = items.map(i => `<div class="row ${i.enabled ? '' : 'disabled'}" data-file="${esc(i.file)}">
      <div class="ico">${i.icon ? `<img src="${safeImg(i.icon)}">` : icon('puzzle', 18)}</div>
      <div class="grow"><div class="t">${esc(i.title)}</div><div class="s">${esc(i.version)}${i.version ? ' · ' : ''}${esc(i.description || i.file)}</div></div>
      <div class="acts"><button class="icon-btn plain sm" data-del>${icon('trash', 15)}</button></div>
      <label class="switch"><input type="checkbox" ${i.enabled ? 'checked' : ''} data-toggle><span></span></label></div>`).join('');
    $$('.row', rows).forEach(r => {
      $('[data-toggle]', r).addEventListener('change', async () => { await api.call('servers:toggleContent', x.id, r.dataset.file); load(); });
      $('[data-del]', r).addEventListener('click', async () => { if (await confirmDialog({ title: 'Supprimer ce fichier ?', ok: 'Supprimer', danger: true, emoji: '🗑️' })) { await api.call('servers:removeContent', x.id, r.dataset.file); load(); } });
    });
  }
  load();
}

function openServerBrowser(x, onDone) {
  const isPaper = x.type === 'paper';
  const st = { query: '', offset: 0, hits: [], total: 0 };
  const s = openSheet({
    title: `Ajouter des ${isPaper ? 'plugins' : 'mods'} · <span class="muted" style="font-weight:500">${esc(x.name)}</span>`, cls: 'wide',
    body: `<div class="filters" style="margin-top:4px"><label class="search" style="flex:1">${icon('search', 15)}<input id="sb-q" placeholder="Rechercher sur Modrinth…"></label></div>
      <div class="small muted" style="margin:0 4px 12px">Compatibles avec Minecraft ${esc(x.mcVersion)} · ${esc(SERVER_TYPES[x.type].name)}${isPaper ? '' : ' · côté serveur'}</div>
      <div class="results" id="sb-res"></div><div class="center" id="sb-more" style="padding:16px"></div>`,
    onMount: c => setTimeout(() => c.$('#sb-q').focus(), 80),
  });
  const run = async (append = false) => {
    if (!append) { st.offset = 0; s.$('#sb-res').innerHTML = Array(6).fill('<div class="skeleton"></div>').join(''); }
    try {
      const r = await api.call('modrinth:search', { query: st.query, type: isPaper ? 'plugin' : 'mod', mcVersion: x.mcVersion, loader: x.type, serverSide: !isPaper, sort: 'relevance', offset: st.offset });
      st.hits = append ? st.hits.concat(r.hits) : r.hits;
      st.total = r.total_hits;
      draw();
    } catch (e) { s.$('#sb-res').innerHTML = `<div class="empty" style="grid-column:1/-1"><div class="t">Modrinth est injoignable</div><div>${esc(e.message)}</div></div>`; }
  };
  const draw = () => {
    s.$('#sb-res').innerHTML = st.hits.length ? st.hits.map(h => projCard(h)).join('') : '<div class="empty" style="grid-column:1/-1"><div class="art">🔍</div><div class="t">Aucun résultat</div></div>';
    s.$('#sb-more').innerHTML = st.hits.length < st.total ? '<button class="btn" id="sb-load">Afficher plus</button>' : '';
    const more = s.$('#sb-load');
    if (more) more.addEventListener('click', () => { st.offset += 24; run(true); });
    s.$$('.proj').forEach(card => card.addEventListener('click', async e => {
      const get = card.querySelector('.get-btn');
      if (get.classList.contains('done')) return;
      get.innerHTML = '<span class="spinner" style="width:12px;height:12px"></span>';
      try { await api.call('servers:installContent', x.id, card.dataset.pid); get.classList.add('done'); get.textContent = 'INSTALLÉ'; onDone && onDone(); }
      catch { get.textContent = 'OBTENIR'; }
    }));
  };
  s.$('#sb-q').addEventListener('input', debounce(e => { st.query = e.target.value; run(); }, 350));
  run();
}

/* --- Monde --- */
async function tabServerWorld(el, x) {
  const w = await api.call('servers:world', x.id).catch(() => ({ name: 'world', exists: false }));
  const p = await api.call('servers:properties', x.id).catch(() => ({}));
  el.innerHTML = `<div class="settings-wrap" style="max-width:760px">
    <div class="group" style="margin-top:4px">
      <div class="item"><div class="sym" style="background:var(--green)">${icon('globe', 16)}</div><div class="lbl"><div class="t">${esc(w.name)}</div><div class="d">${w.exists ? 'Monde généré' : 'Sera généré au premier démarrage'}</div></div><button class="btn sm" id="sw-open">${icon('folder', 13)} Ouvrir</button></div>
      <div class="item"><div class="lbl"><div class="t">Graine (seed)</div><div class="d">Utilisée seulement pour un nouveau monde</div></div><input class="input" style="width:220px" id="sw-seed" value="${esc(p['level-seed'] || '')}" placeholder="Aléatoire"></div>
      <div class="item"><div class="lbl"><div class="t">Type de monde</div></div><div class="segmented" id="sw-type">${[['minecraft\\:normal', 'Normal'], ['minecraft\\:flat', 'Plat'], ['minecraft\\:large_biomes', 'Grands biomes'], ['minecraft\\:amplified', 'Amplifié']].map(([v, l]) => `<button class="${(p['level-type'] || 'minecraft:normal') === v.replace('\\', '') ? 'on' : ''}" data-v="${v.replace('\\', '')}">${l}</button>`).join('')}</div></div>
    </div>
    <div class="group-title">Repartir de zéro</div>
    <div class="group"><div class="item"><div class="lbl"><div class="t" style="color:var(--red)">Réinitialiser le monde</div><div class="d">Supprime le monde, le Nether et l’End. Un nouveau monde sera créé au prochain démarrage.</div></div><button class="btn sm danger" id="sw-reset" ${srvBusy(x) ? 'disabled' : ''}>Réinitialiser…</button></div></div>
  </div>`;
  $('#sw-open').addEventListener('click', () => api.call('servers:openFolder', x.id, w.name));
  $('#sw-seed').addEventListener('input', debounce(e => api.call('servers:setProperties', x.id, { 'level-seed': e.target.value.trim() }), 400));
  $$('#sw-type button').forEach(b => b.addEventListener('click', () => { $$('#sw-type button').forEach(y => y.classList.toggle('on', y === b)); api.call('servers:setProperties', x.id, { 'level-type': b.dataset.v }); }));
  $('#sw-reset').addEventListener('click', async () => {
    if (!await confirmDialog({ title: 'Réinitialiser le monde ?', message: 'Toutes les constructions seront perdues définitivement.', ok: 'Réinitialiser', danger: true, emoji: '💥' })) return;
    try { await api.call('servers:resetWorld', x.id); toast('Monde réinitialisé', 'Un nouveau monde sera créé au démarrage', 'ok'); tabServerWorld(el, x); } catch (e) { toast('Erreur', e.message, 'err'); }
  });
}

/* ===== Création d'un serveur ===== */
async function openServerCreator(edit = null) {
  const total = state.info.totalRam || 8192;
  const maxR = Math.max(2048, Math.floor(total * 0.85 / 512) * 512);
  const sel = {
    name: edit ? edit.name : '', emoji: edit ? edit.icon.emoji : SERVER_EMOJIS[Math.floor(Math.random() * 8)], colors: edit ? edit.icon.colors : GRADIENTS[2 + Math.floor(Math.random() * 4)],
    type: edit ? edit.type : 'paper', mc: edit ? edit.mcVersion : null, loaderVersion: edit ? edit.loaderVersion : null,
    ram: edit ? edit.ram : Math.min(4096, maxR), gamemode: 'survival', difficulty: 'normal', onlineMode: true, eula: !!edit, maxPlayers: 10,
  };
  const s = openSheet({
    title: edit ? 'Modifier la version du serveur' : 'Nouveau serveur', cls: 'wide',
    body: `<div class="creator">
      <div>
        <div class="icon-preview" id="sc-prev"></div>
        ${edit ? '' : `<div class="emoji-grid">${SERVER_EMOJIS.map(e => `<button data-e="${e}">${e}</button>`).join('')}</div>
        <div class="grad-grid">${GRADIENTS.map((g, i) => `<button data-g="${i}" style="background:linear-gradient(135deg,${g[0]},${g[1]})"></button>`).join('')}</div>`}
      </div>
      <div>
        ${edit ? '' : `<label class="field-label" style="margin-top:0">Nom du serveur</label><input class="input" id="sc-name" placeholder="Le serveur des potes" value="${esc(sel.name)}">`}
        <label class="field-label" ${edit ? 'style="margin-top:0"' : ''}>Type de serveur</label>
        <div class="loader-cards">${Object.entries(SERVER_TYPES).map(([k, t]) => `<button class="loader-card" data-t="${k}" title="${esc(t.desc)}"><span class="e">${t.emoji}</span>${t.name}</button>`).join('')}</div>
        <div class="small muted" id="sc-tdesc" style="margin:8px 2px 0"></div>
        <div style="display:flex;align-items:center;margin:14px 2px 6px;gap:10px"><span class="field-label" style="margin:0">Version de Minecraft</span><div style="flex:1"></div><label class="search" style="width:160px;height:28px">${icon('search', 13)}<input id="sc-vq" placeholder="Filtrer"></label></div>
        <div class="version-list" id="sc-vlist" style="height:170px"><div class="center"><span class="spinner"></span></div></div>
        <div id="sc-lvwrap" style="display:none"><label class="field-label" id="sc-lvlabel">Version du loader</label><select class="input" id="sc-lv"></select></div>
        ${edit ? '<p class="small muted" style="margin-top:12px">⚠️ Fais une copie du dossier avant de changer de version : un monde ouvert dans une version récente ne peut plus revenir en arrière.</p>' : `
        <label class="field-label">Mémoire : <b id="sc-ramv">${ramLabel(sel.ram)}</b></label>
        <input type="range" id="sc-ram" min="1024" max="${maxR}" step="512" value="${sel.ram}">
        <div style="display:flex;gap:16px;margin-top:14px;flex-wrap:wrap;align-items:center">
          <div><div class="field-label" style="margin-top:0">Mode de jeu</div><div class="segmented" id="sc-gm"><button class="on" data-v="survival">Survie</button><button data-v="creative">Créatif</button><button data-v="adventure">Aventure</button></div></div>
          <div><div class="field-label" style="margin-top:0">Difficulté</div><div class="segmented" id="sc-df"><button data-v="peaceful">Paisible</button><button data-v="easy">Facile</button><button class="on" data-v="normal">Normale</button><button data-v="hard">Difficile</button></div></div>
        </div>
        <div class="group" style="margin-top:14px;background:var(--fill);box-shadow:none"><div class="item"><div class="lbl"><div class="t">Accepter les comptes hors ligne</div><div class="d">Pratique entre amis, mais n’importe qui peut prendre un pseudo</div></div><label class="switch"><input type="checkbox" id="sc-off"><span></span></label></div></div>
        <label class="eula"><input type="checkbox" id="sc-eula"><span>J’accepte le <a href="#" data-href="https://aka.ms/MinecraftEULA">Contrat de Licence Utilisateur Final de Minecraft</a> (obligatoire pour héberger un serveur).</span></label>`}
      </div></div>`,
    foot: `<button class="btn" data-close>Annuler</button><button class="btn primary" id="sc-ok" disabled>${edit ? 'Enregistrer' : 'Créer le serveur'}</button>`,
  });
  const prev = s.$('#sc-prev');
  const drawPrev = () => { prev.style.background = `linear-gradient(135deg,${sel.colors[0]},${sel.colors[1]})`; prev.textContent = sel.emoji; };
  drawPrev();
  s.$$('[data-e]').forEach(b => { b.classList.toggle('on', b.dataset.e === sel.emoji); b.addEventListener('click', () => { sel.emoji = b.dataset.e; drawPrev(); s.$$('[data-e]').forEach(y => y.classList.toggle('on', y === b)); }); });
  s.$$('[data-g]').forEach(b => { b.classList.toggle('on', GRADIENTS[b.dataset.g] === sel.colors); b.addEventListener('click', () => { sel.colors = GRADIENTS[b.dataset.g]; drawPrev(); s.$$('[data-g]').forEach(y => y.classList.toggle('on', y === b)); }); });
  const ok = s.$('#sc-ok');
  const nameEl = s.$('#sc-name');
  const validate = () => { ok.disabled = !sel.mc || (sel.type !== 'vanilla' && !sel.loaderVersion) || !sel.eula; };
  if (nameEl) { setTimeout(() => nameEl.focus(), 80); nameEl.addEventListener('input', () => { sel.name = nameEl.value; sel.nameTouched = true; }); }
  if (!edit) {
    const ram = s.$('#sc-ram');
    const setP = () => ram.style.setProperty('--p', ((ram.value - ram.min) / (ram.max - ram.min) * 100) + '%');
    setP();
    ram.addEventListener('input', () => { setP(); sel.ram = Number(ram.value); s.$('#sc-ramv').textContent = ramLabel(sel.ram); });
    ['gm', 'df'].forEach(k => s.$$(`#sc-${k} button`).forEach(b => b.addEventListener('click', () => { s.$$(`#sc-${k} button`).forEach(y => y.classList.toggle('on', y === b)); sel[k === 'gm' ? 'gamemode' : 'difficulty'] = b.dataset.v; })));
    s.$('#sc-off').addEventListener('change', e => { sel.onlineMode = !e.target.checked; });
    s.$('#sc-eula').addEventListener('change', e => { sel.eula = e.target.checked; validate(); });
  }

  let versions;
  try { versions = await getVersions(); } catch (e) { s.$('#sc-vlist').innerHTML = `<div class="empty small">${esc(e.message)}</div>`; return; }
  let vq = '';
  async function drawVersions() {
    const box = s.$('#sc-vlist');
    box.innerHTML = '<div class="center"><span class="spinner"></span></div>';
    let supported = null;
    try {
      if (sel.type === 'paper') supported = new Set(await api.call('servers:supported', 'paper'));
      else if (sel.type !== 'vanilla') supported = await getSupported(sel.type);
    } catch (e) { box.innerHTML = `<div class="empty small">${esc(e.message)}</div>`; return; }
    const list = versions.versions.filter(v => v.type === 'release' && (!supported || supported.has(v.id)) && (!vq || v.id.includes(vq)));
    if (!sel.mc || !list.some(v => v.id === sel.mc)) sel.mc = (list[0] || {}).id || null;
    box.innerHTML = list.length ? list.map(v => `<div class="v ${v.id === sel.mc ? 'on' : ''}" data-v="${esc(v.id)}"><span>${esc(v.id)}${v.id === list[0].id ? ' <span class="badge" style="margin-left:6px">Dernière</span>' : ''}</span><span class="muted small">${new Date(v.releaseTime).toLocaleDateString('fr')}</span></div>`).join('') : '<div class="empty small">Aucune version disponible</div>';
    const on = box.querySelector('.v.on');
    if (on) on.scrollIntoView({ block: 'center' });
    $$('.v', box).forEach(r => r.addEventListener('click', () => { sel.mc = r.dataset.v; $$('.v', box).forEach(y => y.classList.toggle('on', y === r)); autoName(); drawLV(); }));
    autoName();
    drawLV();
  }
  async function drawLV() {
    const wrap = s.$('#sc-lvwrap');
    const lv = s.$('#sc-lv');
    if (sel.type === 'vanilla' || !sel.mc) { wrap.style.display = 'none'; sel.loaderVersion = null; validate(); return; }
    wrap.style.display = '';
    s.$('#sc-lvlabel').textContent = sel.type === 'paper' ? 'Build de Paper' : `Version de ${SERVER_TYPES[sel.type].name}`;
    lv.innerHTML = '<option>Chargement…</option>';
    ok.disabled = true;
    try {
      const list = await api.call('servers:typeVersions', sel.type, sel.mc);
      if (!list.length) { lv.innerHTML = '<option value="">Aucune version</option>'; sel.loaderVersion = null; return validate(); }
      const best = list.find(v => v.recommended) || list.find(v => v.stable) || list[0];
      if (!(edit && list.some(v => v.id === sel.loaderVersion) && sel.mc === edit.mcVersion && sel.type === edit.type)) sel.loaderVersion = best.id;
      lv.innerHTML = list.slice(0, 200).map(v => `<option value="${esc(v.id)}" ${v.id === sel.loaderVersion ? 'selected' : ''}>${esc(v.label || v.id)}${v.recommended ? ' (recommandée)' : v.stable === false ? ' (expérimentale)' : ''}</option>`).join('');
    } catch (e) { lv.innerHTML = `<option value="">Erreur : ${esc(e.message)}</option>`; sel.loaderVersion = null; }
    validate();
  }
  s.$('#sc-lv').addEventListener('change', e => { sel.loaderVersion = e.target.value; validate(); });
  function autoName() { if (nameEl && !sel.nameTouched) { sel.name = `Serveur ${SERVER_TYPES[sel.type].name} ${sel.mc || ''}`.trim(); nameEl.value = sel.name; } }
  const drawTypes = () => { s.$$('[data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === sel.type)); s.$('#sc-tdesc').textContent = SERVER_TYPES[sel.type].desc; };
  s.$$('[data-t]').forEach(b => b.addEventListener('click', () => { sel.type = b.dataset.t; drawTypes(); drawVersions(); }));
  drawTypes();
  s.$('#sc-vq').addEventListener('input', debounce(e => { vq = e.target.value.trim(); drawVersions(); }, 150));
  drawVersions();

  ok.addEventListener('click', async () => {
    ok.disabled = true;
    try {
      if (edit) {
        await api.call('servers:update', edit.id, { type: sel.type, mcVersion: sel.mc, loaderVersion: sel.loaderVersion });
        await loadServers();
        s.close();
        render();
        toast('Version modifiée', `${SERVER_TYPES[sel.type].name} ${sel.mc}`, 'ok');
      } else {
        const x = await api.call('servers:create', { name: sel.name || `Serveur ${sel.mc}`, type: sel.type, mcVersion: sel.mc, loaderVersion: sel.loaderVersion, ram: sel.ram, gamemode: sel.gamemode, difficulty: sel.difficulty, onlineMode: sel.onlineMode, eula: sel.eula, icon: { emoji: sel.emoji, colors: sel.colors } });
        await loadServers();
        s.close();
        go('server', { serverId: x.id, serverTab: 'console' });
        toast('Serveur créé', 'Clique sur Démarrer pour le lancer !', 'ok');
      }
    } catch (e) { toast('Erreur', e.message, 'err'); ok.disabled = false; }
  });
}
