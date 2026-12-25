// Processus principal d'Electron : fenêtre, et passerelle entre l'interface et le cœur du launcher.
const { app, BrowserWindow, ipcMain, shell, dialog, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const paths = require('./src/main/paths');
paths.init(app.getPath('appData'));

const { readJSON, writeJSON } = require('./src/main/store');
const versions = require('./src/main/versions');
const loaders = require('./src/main/loaders');
const instances = require('./src/main/instances');
const accounts = require('./src/main/accounts');
const modrinth = require('./src/main/modrinth');
const java = require('./src/main/java');
const { launch } = require('./src/main/launch');
const servers = require('./src/main/servers');
const bedrock = require('./src/main/bedrock');
const { spawn } = require('child_process');

const DEFAULT_SETTINGS = {
  theme: 'auto',
  accent: '#0a84ff',
  wallpaper: 'aurora',
  maxRam: 4096,
  minRam: 512,
  jvmArgs: '',
  javaPath: '',
  width: null,
  height: null,
  closeOnLaunch: false,
  showSnapshots: false,
  downloadThreads: 16,
};
const settingsFile = () => paths.file('settings.json');
const getSettings = () => ({ ...DEFAULT_SETTINGS, ...readJSON(settingsFile(), {}) });

let win = null;
const running = new Map(); // instanceId -> { proc, start, logs }
const logBuffers = new Map(); // instanceId -> dernières lignes du journal
const serverProcs = new Map(); // serverId -> { proc, state, players:Set, start }
const serverLogs = new Map();

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function createWindow() {
  const isMac = process.platform === 'darwin';
  win = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 980,
    minHeight: 640,
    frame: isMac,
    titleBarStyle: isMac ? 'hiddenInset' : undefined,
    trafficLightPosition: { x: 22, y: 24 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1c1c1e' : '#f2f2f7',
    show: false,
    title: 'Lumen Launcher',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'src', 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.on('maximize', () => send('win:state', { maximized: true }));
  win.on('unmaximize', () => send('win:state', { maximized: false }));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (running.size === 0 || process.platform !== 'darwin') app.quit(); });
// Arrête proprement les serveurs encore allumés quand on quitte
app.on('before-quit', () => { for (const r of serverProcs.values()) { try { r.proc.stdin.write('stop\n'); } catch {} } });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

// Petite aide : enregistre un gestionnaire et renvoie les erreurs proprement à l'interface.
function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, ...args) => {
    try { return { ok: true, data: await fn(...args) }; }
    catch (e) { console.error(channel, e); return { ok: false, error: e && e.message ? e.message : String(e) }; }
  });
}

let taskSeq = 0;
function task(title) {
  const id = ++taskSeq;
  send('task', { id, title, text: title, progress: null });
  return {
    update: (text, progress = null) => send('task', { id, title, text, progress }),
    done: text => send('task', { id, title, text: text || 'Terminé', progress: 1, done: true }),
    fail: err => send('task', { id, title, text: err, done: true, error: true }),
  };
}

// --- Fenêtre ---
ipcMain.on('win:minimize', () => win && win.minimize());
ipcMain.on('win:maximize', () => win && (win.isMaximized() ? win.unmaximize() : win.maximize()));
ipcMain.on('win:close', () => win && win.close());

