// Instances : chaque instance a son propre dossier de jeu (mods, mondes, options…).
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const paths = require('./paths');
const { readJSON, writeJSON } = require('./store');
const { slug } = require('./util');

const CONTENT_DIRS = { mods: 'mods', resourcepacks: 'resourcepacks', shaderpacks: 'shaderpacks', datapacks: 'datapacks' };

const metaFile = id => paths.instances(id, 'instance.json');
const gameDir = id => paths.instances(id, 'minecraft');

function list() {
  const dir = paths.instances();
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => readJSON(metaFile(d.name)))
    .filter(Boolean)
    .map(withIcon)
    .sort((a, b) => (b.lastPlayed || b.createdAt || 0) - (a.lastPlayed || a.createdAt || 0));
}

function withIcon(inst) {
  if (inst.iconFile) {
    const f = paths.instances(inst.id, inst.iconFile);
    if (fs.existsSync(f)) inst.iconUrl = 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
  }
  return inst;
}

function get(id) {
  const inst = readJSON(metaFile(id));
  if (!inst) throw new Error('Instance introuvable');
  return withIcon(inst);
}

function uniqueId(name) {
  const base = slug(name);
  let id = base;
  let n = 2;
  while (fs.existsSync(paths.instances(id))) id = `${base}-${n++}`;
  return id;
}

function create(data) {
  const id = uniqueId(data.name);
  const inst = {
    id,
    name: data.name || 'Nouvelle instance',
    icon: data.icon || { emoji: '🌲', colors: ['#34c759', '#0a84ff'] },
    mcVersion: data.mcVersion,
    loader: data.loader || 'vanilla',
    loaderVersion: data.loaderVersion || null,
    group: data.group || '',
    favorite: false,
    createdAt: Date.now(),
    lastPlayed: 0,
    playTime: 0,
  };
  fs.mkdirSync(gameDir(id), { recursive: true });
  writeJSON(metaFile(id), inst);
  return inst;
}

function update(id, patch) {
  const inst = readJSON(metaFile(id));
  if (!inst) throw new Error('Instance introuvable');
  const loaderChanged = ['mcVersion', 'loader', 'loaderVersion'].some(k => k in patch && patch[k] !== inst[k]);
  const next = { ...inst, ...patch, id };
  delete next.iconUrl;
  if (loaderChanged) { delete next._versionId; delete next._resolvedFor; }
  writeJSON(metaFile(id), next);
  return withIcon(next);
}

function setIconFile(id, srcFile) {
  const ext = path.extname(srcFile).toLowerCase() || '.png';
  const name = 'icon' + ext;
  fs.copyFileSync(srcFile, paths.instances(id, name));
  return update(id, { iconFile: name });
}

function duplicate(id) {
  const inst = get(id);
  const newId = uniqueId(inst.name + ' copie');
  fs.cpSync(paths.instances(id), paths.instances(newId), { recursive: true });
  const copy = { ...inst, id: newId, name: inst.name + ' (copie)', createdAt: Date.now(), lastPlayed: 0, playTime: 0 };
  delete copy.iconUrl;
  writeJSON(metaFile(newId), copy);
  return copy;
}

// --- Contenu (mods, packs de ressources, shaders) ---
const contentIndexFile = id => paths.instances(id, 'content.json');
const loadIndex = id => readJSON(contentIndexFile(id), {});
const saveIndex = (id, idx) => writeJSON(contentIndexFile(id), idx);

function recordContent(id, filename, info) {
  const idx = loadIndex(id);
  idx[filename] = info;
  saveIndex(id, idx);
}

