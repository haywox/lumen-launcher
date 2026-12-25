// Minecraft Bedrock (Windows) : instances séparées pour la version du jeu installée via le Store / l'app Xbox.
//
// Bedrock lit ses données dans deux dossiers "com.mojang" :
//   %APPDATA%\Minecraft Bedrock\Users\Shared\games\com.mojang   -> packs de ressources, de comportement, de skins
//   %APPDATA%\Minecraft Bedrock\Users\<id>\games\com.mojang     -> mondes, réglages, modèles de monde
// Chaque instance Lumen garde sa copie de ces deux dossiers ("shared" et "user").
// Au lancement, Lumen met de côté les dossiers du joueur (renommés en *.lumen-original), place ceux de l'instance,
// puis remet tout comme avant quand le jeu se ferme. Rien n'est jamais supprimé.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const AdmZip = require('adm-zip');
const paths = require('./paths');
const { readJSON, writeJSON } = require('./store');
const { slug } = require('./util');

const EDITIONS = {
  release: { name: 'Minecraft Bedrock', folder: 'Minecraft Bedrock', uri: 'minecraft:', productId: '9NBLGGH2JHXJ' },
  preview: { name: 'Minecraft Preview', folder: 'Minecraft Bedrock Preview', uri: 'minecraft-preview:', productId: '9P5X4QVLC2XR' },
};
const PROCESS_NAME = 'Minecraft.Windows.exe';
const BACKUP_SUFFIX = '.lumen-original';

// Où vont les contenus importés : partie (shared/user) + sous-dossier de com.mojang
const KINDS = {
  resources: { part: 'shared', dir: 'resource_packs', label: 'Pack de ressources' },
  behaviors: { part: 'shared', dir: 'behavior_packs', label: 'Pack de comportement' },
  skins: { part: 'shared', dir: 'skin_packs', label: 'Pack de skins' },
  templates: { part: 'user', dir: 'world_templates', label: 'Modèle de monde' },
};
const PACK_DIRS = [
  ['shared', 'resource_packs', 'resources'],
  ['shared', 'behavior_packs', 'behaviors'],
  ['shared', 'skin_packs', 'skins'],
  ['shared', 'development_resource_packs', 'resources'],
  ['shared', 'development_behavior_packs', 'behaviors'],
  ['shared', 'development_skin_packs', 'skins'],
  ['user', 'world_templates', 'templates'],
];

/* ---------- Emplacements ---------- */
const appData = () => process.env.LUMEN_BEDROCK_APPDATA || process.env.APPDATA || '';
const root = (...x) => paths.file('bedrock', ...x);
const metaFile = id => root(id, 'instance.json');
const activeFile = () => paths.file('bedrock-active.json');
const usersDir = edition => path.join(appData(), EDITIONS[edition].folder, 'Users');

function supported() {
  return process.platform === 'win32' || !!process.env.LUMEN_BEDROCK_APPDATA;
}

// Le dossier "Users\<id>" du joueur : celui qui a servi le plus récemment
function findUserDir(edition) {
  const dir = usersDir(edition);
  if (!fs.existsSync(dir)) return null;
  const candidates = fs.readdirSync(dir, { withFileTypes: true })
    .filter(d => d.isDirectory() && d.name.toLowerCase() !== 'shared' && !d.name.endsWith(BACKUP_SUFFIX))
    .map(d => {
      const p = path.join(dir, d.name, 'games', 'com.mojang');
      let t = 0;
      try { t = fs.statSync(p).mtimeMs; } catch { return null; }
      return { p, t };
    })
    .filter(Boolean)
    .sort((a, b) => b.t - a.t);
  return candidates.length ? candidates[0].p : null;
}

function targets(edition) {
  const user = findUserDir(edition);
  return {
    shared: path.join(usersDir(edition), 'Shared', 'games', 'com.mojang'),
    user,
  };
}

