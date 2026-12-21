// Serveurs Minecraft : création, installation, démarrage, console, réglages.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const paths = require('./paths');
const { getJSON, download } = require('./http');
const { readJSON, writeJSON } = require('./store');
const { slug } = require('./util');
const versions = require('./versions');
const java = require('./java');

const FABRIC = 'https://meta.fabricmc.net/v2';
const PAPER = 'https://fill.papermc.io/v3/projects/paper';
const FORGE_MAVEN = 'https://maven.minecraftforge.net/net/minecraftforge/forge';
const NEO_MAVEN = 'https://maven.neoforged.net/releases/net/neoforged/neoforge';

const TYPES = ['vanilla', 'paper', 'fabric', 'forge', 'neoforge'];

const root = (...x) => paths.file('servers', ...x);
const metaFile = id => root(id, 'server.json');
const filesDir = id => root(id, 'files');

function list() {
  fs.mkdirSync(root(), { recursive: true });
  return fs.readdirSync(root(), { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => readJSON(metaFile(d.name)))
    .filter(Boolean)
    .sort((a, b) => (b.lastStarted || b.createdAt) - (a.lastStarted || a.createdAt));
}

function get(id) {
  const s = readJSON(metaFile(id));
  if (!s) throw new Error('Serveur introuvable');
  return s;
}

function update(id, patch) {
  const s = { ...get(id), ...patch, id };
  if (['mcVersion', 'type', 'loaderVersion'].some(k => k in patch)) delete s.installedFor;
  writeJSON(metaFile(id), s);
  return s;
}

// --- server.properties ---
function readProperties(id) {
  const f = path.join(filesDir(id), 'server.properties');
  const props = {};
  if (!fs.existsSync(f)) return props;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i > 0) props[line.slice(0, i).trim()] = line.slice(i + 1).replace(/\\:/g, ':').replace(/\\=/g, '=');
  }
  return props;
}

function writeProperties(id, patch) {
  const f = path.join(filesDir(id), 'server.properties');
  const lines = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split(/\r?\n/) : ['#Minecraft server properties'];
  const done = new Set();
  const out = lines.map(line => {
    const i = line.indexOf('=');
    if (line.startsWith('#') || i < 0) return line;
    const k = line.slice(0, i).trim();
    if (k in patch) { done.add(k); return `${k}=${patch[k]}`; }
    return line;
  });
  for (const [k, v] of Object.entries(patch)) if (!done.has(k)) out.push(`${k}=${v}`);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, out.filter((l, i, a) => l || i < a.length - 1).join('\n') + '\n');
  if (patch['server-port']) update(id, { port: Number(patch['server-port']) });
  return readProperties(id);
}

function create(data) {
  if (!TYPES.includes(data.type)) throw new Error('Type de serveur inconnu');
  if (!data.eula) throw new Error("Tu dois accepter le CLUF de Minecraft pour créer un serveur");
  const base = slug(data.name || 'serveur');
  let id = base;
  for (let n = 2; fs.existsSync(root(id)); n++) id = `${base}-${n}`;
  const port = Number(data.port) || nextFreePort();
  const s = {
    id,
    name: data.name || 'Mon serveur',
    icon: data.icon || { emoji: '🏰', colors: ['#5e5ce6', '#bf5af2'] },
    type: data.type,
    mcVersion: data.mcVersion,
    loaderVersion: data.loaderVersion || null,
    ram: Number(data.ram) || 2048,
    port,
    createdAt: Date.now(),
    lastStarted: 0,
    playTime: 0,
  };
  fs.mkdirSync(filesDir(id), { recursive: true });
  writeJSON(metaFile(id), s);
  fs.writeFileSync(path.join(filesDir(id), 'eula.txt'), `# Accepté dans Lumen Launcher le ${new Date().toISOString()}\n# https://aka.ms/MinecraftEULA\neula=true\n`);
  writeProperties(id, {
    'server-port': port,
    motd: (data.motd || `${s.name} · propulsé par Lumen`).replace(/\n/g, ' '),
    'max-players': data.maxPlayers || 10,
    gamemode: data.gamemode || 'survival',
    difficulty: data.difficulty || 'normal',
    'online-mode': data.onlineMode === false ? 'false' : 'true',
    pvp: 'true',
    'white-list': 'false',
    'view-distance': 10,
    'spawn-protection': 0,
    'level-seed': data.seed || '',
  });
  return s;
}

function nextFreePort() {
  const used = new Set(list().map(s => s.port));
  let p = 25565;
  while (used.has(p)) p++;
  return p;
}

// --- Installation des fichiers du serveur ---
async function latestFabricInstaller() {
  const list = await getJSON(`${FABRIC}/versions/installer`);
  return (list.find(i => i.stable) || list[0]).version;
}

async function paperVersions() {
  const data = await getJSON(PAPER);
  return Object.values(data.versions || {}).flat();
}

async function paperBuilds(mc) {
  const builds = await getJSON(`${PAPER}/versions/${encodeURIComponent(mc)}/builds`);
  return builds;
}