// --- Général ---
handle('app:info', () => ({
  version: app.getVersion(),
  platform: process.platform,
  totalRam: Math.floor(os.totalmem() / 1024 / 1024),
  dataDir: paths.base,
  dark: nativeTheme.shouldUseDarkColors,
}));
handle('settings:get', () => getSettings());
handle('settings:set', patch => { const s = { ...getSettings(), ...patch }; writeJSON(settingsFile(), s); return s; });
handle('shell:open', url => { if (/^https:\/\//.test(url)) shell.openExternal(url); });
handle('shell:openData', () => shell.openPath(paths.base));
nativeTheme.on('updated', () => send('theme:system', { dark: nativeTheme.shouldUseDarkColors }));

// --- Versions & loaders ---
handle('versions:list', () => versions.listVersions());
handle('loaders:supported', loader => loaders.supportedGameVersions(loader));
handle('loaders:versions', (loader, mc) => loaders.listLoaderVersions(loader, mc));

// --- Instances ---
handle('instances:list', () => instances.list().map(i => ({ ...i, running: running.has(i.id) })));
handle('instances:get', id => ({ ...instances.get(id), running: running.has(id) }));
handle('instances:create', data => instances.create(data));
handle('instances:update', (id, patch) => instances.update(id, patch));
handle('instances:duplicate', id => instances.duplicate(id));
handle('instances:delete', async id => {
  if (running.has(id)) throw new Error("Ferme le jeu avant de supprimer l'instance");
  await shell.trashItem(paths.instances(id));
});
handle('instances:openFolder', (id, sub) => {
  const dir = sub ? path.join(instances.gameDir(id), sub) : instances.gameDir(id);
  fs.mkdirSync(dir, { recursive: true });
  return shell.openPath(dir);
});
handle('instances:pickIcon', async id => {
  const r = await dialog.showOpenDialog(win, { title: 'Choisir une icône', filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }], properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  return instances.setIconFile(id, r.filePaths[0]);
});
handle('instances:export', async id => {
  const inst = instances.get(id);
  const r = await dialog.showSaveDialog(win, { title: "Exporter l'instance", defaultPath: `${inst.name}.zip`, filters: [{ name: 'Archive', extensions: ['zip'] }] });
  if (r.canceled || !r.filePath) return false;
  const t = task(`Export de ${inst.name}`);
  instances.exportZip(id, r.filePath);
  t.done('Instance exportée');
  shell.showItemInFolder(r.filePath);
  return true;
});
handle('instances:import', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Importer une instance ou un modpack', filters: [{ name: 'Instance ou modpack', extensions: ['zip', 'mrpack'] }], properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const file = r.filePaths[0];
  const t = task('Importation');
  try {
    const inst = file.endsWith('.mrpack')
      ? await modrinth.installModpack({ file, onStatus: (x, p) => t.update(x, p) })
      : instances.importZip(file);
    t.done(`${inst.name} importée`);
    return inst;
  } catch (e) { t.fail(e.message); throw e; }
});

// --- Contenu ---
handle('content:list', (id, type) => instances.listContent(id, type));
handle('content:toggle', (id, type, file) => instances.toggleContent(id, type, file));
handle('content:remove', (id, type, file) => instances.removeContent(id, type, file));
handle('content:addFiles', (id, type, files) => instances.addContentFiles(id, type, files));
handle('content:pick', async (id, type) => {
  const r = await dialog.showOpenDialog(win, { title: 'Ajouter des fichiers', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Fichiers', extensions: type === 'mods' ? ['jar'] : ['zip'] }] });
  if (r.canceled) return 0;
  instances.addContentFiles(id, type, r.filePaths);
  return r.filePaths.length;
});
handle('worlds:list', id => instances.listWorlds(id));
handle('screenshots:list', id => instances.listScreenshots(id));
handle('screenshots:read', (id, name) => instances.readScreenshot(id, name));
handle('screenshots:show', (id, name) => shell.showItemInFolder(path.join(instances.gameDir(id), 'screenshots', path.basename(name))));

// --- Comptes ---
handle('accounts:list', () => accounts.list());
handle('accounts:addMicrosoft', () => accounts.addMicrosoft(win));
handle('accounts:addOffline', name => accounts.addOffline(name));
handle('accounts:remove', id => accounts.remove(id));
handle('accounts:setActive', id => accounts.setActive(id));

// --- Modrinth ---
handle('modrinth:search', opts => modrinth.search(opts));
handle('modrinth:project', id => modrinth.getProject(id));
handle('modrinth:versions', (id, opts) => modrinth.getVersions(id, opts));
handle('modrinth:install', async (instanceId, projectId, opts = {}) => {
  const t = task('Installation');
  try {
    const list = await modrinth.installToInstance(instanceId, projectId, { ...opts, onStatus: x => t.update(x) });
    t.done(list.length > 1 ? `${list[0]} + ${list.length - 1} dépendance(s) installés` : `${list[0]} installé`);
    return list;
  } catch (e) { t.fail(e.message); throw e; }
});
handle('modrinth:checkUpdates', (id, type) => modrinth.checkUpdates(id, type));
handle('modrinth:applyUpdates', async (id, updates, type) => {
  const t = task('Mises à jour');
  try {
    let n = 0;
    for (const u of updates) { t.update(`Mise à jour ${++n}/${updates.length}`, n / updates.length); await modrinth.applyUpdate(id, u, type); }
    t.done(`${updates.length} élément(s) mis à jour`);
  } catch (e) { t.fail(e.message); throw e; }
});
handle('modrinth:installModpack', async (projectId, versionId) => {
  const t = task('Installation du modpack');
  try {
    const inst = await modrinth.installModpack({ projectId, versionId, onStatus: (x, p) => t.update(x, p) });
    t.done(`${inst.name} est prêt`);
    return inst;
  } catch (e) { t.fail(e.message); throw e; }
});

// --- Java ---
handle('java:list', () => java.listManaged());
handle('java:test', p => java.testJava(p));
handle('java:pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choisir un exécutable Java', properties: ['openFile'], filters: process.platform === 'win32' ? [{ name: 'Java', extensions: ['exe'] }] : [] });
  return r.canceled ? null : r.filePaths[0];
});

// --- Jeu ---
function pushLog(id, entry) {
  let buf = logBuffers.get(id);
  if (!buf) { buf = []; logBuffers.set(id, buf); }
  buf.push(entry);
  if (buf.length > 5000) buf.splice(0, buf.length - 5000);
}

handle('game:logs', id => logBuffers.get(id) || []);
handle('game:clearLogs', id => logBuffers.set(id, []));
handle('game:kill', id => { const r = running.get(id); if (r) r.proc.kill(); });
handle('game:launch', async (id, opts = {}) => {
  if (running.has(id)) throw new Error('Cette instance est déjà lancée');
  const inst = instances.get(id);
  const settings = getSettings();
  logBuffers.set(id, []);
  const t = task(`Lancement de ${inst.name}`);
  send('game', { instanceId: id, type: 'state', state: 'preparing' });
  try {
    const auth = opts.offlineName ? { name: opts.offlineName, uuid: require('./src/main/util').offlineUUID(opts.offlineName), accessToken: '0', userType: 'legacy' } : await accounts.getLaunchAuth();
    const proc = await launch({
      instance: opts.joinServer ? { ...inst, joinServer: opts.joinServer } : inst,
      gameDir: instances.gameDir(id),
      auth,
      settings,
      emit: ev => {
        if (ev.type === 'status') t.update(ev.text, ev.progress);
        else if (ev.type === 'log') { pushLog(id, ev); send('game', { instanceId: id, ...ev }); }
        else if (ev.type === 'resolved') instances.update(id, { _versionId: ev.versionId, _resolvedFor: ev.key });
      },
    });
    const start = Date.now();
    running.set(id, { proc, start });
    instances.update(id, { lastPlayed: start });
    t.done(`${inst.name} est lancé`);
    send('game', { instanceId: id, type: 'state', state: 'running' });
    if (settings.closeOnLaunch && win) setTimeout(() => win && win.hide(), 2500);
    proc.on('close', code => {
      running.delete(id);
      const cur = instances.get(id);
      instances.update(id, { playTime: (cur.playTime || 0) + Math.round((Date.now() - start) / 1000) });
      const crashed = code !== 0 && code !== null;
      const entry = { type: 'log', line: `[Lumen] Le jeu s'est fermé (code ${code})`, level: crashed ? 'ERROR' : 'INFO' };
      pushLog(id, entry);
      send('game', { instanceId: id, ...entry });
      send('game', { instanceId: id, type: 'state', state: 'stopped', code, crashed });
      if (win && !win.isVisible()) win.show();
    });
    return true;
  } catch (e) {
    t.fail(e.message);
    const entry = { type: 'log', line: `[Lumen] Erreur : ${e.message}`, level: 'ERROR' };
    pushLog(id, entry);
    send('game', { instanceId: id, ...entry });
    send('game', { instanceId: id, type: 'state', state: 'stopped', error: e.message });
    throw e;
  }
});

// --- Serveurs ---
function serverState(id) {
  const r = serverProcs.get(id);
  return r ? { state: r.state, players: [...r.players], start: r.start } : { state: 'stopped', players: [] };
}
function pushServerLog(id, line, level = 'INFO') {
  let buf = serverLogs.get(id);
  if (!buf) { buf = []; serverLogs.set(id, buf); }
  const entry = { line, level };
  buf.push(entry);
  if (buf.length > 5000) buf.splice(0, buf.length - 5000);
  send('server', { serverId: id, type: 'log', ...entry });
}
function setServerState(id, state) {
  const r = serverProcs.get(id);
  if (r) r.state = state;
  send('server', { serverId: id, type: 'state', ...serverState(id), state });
}

handle('servers:list', () => servers.list().map(s => ({ ...s, ...serverState(s.id) })));
handle('servers:get', id => ({ ...servers.get(id), ...serverState(id), addresses: servers.localAddresses() }));
handle('servers:create', data => servers.create(data));
handle('servers:update', (id, patch) => servers.update(id, patch));
handle('servers:supported', type => servers.supportedGameVersions(type));
handle('servers:typeVersions', (type, mc) => servers.listTypeVersions(type, mc));
handle('servers:properties', id => servers.readProperties(id));
handle('servers:setProperties', (id, patch) => {
  if (serverProcs.has(id)) pushServerLog(id, '[Lumen] Réglages enregistrés : ils seront appliqués au prochain redémarrage', 'WARN');
  return servers.writeProperties(id, patch);
});
handle('servers:lists', id => ({ ops: servers.readList(id, 'ops.json'), whitelist: servers.readList(id, 'whitelist.json'), banned: servers.readList(id, 'banned-players.json') }));
handle('servers:logs', id => serverLogs.get(id) || []);
handle('servers:openFolder', (id, sub) => { const d = sub ? path.join(servers.filesDir(id), sub) : servers.filesDir(id); fs.mkdirSync(d, { recursive: true }); return shell.openPath(d); });
handle('servers:world', id => servers.listWorlds(id));
handle('servers:resetWorld', id => { if (serverProcs.has(id)) throw new Error("Arrête le serveur d'abord"); servers.resetWorld(id); });
handle('servers:content', id => servers.listContent(id));
handle('servers:toggleContent', (id, f) => servers.toggleContent(id, f));
handle('servers:removeContent', (id, f) => servers.removeContent(id, f));
handle('servers:installContent', async (id, projectId) => {
  const t = task('Installation');
  try { const l = await servers.installContent(id, projectId); t.done(`${l[0]} installé${l.length > 1 ? ` (+${l.length - 1} dépendance(s))` : ''}`); return l; }
  catch (e) { t.fail(e.message); throw e; }
});
handle('servers:delete', async id => {
  if (serverProcs.has(id)) throw new Error("Arrête le serveur avant de le supprimer");
  await shell.trashItem(paths.file('servers', id));
});
handle('servers:command', (id, cmd) => {
  const r = serverProcs.get(id);
  if (!r) throw new Error("Le serveur n'est pas allumé");
  pushServerLog(id, '> ' + cmd, 'CMD');
  r.proc.stdin.write(cmd.replace(/^\//, '') + '\n');
});
handle('servers:stop', id => {
  const r = serverProcs.get(id);
  if (!r) return;
  setServerState(id, 'stopping');
  try { r.proc.stdin.write('stop\n'); } catch {}
  r.killTimer = setTimeout(() => { try { r.proc.kill(); } catch {} }, 30000);
});
handle('servers:kill', id => { const r = serverProcs.get(id); if (r) r.proc.kill('SIGKILL'); });
handle('servers:start', async id => {
  if (serverProcs.has(id)) throw new Error('Le serveur est déjà allumé');
  const s = servers.get(id);
  serverLogs.set(id, []);
  const t = task(`Démarrage de ${s.name}`);
  const placeholder = { proc: null, state: 'preparing', players: new Set(), start: null };
  serverProcs.set(id, placeholder);
  setServerState(id, 'preparing');
  try {
    const { javaPath, args, dir } = await servers.prepare(id, (x, p) => t.update(x, p ?? null), (l, lv) => pushServerLog(id, l, lv));
    pushServerLog(id, `[Lumen] Démarrage avec ${javaPath}`);
    const proc = spawn(javaPath, args, { cwd: dir, windowsHide: true });
    placeholder.proc = proc;
    placeholder.start = Date.now();
    servers.update(id, { lastStarted: Date.now() });
    setServerState(id, 'starting');
    t.done('Le serveur démarre…');
    let buf = '';
    const onData = (d, isErr) => {
      buf += d.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        const level = /\b(ERROR|FATAL)\b|Exception/.test(line) ? 'ERROR' : /\bWARN\b/.test(line) || isErr ? 'WARN' : 'INFO';
        pushServerLog(id, line, level);
        if (/\bDone \(/.test(line)) setServerState(id, 'running');
        let m = /:\s(?:\[[^\]]+\]\s)?([A-Za-z0-9_]{2,16}) joined the game/.exec(line);
        if (m) { placeholder.players.add(m[1]); send('server', { serverId: id, type: 'players', players: [...placeholder.players] }); }
        m = /:\s(?:\[[^\]]+\]\s)?([A-Za-z0-9_]{2,16}) left the game/.exec(line);
        if (m) { placeholder.players.delete(m[1]); send('server', { serverId: id, type: 'players', players: [...placeholder.players] }); }
        if (/FAILED TO BIND TO PORT/i.test(line)) pushServerLog(id, '[Lumen] Le port est déjà utilisé : change-le dans les réglages du serveur.', 'ERROR');
        if (/You need to agree to the EULA/i.test(line)) pushServerLog(id, '[Lumen] Le CLUF n’est pas accepté (eula.txt).', 'ERROR');
      }
    };
    proc.stdout.on('data', d => onData(d, false));
    proc.stderr.on('data', d => onData(d, true));
    proc.on('close', code => {
      clearTimeout(placeholder.killTimer);
      serverProcs.delete(id);
      const cur = servers.get(id);
      servers.update(id, { playTime: (cur.playTime || 0) + Math.round((Date.now() - placeholder.start) / 1000) });
      pushServerLog(id, `[Lumen] Serveur arrêté (code ${code})`, code ? 'ERROR' : 'INFO');
      send('server', { serverId: id, type: 'state', state: 'stopped', players: [], code, crashed: code !== 0 && code !== null && placeholder.state !== 'stopping' });
    });
    return true;
  } catch (e) {
    serverProcs.delete(id);
    t.fail(e.message);
    pushServerLog(id, `[Lumen] Erreur : ${e.message}`, 'ERROR');
    send('server', { serverId: id, type: 'state', state: 'stopped', players: [], error: e.message });
    throw e;
  }
});

// --- Bedrock (Windows) ---
// Une seule instance Bedrock peut tourner à la fois (le jeu ne s'ouvre qu'une fois).
let bedrockSession = null; // { id, start, phase: 'starting' | 'running' | 'restoring' }

function bedrockState() {
  return bedrockSession ? { id: bedrockSession.id, phase: bedrockSession.phase } : null;
}
function sendBedrock(extra = {}) { send('bedrock', { session: bedrockState(), ...extra }); }

// Surveille le jeu jusqu'à sa fermeture, puis remet les données en place
async function watchBedrock() {
  const s = bedrockSession;
  while (bedrockSession === s && await bedrock.isGameRunning()) await new Promise(r => setTimeout(r, 3000));
  if (bedrockSession !== s) return;
  s.phase = 'restoring';
  sendBedrock();
  try {
    await bedrock.restore();
    const inst = bedrock.get(s.id);
    bedrock.update(s.id, { playTime: (inst.playTime || 0) + Math.round((Date.now() - s.start) / 1000) });
    bedrockSession = null;
    sendBedrock({ event: 'closed', id: s.id });
  } catch (e) {
    bedrockSession = null;
    sendBedrock({ event: 'error', id: s.id, error: `Remise en place impossible : ${e.message}. Lumen réessaiera au prochain démarrage.` });
  }
}

handle('bedrock:status', () => ({ ...bedrock.status(), session: bedrockState() }));
handle('bedrock:list', () => bedrock.list());
handle('bedrock:get', id => bedrock.get(id));
handle('bedrock:create', data => bedrock.create(data));
handle('bedrock:update', (id, patch) => bedrock.update(id, patch));
handle('bedrock:duplicate', id => bedrock.duplicate(id));
handle('bedrock:delete', async id => { await shell.trashItem(bedrock.remove(id)); });
handle('bedrock:openFolder', (id, part = 'user') => shell.openPath(bedrock.liveDir(id, part === 'shared' ? 'shared' : 'user')));
handle('bedrock:packs', id => bedrock.listPacks(id));
handle('bedrock:removePack', (id, folder) => bedrock.removePack(id, folder));
handle('bedrock:setGlobal', (id, uuid, on) => bedrock.setGlobal(id, uuid, on));
handle('bedrock:worlds', id => bedrock.listWorlds(id));
handle('bedrock:setWorldPack', (id, world, uuid, on) => bedrock.setWorldPack(id, world, uuid, on));
handle('bedrock:deleteWorld', async (id, world) => {
  if (bedrockSession && bedrockSession.id === id) throw new Error('Ferme le jeu avant de supprimer un monde');
  await shell.trashItem(bedrock.removeWorld(id, world));
});
handle('bedrock:exportWorld', async (id, world, name) => {
  const r = await dialog.showSaveDialog(win, { title: 'Exporter le monde', defaultPath: `${String(name || 'monde').replace(/[\\/:*?"<>|]/g, '')}.mcworld`, filters: [{ name: 'Monde Bedrock', extensions: ['mcworld'] }] });
  if (r.canceled || !r.filePath) return false;
  bedrock.exportWorld(id, world, r.filePath);
  shell.showItemInFolder(r.filePath);
  return true;
});
handle('bedrock:importFiles', (id, files) => bedrock.importFiles(id, files));
handle('bedrock:pickImport', async id => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Ajouter des add-ons, packs ou mondes',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Fichiers Bedrock', extensions: ['mcaddon', 'mcpack', 'mcworld', 'mctemplate', 'zip'] }],
  });
  if (r.canceled || !r.filePaths.length) return [];
  return bedrock.importFiles(id, r.filePaths);
});