function status() {
  if (!supported()) return { supported: false, editions: {} };
  const editions = {};
  for (const e of Object.keys(EDITIONS)) {
    const base = path.join(appData(), EDITIONS[e].folder);
    editions[e] = { installed: fs.existsSync(base), ready: !!findUserDir(e) };
  }
  const uwp = path.join(process.env.LOCALAPPDATA || '', 'Packages', 'Microsoft.MinecraftUWP_8wekyb3d8bbwe', 'LocalState', 'games', 'com.mojang');
  return { supported: true, editions, legacyUwp: !!process.env.LOCALAPPDATA && fs.existsSync(uwp), active: readJSON(activeFile()) };
}

/* ---------- Déplacements de dossiers ---------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Renomme un dossier, en réessayant (le jeu peut garder des fichiers ouverts quelques secondes après sa fermeture)
async function moveDir(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  let lastErr;
  for (let i = 0; i < 10; i++) {
    try { fs.renameSync(from, to); return; } catch (e) {
      lastErr = e;
      if (e.code === 'EXDEV') { fs.cpSync(from, to, { recursive: true }); fs.rmSync(from, { recursive: true, force: true }); return; }
      if (!['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY'].includes(e.code)) break;
      await sleep(1000);
    }
  }
  throw new Error(`Impossible de déplacer « ${from} » : ${lastErr.message}`);
}

// Le dossier où se trouvent actuellement les données d'une instance (dans Lumen, ou en place dans le jeu si elle est active)
function liveDir(id, part) {
  const a = readJSON(activeFile());
  if (a && a.instanceId === id && a.placed && a.placed[part]) return a.placed[part];
  return root(id, part);
}

/* ---------- Instances ---------- */
function list() {
  const dir = root();
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => readJSON(metaFile(d.name)))
    .filter(Boolean)
    .sort((a, b) => (b.lastPlayed || b.createdAt || 0) - (a.lastPlayed || a.createdAt || 0));
}

function get(id) {
  const inst = readJSON(metaFile(id));
  if (!inst) throw new Error('Instance Bedrock introuvable');
  return inst;
}

function uniqueId(name) {
  const base = slug(name);
  let id = base;
  let n = 2;
  while (fs.existsSync(root(id))) id = `${base}-${n++}`;
  return id;
}

// data.copyFrom : 'current' pour partir des mondes et packs actuels du joueur, ou l'id d'une autre instance Bedrock
function create(data) {
  const id = uniqueId(data.name || 'Bedrock');
  const inst = {
    id,
    name: data.name || 'Mon monde Bedrock',
    edition: EDITIONS[data.edition] ? data.edition : 'release',
    icon: data.icon || { emoji: '🧊', colors: ['#64d2ff', '#0a84ff'] },
    favorite: false,
    createdAt: Date.now(),
    lastPlayed: 0,
    playTime: 0,
  };
  for (const part of ['shared', 'user']) fs.mkdirSync(root(id, part), { recursive: true });
  if (data.copyFrom === 'current') {
    if (readJSON(activeFile())) throw new Error('Ferme Bedrock avant de copier tes données actuelles');
    const t = targets(inst.edition);
    for (const part of ['shared', 'user']) if (t[part] && fs.existsSync(t[part])) fs.cpSync(t[part], root(id, part), { recursive: true });
  } else if (data.copyFrom && fs.existsSync(metaFile(data.copyFrom))) {
    for (const part of ['shared', 'user']) fs.cpSync(liveDir(data.copyFrom, part), root(id, part), { recursive: true });
  }
  writeJSON(metaFile(id), inst);
  return inst;
}

function update(id, patch) {
  const inst = get(id);
  const next = { ...inst, ...patch, id };
  if (!EDITIONS[next.edition]) next.edition = inst.edition;
  if (next.edition !== inst.edition && isActive(id)) throw new Error('Ferme le jeu avant de changer d’édition');
  writeJSON(metaFile(id), next);
  return next;
}

function duplicate(id) {
  const inst = get(id);
  return create({ name: `${inst.name} (copie)`, edition: inst.edition, icon: inst.icon, copyFrom: id });
}

function isActive(id) {
  const a = readJSON(activeFile());
  return !!(a && a.instanceId === id);
}

function remove(id) {
  if (isActive(id)) throw new Error('Ferme le jeu avant de supprimer cette instance');
  return root(id);
}