async function supportedGameVersions(type) {
  if (type === 'paper') return paperVersions();
  return null; // les autres types partagent les listes du client
}

async function listTypeVersions(type, mc) {
  if (type === 'paper') {
    const builds = await paperBuilds(mc);
    return builds.map(b => ({ id: String(b.id), label: `Build ${b.id}`, stable: b.channel === 'STABLE', recommended: false }))
      .sort((a, b) => Number(b.id) - Number(a.id))
      .map((b, i, arr) => ({ ...b, recommended: b === arr.find(x => x.stable) }));
  }
  return require('./loaders').listLoaderVersions(type, mc);
}

function runJar(javaPath, jar, args, cwd, log) {
  return new Promise((resolve, reject) => {
    const p = spawn(javaPath, ['-jar', jar, ...args], { cwd, windowsHide: true });
    p.stdout.on('data', d => log(d.toString()));
    p.stderr.on('data', d => log(d.toString()));
    p.on('error', reject);
    p.on('close', c => (c === 0 ? resolve() : reject(new Error(`L'installateur s'est arrêté (code ${c})`))));
  });
}

// Prépare les fichiers et renvoie { javaPath, args } pour démarrer.
async function prepare(id, onStatus, log) {
  const s = get(id);
  const dir = filesDir(id);
  onStatus(`Préparation de Minecraft ${s.mcVersion}…`);
  const vanilla = await versions.ensureVanillaJson(s.mcVersion);
  const javaPath = s.javaPath || await java.ensureJava((vanilla.javaVersion || {}).majorVersion || 8, (t, p) => onStatus(t, p));
  const key = `${s.type}|${s.mcVersion}|${s.loaderVersion}`;
  const fresh = s.installedFor !== key;

  let launch;
  if (s.type === 'vanilla') {
    const d = vanilla.downloads && vanilla.downloads.server;
    if (!d) throw new Error("Mojang ne fournit pas de serveur pour cette version");
    onStatus('Téléchargement du serveur…');
    await download(d.url, path.join(dir, 'server.jar'), { sha1: d.sha1 });
    launch = ['-jar', 'server.jar'];
  } else if (s.type === 'paper') {
    const jar = path.join(dir, 'paper.jar');
    if (fresh || !fs.existsSync(jar)) {
      onStatus('Téléchargement de Paper…');
      const builds = await paperBuilds(s.mcVersion);
      const b = builds.find(x => String(x.id) === String(s.loaderVersion)) || builds.find(x => x.channel === 'STABLE') || builds[0];
      if (!b) throw new Error('Aucune build Paper pour cette version');
      const dl = b.downloads['server:default'];
      fs.rmSync(jar, { force: true });
      await download(dl.url, jar);
    }
    launch = ['-jar', 'paper.jar'];
  } else if (s.type === 'fabric') {
    const jar = path.join(dir, 'fabric-server-launch.jar');
    if (fresh || !fs.existsSync(jar)) {
      onStatus('Téléchargement de Fabric…');
      const inst = await latestFabricInstaller();
      fs.rmSync(jar, { force: true });
      await download(`${FABRIC}/versions/loader/${encodeURIComponent(s.mcVersion)}/${encodeURIComponent(s.loaderVersion)}/${inst}/server/jar`, jar);
    }
    // Le lanceur Fabric a besoin du serveur vanilla : on le fournit nous-mêmes (vérifié par SHA-1)
    const d = vanilla.downloads && vanilla.downloads.server;
    if (d) await download(d.url, path.join(dir, 'server.jar'), { sha1: d.sha1 });
    launch = ['-jar', 'fabric-server-launch.jar'];
  } else {
    // Forge / NeoForge : installateur officiel en mode serveur
    if (fresh) {
      const v = s.loaderVersion;
      const url = s.type === 'forge' ? `${FORGE_MAVEN}/${v}/forge-${v}-installer.jar` : `${NEO_MAVEN}/${v}/neoforge-${v}-installer.jar`;
      const installer = paths.cache('installers', path.basename(url));
      onStatus(`Téléchargement de ${s.type === 'forge' ? 'Forge' : 'NeoForge'}…`);
      await download(url, installer);
      onStatus('Installation du serveur (1 à 3 minutes)…');
      const flags = s.type === 'neoforge' ? ['--install-server', '--installServer'] : ['--installServer', '--install-server'];
      let err;
      for (const f of flags) {
        try { await runJar(javaPath, installer, [f, dir], dir, t => t.split('\n').forEach(l => l.trim() && log('[Installateur] ' + l, 'INFO'))); err = null; break; } catch (e) { err = e; }
      }
      if (err) throw err;
    }
    launch = forgeLaunchArgs(dir);
    if (!launch) throw new Error("Impossible de trouver les fichiers de démarrage de Forge");
  }

  if (fresh) update(id, { installedFor: key });
  const cur = get(id);
  const jvm = [`-Xmx${cur.ram}M`, `-Xms${Math.min(1024, cur.ram)}M`, '-Dlog4j2.formatMsgNoLookups=true'];
  if (cur.jvmArgs) jvm.push(...cur.jvmArgs.split(/\s+/).filter(Boolean));
  return { javaPath, args: [...jvm, ...launch, 'nogui'], dir };
}

