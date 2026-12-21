// Modrinth : recherche et installation de mods, packs de ressources, shaders et modpacks.
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const paths = require('./paths');
const { getJSON, postJSON, download, downloadAll, hashFile } = require('./http');
const instances = require('./instances');

const API = 'https://api.modrinth.com/v2';
const TYPE_DIR = { mod: 'mods', resourcepack: 'resourcepacks', shader: 'shaderpacks', datapack: 'datapacks' };

async function search({ query = '', type = 'mod', mcVersion, loader, sort = 'relevance', offset = 0, limit = 24, category, serverSide = false }) {
  const facets = [[`project_type:${type}`]];
  if (serverSide) facets.push(['server_side:required', 'server_side:optional']);
  if (type === 'plugin' && loader) facets.push([`categories:${loader}`]);
  if (mcVersion) facets.push([`versions:${mcVersion}`]);
  if (type === 'mod' && loader && loader !== 'vanilla') facets.push([`categories:${loader}`]);
  if (type === 'modpack' && loader) facets.push([`categories:${loader}`]);
  if (category) facets.push([`categories:${category}`]);
  const qs = new URLSearchParams({ query, facets: JSON.stringify(facets), index: sort, offset: String(offset), limit: String(limit) });
  return getJSON(`${API}/search?${qs}`);
}

async function getProject(id) {
  return getJSON(`${API}/project/${encodeURIComponent(id)}`);
}

async function getVersions(projectId, { mcVersion, loader, type } = {}) {
  const qs = new URLSearchParams();
  if (mcVersion) qs.set('game_versions', JSON.stringify([mcVersion]));
  if (loader && loader !== 'vanilla' && type === 'mod') qs.set('loaders', JSON.stringify(loader === 'quilt' ? ['quilt', 'fabric'] : [loader]));
  return getJSON(`${API}/project/${encodeURIComponent(projectId)}/version?${qs}`);
}

// Installe un projet (et ses dépendances obligatoires) dans une instance.
async function installToInstance(instanceId, projectId, { versionId, type = 'mod', onStatus, _seen = new Set() } = {}) {
  if (_seen.has(projectId)) return [];
  _seen.add(projectId);
  const inst = instances.get(instanceId);
  let version;
  if (versionId) version = await getJSON(`${API}/version/${versionId}`);
  else {
    const list = await getVersions(projectId, { mcVersion: inst.mcVersion, loader: inst.loader, type });
    version = list.find(v => v.version_type === 'release') || list[0];
  }
  if (!version) throw new Error(`Aucune version compatible avec ${inst.mcVersion}${inst.loader !== 'vanilla' ? ' / ' + inst.loader : ''}`);
  const project = await getProject(projectId);
  const projectType = project.project_type === 'mod' ? (type || 'mod') : project.project_type;
  const file = version.files.find(f => f.primary) || version.files[0];
  const dir = path.join(instances.gameDir(instanceId), TYPE_DIR[projectType] || 'mods');

  // Supprime une ancienne version du même projet
  const idx = instances.loadIndex(instanceId);
  for (const [fname, info] of Object.entries(idx)) {
    if (info.projectId === projectId && fname !== file.filename) {
      for (const f of [fname, fname + '.disabled']) fs.rmSync(path.join(dir, f), { force: true });
    }
  }

  onStatus && onStatus(`Téléchargement de ${project.title}…`);
  await download(file.url, path.join(dir, file.filename), { sha1: file.hashes.sha1 });
  instances.recordContent(instanceId, file.filename, {
    projectId, versionId: version.id, versionNumber: version.version_number,
    title: project.title, description: project.description, icon: project.icon_url, type: projectType,
  });
  const installed = [project.title];

  for (const dep of version.dependencies || []) {
    if (dep.dependency_type !== 'required') continue;
    const depProject = dep.project_id || (dep.version_id && (await getJSON(`${API}/version/${dep.version_id}`)).project_id);
    if (!depProject) continue;
    const already = Object.values(instances.loadIndex(instanceId)).some(i => i.projectId === depProject);
    if (already) continue;
    try {
      installed.push(...await installToInstance(instanceId, depProject, { type, onStatus, _seen }));
    } catch { /* dépendance optionnelle introuvable : on continue */ }
  }
  return installed;
}

// Cherche des mises à jour pour le contenu installé depuis Modrinth.
async function checkUpdates(instanceId, type = 'mods') {
  const inst = instances.get(instanceId);
  const dir = path.join(instances.gameDir(instanceId), type);
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter(f => /\.(jar|zip)$/i.test(f));
  const hashes = {};
  for (const f of files) hashes[await hashFile(path.join(dir, f))] = f;
  if (!Object.keys(hashes).length) return [];
  const body = { hashes: Object.keys(hashes), algorithm: 'sha1', game_versions: [inst.mcVersion] };
  if (type === 'mods' && inst.loader !== 'vanilla') body.loaders = inst.loader === 'quilt' ? ['quilt', 'fabric'] : [inst.loader];
  const res = await postJSON(`${API}/version_files/update`, body);
  const updates = [];
  for (const [hash, v] of Object.entries(res)) {
    const current = hashes[hash];
    const nf = v.files.find(f => f.primary) || v.files[0];
    if (nf && nf.hashes.sha1 !== hash) updates.push({ file: current, projectId: v.project_id, versionId: v.id, versionNumber: v.version_number });
  }
  return updates;
}