/* ---------- Activation / restauration ---------- */
async function activate(id) {
  const inst = get(id);
  if (readJSON(activeFile())) throw new Error('Une instance Bedrock est déjà en cours');
  const t = targets(inst.edition);
  if (!fs.existsSync(path.join(appData(), EDITIONS[inst.edition].folder))) {
    throw new Error(`${EDITIONS[inst.edition].name} n'est pas installé. Installe-le depuis le Microsoft Store ou l'app Xbox.`);
  }
  if (!t.user) throw new Error(`Lance ${EDITIONS[inst.edition].name} une fois normalement (pour créer ton profil), puis réessaie.`);

  const state = { instanceId: id, edition: inst.edition, placed: {}, backups: {}, since: Date.now() };
  writeJSON(activeFile(), state);
  try {
    for (const part of ['shared', 'user']) {
      const target = t[part];
      const backup = target + BACKUP_SUFFIX;
      if (fs.existsSync(backup)) throw new Error(`Une ancienne sauvegarde existe déjà (${backup}). Vérifie ce dossier avant de continuer.`);
      if (fs.existsSync(target)) {
        await moveDir(target, backup);
        state.backups[part] = backup;
        writeJSON(activeFile(), state);
      }
      fs.mkdirSync(root(id, part), { recursive: true });
      await moveDir(root(id, part), target);
      state.placed[part] = target;
      writeJSON(activeFile(), state);
    }
  } catch (e) {
    await restore().catch(() => {});
    throw e;
  }
  return state;
}

// Remet les données de l'instance dans Lumen et celles du joueur à leur place
async function restore() {
  const state = readJSON(activeFile());
  if (!state) return null;
  for (const part of ['shared', 'user']) {
    const placed = state.placed && state.placed[part];
    if (placed && fs.existsSync(placed)) {
      if (fs.existsSync(root(state.instanceId, part))) {
        // dossier vide recréé entre-temps : on le retire pour pouvoir ramener les données
        try { fs.rmdirSync(root(state.instanceId, part)); } catch { throw new Error(`Le dossier ${root(state.instanceId, part)} n'est pas vide`); }
      }
      await moveDir(placed, root(state.instanceId, part));
    }
    delete state.placed[part];
    const backup = state.backups && state.backups[part];
    if (backup && fs.existsSync(backup)) {
      const target = backup.slice(0, -BACKUP_SUFFIX.length);
      if (!fs.existsSync(target)) await moveDir(backup, target);
    }
    if (state.backups) delete state.backups[part];
    writeJSON(activeFile(), state);
  }
  fs.rmSync(activeFile(), { force: true });
  return state.instanceId;
}

/* ---------- Jeu ---------- */
function isGameRunning() {
  if (process.env.LUMEN_BEDROCK_FAKE_RUNNING) return Promise.resolve(fs.existsSync(process.env.LUMEN_BEDROCK_FAKE_RUNNING));
  if (process.platform !== 'win32') return Promise.resolve(false);
  return new Promise(resolve => {
    execFile('tasklist', ['/FI', `IMAGENAME eq ${PROCESS_NAME}`, '/NH', '/FO', 'CSV'], { windowsHide: true }, (err, out) => {
      resolve(!err && out.toLowerCase().includes(PROCESS_NAME.toLowerCase()));
    });
  });
}

// Liens à essayer pour démarrer le jeu, dans l'ordre
function launchUris(edition) {
  const e = EDITIONS[edition];
  return [e.uri, `msxbox://game/?productId=${e.productId}`];
}

async function waitFor(fn, timeoutMs, stepMs = 1500) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await fn()) return true;
    await sleep(stepMs);
  }
  return false;
}

/* ---------- Lecture des packs ---------- */
// manifest.json de Bedrock : JSON avec parfois des commentaires et des virgules en trop
function parseLoose(text) {
  let out = '';
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      out += c;
      if (c === '\\') { out += text[++i] || ''; continue; }
      if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; out += c; continue; }
    if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; out += '\n'; continue; }
    if (c === '/' && text[i + 1] === '*') { i += 2; while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++; i++; continue; }
    out += c;
  }
  return JSON.parse(out.replace(/^\uFEFF/, '').replace(/,(\s*[}\]])/g, '$1'));
}