handle('bedrock:play', async id => {
  if (bedrockSession) throw new Error('Une instance Bedrock est déjà en cours');
  if (await bedrock.isGameRunning()) throw new Error('Minecraft Bedrock est déjà ouvert : ferme-le d’abord pour changer d’instance.');
  const inst = bedrock.get(id);
  bedrockSession = { id, start: Date.now(), phase: 'starting' };
  sendBedrock();
  try {
    await bedrock.activate(id);
    let started = false;
    for (const uri of bedrock.launchUris(inst.edition)) {
      try { await shell.openExternal(uri); } catch { continue; }
      started = await bedrock.waitFor(() => bedrock.isGameRunning(), 45000);
      if (started) break;
    }
    if (!started) throw new Error(`${bedrock.EDITIONS[inst.edition].name} ne s'est pas ouvert. Vérifie qu'il est installé et que tu peux le lancer depuis le menu Démarrer.`);
    bedrockSession.phase = 'running';
    bedrockSession.start = Date.now();
    bedrock.update(id, { lastPlayed: Date.now() });
    sendBedrock({ event: 'started', id });
    watchBedrock();
    return true;
  } catch (e) {
    await bedrock.restore().catch(() => {});
    bedrockSession = null;
    sendBedrock();
    throw e;
  }
});

// Au démarrage : si Lumen a été fermé pendant une partie Bedrock, on reprend la surveillance ou on remet tout en place
app.whenReady().then(async () => {
  const st = bedrock.status();
  if (!st.supported || !st.active) return;
  if (await bedrock.isGameRunning()) {
    bedrockSession = { id: st.active.instanceId, start: st.active.since || Date.now(), phase: 'running' };
    watchBedrock();
  } else {
    await bedrock.restore().catch(e => console.error('bedrock restore', e));
  }
});

// --- Mises à jour de Lumen ---
const updater = require('./src/main/updater');
app.whenReady().then(() => updater.init(send));
handle('update:state', () => updater.getState());
handle('update:check', () => updater.check(true));
handle('update:install', () => updater.install());
handle('update:openPage', () => shell.openExternal(updater.getState().url || updater.RELEASES_URL));