async function applyUpdate(instanceId, upd, type = 'mods') {
  const dir = path.join(instances.gameDir(instanceId), type);
  const v = await getJSON(`${API}/version/${upd.versionId}`);
  const nf = v.files.find(f => f.primary) || v.files[0];
  await download(nf.url, path.join(dir, nf.filename), { sha1: nf.hashes.sha1 });
  if (nf.filename !== upd.file) fs.rmSync(path.join(dir, upd.file), { force: true });
  const idx = instances.loadIndex(instanceId);
  const old = idx[upd.file] || {};
  delete idx[upd.file];
  let project = null;
  if (!old.title) { try { project = await getProject(upd.projectId); } catch {} }
  idx[nf.filename] = {
    ...old, projectId: upd.projectId, versionId: v.id, versionNumber: v.version_number,
    title: old.title || (project && project.title), icon: old.icon || (project && project.icon_url),
  };
  require('./store').writeJSON(paths.instances(instanceId, 'content.json'), idx);
}

// Installe un modpack (.mrpack) depuis Modrinth ou depuis un fichier local.
async function installModpack({ projectId, versionId, file, onStatus }) {
  let mrpack = file;
  let project = null;
  let version = null;
  if (!mrpack) {
    project = await getProject(projectId);
    version = versionId ? await getJSON(`${API}/version/${versionId}`) : (await getVersions(projectId))[0];
    if (!version) throw new Error('Aucune version disponible pour ce modpack');
    const f = version.files.find(x => x.primary) || version.files[0];
    mrpack = paths.cache('modpacks', f.filename);
    onStatus && onStatus(`Téléchargement de ${project.title}…`);
    await download(f.url, mrpack, { sha1: f.hashes.sha1 });
  }
  const zip = new AdmZip(mrpack);
  const indexEntry = zip.getEntry('modrinth.index.json');
  if (!indexEntry) throw new Error("Ce fichier n'est pas un modpack Modrinth (.mrpack)");
  const index = JSON.parse(indexEntry.getData().toString('utf8'));
  const deps = index.dependencies || {};
  const loader = deps['fabric-loader'] ? 'fabric' : deps['quilt-loader'] ? 'quilt' : deps.neoforge ? 'neoforge' : deps.forge ? 'forge' : 'vanilla';
  let loaderVersion = deps['fabric-loader'] || deps['quilt-loader'] || deps.neoforge || deps.forge || null;
  if (loader === 'forge' && loaderVersion && !loaderVersion.startsWith(deps.minecraft + '-')) loaderVersion = `${deps.minecraft}-${loaderVersion}`;

  const inst = instances.create({
    name: (project && project.title) || index.name || 'Modpack',
    mcVersion: deps.minecraft,
    loader,
    loaderVersion,
    icon: { emoji: '📦', colors: ['#ff9f0a', '#ff375f'] },
  });
  const extra = { modpack: { projectId: projectId || null, versionId: (version && version.id) || null, name: index.name, version: index.versionId } };
  if (project && project.icon_url) {
    try {
      const iconPath = paths.instances(inst.id, 'icon.png');
      await download(project.icon_url, iconPath);
      extra.iconFile = 'icon.png';
    } catch {}
  }
  instances.update(inst.id, extra);

  const gameDir = instances.gameDir(inst.id);
  const tasks = (index.files || [])
    .filter(f => !f.env || f.env.client !== 'unsupported')
    .map(f => {
      const dest = path.resolve(gameDir, f.path);
      if (!dest.startsWith(path.resolve(gameDir))) throw new Error('Chemin invalide dans le modpack');
      return { url: f.downloads[0], dest, sha1: f.hashes.sha1, size: f.fileSize };
    });
  await downloadAll(tasks, { concurrency: 12, onProgress: (d, t) => onStatus && onStatus(`Téléchargement des mods (${d}/${t})`, d / t) });

  onStatus && onStatus('Copie des fichiers du modpack…');
  for (const e of zip.getEntries()) {
    for (const prefix of ['overrides/', 'client-overrides/']) {
      if (!e.entryName.startsWith(prefix) || e.isDirectory) continue;
      const dest = path.resolve(gameDir, e.entryName.slice(prefix.length));
      if (!dest.startsWith(path.resolve(gameDir))) continue;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, e.getData());
    }
  }
  return instances.get(inst.id);
}

module.exports = { search, getProject, getVersions, installToInstance, checkUpdates, applyUpdate, installModpack };