function kindOf(manifest) {
  const types = (manifest.modules || []).map(m => m.type);
  if (types.includes('world_template')) return 'templates';
  if (types.includes('skin_pack')) return 'skins';
  if (types.includes('data') || types.includes('script') || types.includes('javascript') || types.includes('client_data')) return 'behaviors';
  return 'resources';
}

function readLang(dir) {
  for (const f of ['fr_FR.lang', 'en_US.lang']) {
    const p = path.join(dir, 'texts', f);
    if (!fs.existsSync(p)) continue;
    const map = {};
    for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([^#=\s][^=]*)=(.*)$/);
      if (m) map[m[1].trim()] = m[2].replace(/\s+##.*$/, '').trim();
    }
    return map;
  }
  return {};
}

const cleanText = s => String(s || '').replace(/§./g, '');
const versionStr = v => (Array.isArray(v) ? v.join('.') : String(v || ''));

function readPack(dir) {
  const mf = path.join(dir, 'manifest.json');
  if (!fs.existsSync(mf)) return null;
  let manifest;
  try { manifest = parseLoose(fs.readFileSync(mf, 'utf8')); } catch { return null; }
  const h = manifest.header || {};
  let name = h.name || path.basename(dir);
  let description = h.description || '';
  if (/^pack\.|^skinpack\./.test(name) || /^pack\./.test(description)) {
    const lang = readLang(dir);
    name = lang[name] || lang['pack.name'] || name;
    description = lang[description] || lang['pack.description'] || description;
  }
  let iconUrl = null;
  const icon = path.join(dir, 'pack_icon.png');
  try { if (fs.statSync(icon).size < 1024 * 1024) iconUrl = 'data:image/png;base64,' + fs.readFileSync(icon).toString('base64'); } catch {}
  return {
    uuid: h.uuid || null,
    version: h.version || [0, 0, 0],
    versionLabel: versionStr(h.version),
    name: cleanText(name),
    description: cleanText(description),
    kind: kindOf(manifest),
    experimental: (manifest.modules || []).some(m => m.type === 'script') || /beta|experimental/i.test(JSON.stringify(manifest.dependencies || [])),
    iconUrl,
  };
}

function listPacks(id) {
  const out = [];
  const globals = new Set(readGlobalPacks(id).map(p => p.pack_id));
  for (const [part, sub, kind] of PACK_DIRS) {
    const dir = path.join(liveDir(id, part), sub);
    if (!fs.existsSync(dir)) continue;
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      const p = readPack(path.join(dir, d.name));
      if (!p) continue;
      out.push({ ...p, kind: p.kind || kind, folder: `${part}/${sub}/${d.name}`, dev: sub.startsWith('development_'), global: globals.has(p.uuid) });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

// Chemin sûr d'un dossier de pack à partir de "part/sous-dossier/nom"
function packPath(id, folder) {
  const [part, sub, name] = String(folder).split('/');
  if (!['shared', 'user'].includes(part) || !PACK_DIRS.some(x => x[0] === part && x[1] === sub) || !name || name !== path.basename(name)) {
    throw new Error('Pack invalide');
  }
  return path.join(liveDir(id, part), sub, name);
}

function removePack(id, folder) {
  const dir = packPath(id, folder);
  const p = readPack(dir);
  fs.rmSync(dir, { recursive: true, force: true });
  if (p && p.uuid) {
    setGlobal(id, p.uuid, false);
    for (const w of listWorlds(id)) setWorldPack(id, w.folder, p.uuid, false);
  }
}

/* ---------- Packs actifs ---------- */
const globalFile = id => path.join(liveDir(id, 'user'), 'minecraftpe', 'global_resource_packs.json');
function readGlobalPacks(id) {
  const v = readJSON(globalFile(id), []);
  return Array.isArray(v) ? v : [];
}

function findPack(id, uuid) {
  return listPacksRaw(id).find(p => p.uuid === uuid);
}
function listPacksRaw(id) {
  const out = [];
  for (const [part, sub] of PACK_DIRS) {
    const dir = path.join(liveDir(id, part), sub);
    if (!fs.existsSync(dir)) continue;
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      const p = readPack(path.join(dir, d.name));
      if (p) out.push(p);
    }
  }
  return out;
}

// Active un pack de ressources pour tous les mondes (réglage "Ressources globales" du jeu)
function setGlobal(id, uuid, on) {
  let list = readGlobalPacks(id).filter(p => p.pack_id !== uuid);
  if (on) {
    const p = findPack(id, uuid);
    if (!p) throw new Error('Pack introuvable');
    if (p.kind !== 'resources') throw new Error('Seuls les packs de ressources peuvent être activés partout');
    list = [{ pack_id: uuid, version: p.version }, ...list];
  }
  writeJSON(globalFile(id), list);
}

/* ---------- Mondes ---------- */
const worldsDir = id => path.join(liveDir(id, 'user'), 'minecraftWorlds');

function worldPath(id, folder) {
  if (!folder || folder !== path.basename(folder)) throw new Error('Monde invalide');
  return path.join(worldsDir(id), folder);
}

function dirSize(dir) {
  let n = 0;
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) n += dirSize(p);
    else try { n += fs.statSync(p).size; } catch {}
  }
  return n;
}

function listWorlds(id) {
  const dir = worldsDir(id);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => {
      const p = path.join(dir, d.name);
      let name = d.name;
      try { name = fs.readFileSync(path.join(p, 'levelname.txt'), 'utf8').trim() || d.name; } catch {}
      let iconUrl = null;
      for (const f of ['world_icon.jpeg', 'world_icon.jpg', 'world_icon.png']) {
        const ip = path.join(p, f);
        try { if (fs.statSync(ip).size < 2 * 1024 * 1024) { iconUrl = `data:image/${f.endsWith('png') ? 'png' : 'jpeg'};base64,` + fs.readFileSync(ip).toString('base64'); break; } } catch {}
      }
      let mtime = 0;
      try { mtime = fs.statSync(path.join(p, 'level.dat')).mtimeMs; } catch { try { mtime = fs.statSync(p).mtimeMs; } catch {} }
      const packs = [...readJSON(path.join(p, 'world_behavior_packs.json'), []), ...readJSON(path.join(p, 'world_resource_packs.json'), [])]
        .map(x => x.pack_id);
      return { folder: d.name, name: cleanText(name), iconUrl, lastPlayed: mtime, size: dirSize(p), packs };
    })
    .sort((a, b) => b.lastPlayed - a.lastPlayed);
}