// Trouve comment démarrer un serveur Forge/NeoForge installé.
function forgeLaunchArgs(dir) {
  const argName = process.platform === 'win32' ? 'win_args.txt' : 'unix_args.txt';
  const walk = (d, depth = 0) => {
    if (depth > 7 || !fs.existsSync(d)) return null;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isFile() && e.name === argName) return p;
      if (e.isDirectory()) { const r = walk(p, depth + 1); if (r) return r; }
    }
    return null;
  };
  const argFile = walk(path.join(dir, 'libraries', 'net'));
  if (argFile) return [`@${path.relative(dir, argFile)}`];
  const jar = fs.readdirSync(dir).find(f => /^(forge|neoforge)-.*\.jar$/i.test(f) && !/installer/i.test(f));
  return jar ? ['-jar', jar] : null;
}

// --- Joueurs ---
function readList(id, file) {
  return readJSON(path.join(filesDir(id), file), []);
}

function localAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  }
  return out;
}

function listWorlds(id) {
  const props = readProperties(id);
  const level = props['level-name'] || 'world';
  const p = path.join(filesDir(id), level);
  return { name: level, exists: fs.existsSync(p) };
}

function resetWorld(id) {
  const level = readProperties(id)['level-name'] || 'world';
  for (const suffix of ['', '_nether', '_the_end']) fs.rmSync(path.join(filesDir(id), level + suffix), { recursive: true, force: true });
}

function contentDir(id) {
  const s = get(id);
  return path.join(filesDir(id), s.type === 'paper' ? 'plugins' : 'mods');
}

function listContent(id) {
  const dir = contentDir(id);
  if (!fs.existsSync(dir)) return [];
  const idx = readJSON(root(id, 'content.json'), {});
  return fs.readdirSync(dir).filter(f => /\.jar(\.disabled)?$/i.test(f)).map(f => {
    const base = f.replace(/\.disabled$/, '');
    const k = idx[base] || {};
    return { file: f, enabled: !f.endsWith('.disabled'), title: k.title || base.replace(/\.jar$/i, ''), version: k.versionNumber || '', icon: k.icon || null, description: k.description || '', projectId: k.projectId || null };
  }).sort((a, b) => a.title.localeCompare(b.title));
}

function toggleContent(id, file) {
  const dir = contentDir(id);
  const to = file.endsWith('.disabled') ? file.replace(/\.disabled$/, '') : file + '.disabled';
  fs.renameSync(path.join(dir, file), path.join(dir, to));
}

function removeContent(id, file) {
  fs.rmSync(path.join(contentDir(id), file), { force: true });
}

// Installe un mod ou un plugin Modrinth (et ses dépendances obligatoires).
async function installContent(id, projectId, seen = new Set()) {
  if (seen.has(projectId)) return [];
  seen.add(projectId);
  const s = get(id);
  const loaders = s.type === 'paper' ? ['paper', 'spigot', 'bukkit'] : s.type === 'vanilla' ? [] : [s.type];
  if (!loaders.length) throw new Error('Un serveur Vanilla ne peut pas avoir de mods : choisis Paper, Fabric, Forge ou NeoForge');
  const API = 'https://api.modrinth.com/v2';
  const qs = new URLSearchParams({ game_versions: JSON.stringify([s.mcVersion]), loaders: JSON.stringify(loaders) });
  const list = await getJSON(`${API}/project/${encodeURIComponent(projectId)}/version?${qs}`);
  const v = list.find(x => x.version_type === 'release') || list[0];
  if (!v) throw new Error(`Pas de version compatible avec ${s.mcVersion}`);
  const project = await getJSON(`${API}/project/${encodeURIComponent(projectId)}`);
  if (project.server_side === 'unsupported') throw new Error(`${project.title} ne fonctionne que côté client`);
  const file = v.files.find(f => f.primary) || v.files[0];
  const dir = contentDir(id);
  await download(file.url, path.join(dir, file.filename), { sha1: file.hashes.sha1 });
  const idxFile = root(id, 'content.json');
  const idx = readJSON(idxFile, {});
  for (const [f, info] of Object.entries(idx)) if (info.projectId === projectId && f !== file.filename) { fs.rmSync(path.join(dir, f), { force: true }); delete idx[f]; }
  idx[file.filename] = { projectId, versionNumber: v.version_number, title: project.title, icon: project.icon_url, description: project.description };
  writeJSON(idxFile, idx);
  const done = [project.title];
  for (const dep of v.dependencies || []) {
    if (dep.dependency_type !== 'required' || !dep.project_id) continue;
    try { done.push(...await installContent(id, dep.project_id, seen)); } catch {}
  }
  return done;
}

module.exports = {
  TYPES, list, get, update, create, filesDir, readProperties, writeProperties,
  supportedGameVersions, listTypeVersions, prepare, readList, localAddresses,
  listWorlds, resetWorld, listContent, toggleContent, removeContent, installContent, contentDir,
};