// Lit le nom / la version / l'icône d'un mod directement dans son jar.
const jarCache = new Map();
function readJarMeta(file) {
  const st = fs.statSync(file);
  const key = file + st.mtimeMs;
  if (jarCache.has(key)) return jarCache.get(key);
  let meta = {};
  try {
    const zip = new AdmZip(file);
    const read = n => { const e = zip.getEntry(n); return e ? e.getData().toString('utf8') : null; };
    const icon = n => {
      const e = n && zip.getEntry(n.replace(/^\//, ''));
      return e ? 'data:image/png;base64,' + e.getData().toString('base64') : null;
    };
    const fabric = read('fabric.mod.json');
    const quilt = read('quilt.mod.json');
    const toml = read('META-INF/neoforge.mods.toml') || read('META-INF/mods.toml');
    const mcmod = read('mcmod.info');
    if (fabric) {
      const j = JSON.parse(fabric.replace(/[\u0000-\u001f]+/g, ' '));
      const ic = typeof j.icon === 'string' ? j.icon : j.icon && Object.values(j.icon).pop();
      meta = { title: j.name || j.id, version: j.version, description: j.description, icon: icon(ic) };
    } else if (quilt) {
      const j = JSON.parse(quilt).quilt_loader || {};
      const m = j.metadata || {};
      meta = { title: m.name || j.id, version: j.version, description: m.description, icon: icon(typeof m.icon === 'string' ? m.icon : null) };
    } else if (toml) {
      const g = k => (new RegExp(`^\\s*${k}\\s*=\\s*["']([^"']*)["']`, 'm').exec(toml) || [])[1];
      const desc = (/description\s*=\s*'''([\s\S]*?)'''/.exec(toml) || /description\s*=\s*"([^"]*)"/.exec(toml) || [])[1];
      meta = { title: g('displayName'), version: g('version'), description: desc && desc.trim(), icon: icon(g('logoFile')) };
      if (meta.version && meta.version.includes('${')) meta.version = null;
    } else if (mcmod) {
      const j = JSON.parse(mcmod);
      const m = Array.isArray(j) ? j[0] : (j.modList || [])[0];
      if (m) meta = { title: m.name, version: m.version, description: m.description, icon: icon(m.logoFile) };
    }
  } catch { /* fichier non lisible */ }
  jarCache.set(key, meta);
  return meta;
}

function listContent(id, type) {
  const dir = path.join(gameDir(id), CONTENT_DIRS[type]);
  if (!fs.existsSync(dir)) return [];
  const idx = loadIndex(id);
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(e => !e.name.startsWith('.') && (e.isDirectory() || /\.(jar|zip|disabled)$/i.test(e.name)))
    .map(e => {
      const full = path.join(dir, e.name);
      const enabled = !e.name.endsWith('.disabled');
      const baseName = e.name.replace(/\.disabled$/, '');
      const known = idx[baseName] || {};
      const jar = type === 'mods' && e.isFile() && /\.jar(\.disabled)?$/i.test(e.name) ? readJarMeta(full) : {};
      return {
        file: e.name,
        enabled,
        title: known.title || jar.title || baseName.replace(/\.(jar|zip)$/i, ''),
        version: known.versionNumber || jar.version || '',
        description: known.description || jar.description || '',
        icon: known.icon || jar.icon || null,
        projectId: known.projectId || null,
        size: e.isFile() ? fs.statSync(full).size : 0,
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}

function toggleContent(id, type, file) {
  const dir = path.join(gameDir(id), CONTENT_DIRS[type]);
  const from = path.join(dir, file);
  const to = file.endsWith('.disabled') ? path.join(dir, file.replace(/\.disabled$/, '')) : from + '.disabled';
  fs.renameSync(from, to);
}

function removeContent(id, type, file) {
  const full = path.join(gameDir(id), CONTENT_DIRS[type], file);
  fs.rmSync(full, { recursive: true, force: true });
  const idx = loadIndex(id);
  delete idx[file.replace(/\.disabled$/, '')];
  saveIndex(id, idx);
}

function addContentFiles(id, type, files) {
  const dir = path.join(gameDir(id), CONTENT_DIRS[type]);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of files) fs.copyFileSync(f, path.join(dir, path.basename(f)));
}

function listWorlds(id) {
  const dir = path.join(gameDir(id), 'saves');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(e => e.isDirectory())
    .map(e => {
      const p = path.join(dir, e.name);
      const icon = path.join(p, 'icon.png');
      const lvl = path.join(p, 'level.dat');
      return {
        name: e.name,
        lastPlayed: fs.existsSync(lvl) ? fs.statSync(lvl).mtimeMs : fs.statSync(p).mtimeMs,
        icon: fs.existsSync(icon) ? 'data:image/png;base64,' + fs.readFileSync(icon).toString('base64') : null,
      };
    })
    .sort((a, b) => b.lastPlayed - a.lastPlayed);
}

function listScreenshots(id) {
  const dir = path.join(gameDir(id), 'screenshots');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter(f => /\.png$/i.test(f))
    .map(f => ({ name: f, path: path.join(dir, f), time: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.time - a.time)
    .slice(0, 200);
}

function readScreenshot(id, name) {
  const f = path.join(gameDir(id), 'screenshots', path.basename(name));
  return 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
}

function exportZip(id, dest) {
  const zip = new AdmZip();
  zip.addLocalFolder(paths.instances(id), '', p => !p.startsWith('natives') && !p.includes('.lumen-args'));
  zip.writeZip(dest);
}

function importZip(src) {
  const zip = new AdmZip(src);
  const metaEntry = zip.getEntry('instance.json');
  if (!metaEntry) throw new Error("Ce fichier n'est pas une instance Lumen");
  const meta = JSON.parse(metaEntry.getData().toString('utf8'));
  const id = uniqueId(meta.name);
  zip.extractAllTo(paths.instances(id), true);
  meta.id = id;
  writeJSON(metaFile(id), meta);
  return meta;
}

module.exports = {
  list, get, create, update, duplicate, setIconFile, gameDir,
  listContent, toggleContent, removeContent, addContentFiles, recordContent, loadIndex,
  listWorlds, listScreenshots, readScreenshot, exportZip, importZip, CONTENT_DIRS,
};