function setWorldPack(id, folder, uuid, on) {
  const w = worldPath(id, folder);
  if (!fs.existsSync(w)) return;
  const p = on ? findPack(id, uuid) : null;
  if (on && !p) throw new Error('Pack introuvable');
  for (const f of ['world_behavior_packs.json', 'world_resource_packs.json']) {
    const file = path.join(w, f);
    const isTarget = p && ((p.kind === 'behaviors') === (f === 'world_behavior_packs.json'));
    let list = readJSON(file, []);
    if (!Array.isArray(list)) list = [];
    const before = list.length;
    list = list.filter(x => x.pack_id !== uuid);
    if (isTarget) list.unshift({ pack_id: uuid, version: p.version });
    if (list.length !== before || isTarget) writeJSON(file, list);
  }
}

function removeWorld(id, folder) {
  return worldPath(id, folder);
}

function exportWorld(id, folder, dest) {
  const zip = new AdmZip();
  zip.addLocalFolder(worldPath(id, folder));
  zip.writeZip(dest);
}

/* ---------- Import de .mcpack / .mcaddon / .mcworld / .mctemplate ---------- */
const randomFolder = () => crypto.randomBytes(6).toString('base64').replace(/[^a-zA-Z0-9]/g, 'A') + '=';

// Extrait les entrées d'un zip commençant par "prefix" vers "dest", sans jamais sortir de dest
function extractPrefix(zip, prefix, dest) {
  fs.mkdirSync(dest, { recursive: true });
  const base = path.resolve(dest);
  for (const e of zip.getEntries()) {
    const name = e.entryName.replace(/\\/g, '/');
    if (!name.startsWith(prefix) || e.isDirectory) continue;
    const rel = name.slice(prefix.length);
    if (!rel) continue;
    const out = path.resolve(base, rel);
    if (!out.startsWith(base + path.sep)) continue;
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, e.getData());
  }
}

function importZip(id, zip, sourceName, results, depth = 0) {
  if (depth > 3) return;
  const entries = zip.getEntries();
  const names = entries.map(e => e.entryName.replace(/\\/g, '/'));

  // Archives imbriquées (.mcaddon qui contient des .mcpack / .mcworld)
  for (const e of entries) {
    if (e.isDirectory) continue;
    if (/\.(mcpack|mcworld|mctemplate|mcaddon|zip)$/i.test(e.entryName)) {
      try { importZip(id, new AdmZip(e.getData()), path.basename(e.entryName), results, depth + 1); } catch {}
    }
  }

  // Mondes : dossiers contenant level.dat (et pas de manifest de modèle)
  const worldRoots = names.filter(n => /(^|\/)level\.dat$/.test(n)).map(n => n.slice(0, -'level.dat'.length));
  const manifestRoots = names.filter(n => /(^|\/)manifest\.json$/.test(n)).map(n => n.slice(0, -'manifest.json'.length));

  for (const prefix of worldRoots) {
    if (manifestRoots.includes(prefix)) continue; // un .mctemplate (géré plus bas)
    if (worldRoots.some(o => o !== prefix && prefix.startsWith(o))) continue;
    const folder = randomFolder();
    const dest = path.join(worldsDir(id), folder);
    extractPrefix(zip, prefix, dest);
    let name = folder;
    try { name = fs.readFileSync(path.join(dest, 'levelname.txt'), 'utf8').trim() || name; } catch {}
    results.push({ type: 'world', name: cleanText(name) });
  }

  for (const prefix of manifestRoots) {
    if (manifestRoots.some(o => o !== prefix && prefix.startsWith(o) && !worldRoots.includes(o))) continue; // sous-pack d'un pack
    if (worldRoots.some(o => o !== prefix && prefix.startsWith(o))) continue; // pack embarqué dans un monde
    let manifest;
    try { manifest = parseLoose(zip.readAsText(prefix + 'manifest.json')); } catch { continue; }
    if (!manifest.header || !manifest.modules) continue;
    const kind = kindOf(manifest);
    const k = KINDS[kind];
    const uuid = manifest.header.uuid || '';
    const targetDir = path.join(liveDir(id, k.part), k.dir);
    // Même pack déjà présent : on le remplace (mise à jour)
    if (uuid && fs.existsSync(targetDir)) {
      for (const d of fs.readdirSync(targetDir)) {
        const p = readPack(path.join(targetDir, d));
        if (p && p.uuid === uuid) fs.rmSync(path.join(targetDir, d), { recursive: true, force: true });
      }
    }
    const tmpName = slug(cleanText(manifest.header.name && !/^pack\./.test(manifest.header.name) ? manifest.header.name : path.parse(sourceName).name)).slice(0, 40) || 'pack';
    let folder = `${tmpName}_${uuid.slice(0, 8) || randomFolder().slice(0, 8)}`;
    extractPrefix(zip, prefix, path.join(targetDir, folder));
    const p = readPack(path.join(targetDir, folder));
    results.push({ type: kind, name: p ? p.name : tmpName, uuid, experimental: p && p.experimental });
  }
}

function importFiles(id, files) {
  get(id);
  const results = [];
  for (const f of files) {
    if (!/\.(mcpack|mcaddon|mcworld|mctemplate|zip)$/i.test(f)) continue;
    importZip(id, new AdmZip(f), path.basename(f), results);
  }
  if (!results.length) throw new Error('Aucun pack ni monde Bedrock trouvé dans ce fichier');
  return results;
}

module.exports = {
  EDITIONS, PROCESS_NAME, supported, status, list, get, create, update, duplicate, remove, isActive,
  activate, restore, isGameRunning, launchUris, waitFor, liveDir, root,
  listPacks, removePack, setGlobal, listWorlds, setWorldPack, removeWorld, exportWorld, importFiles, parseLoose,
};
