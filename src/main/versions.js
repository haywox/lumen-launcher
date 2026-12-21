// Versions officielles de Minecraft (manifeste Mojang).
const fs = require('fs');
const paths = require('./paths');
const { getJSON, download } = require('./http');
const { readJSON, writeJSON } = require('./store');

const MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
let manifestCache = null;
let manifestTime = 0;

async function getManifest(force = false) {
  if (!force && manifestCache && Date.now() - manifestTime < 10 * 60 * 1000) return manifestCache;
  const cacheFile = paths.cache('version_manifest_v2.json');
  try {
    manifestCache = await getJSON(MANIFEST_URL);
    manifestTime = Date.now();
    writeJSON(cacheFile, manifestCache);
  } catch (e) {
    const cached = readJSON(cacheFile);
    if (!cached) throw e;
    manifestCache = cached; // hors ligne : on utilise la copie locale
  }
  return manifestCache;
}

// Liste simplifiée pour l'interface.
async function listVersions() {
  const m = await getManifest();
  return {
    latest: m.latest,
    versions: m.versions.map(v => ({ id: v.id, type: v.type, releaseTime: v.releaseTime })),
  };
}

function versionJsonPath(id) {
  return paths.versions(id, `${id}.json`);
}

// Récupère (et met en cache) le JSON d'une version vanilla.
async function ensureVanillaJson(id) {
  const file = versionJsonPath(id);
  let entry = null;
  try {
    const m = await getManifest();
    entry = m.versions.find(v => v.id === id);
  } catch { /* hors ligne */ }
  if (entry) {
    await download(entry.url, file, { sha1: entry.sha1 });
  } else if (!fs.existsSync(file)) {
    throw new Error(`Version Minecraft inconnue : ${id}`);
  }
  return readJSON(file);
}

function readLocalVersion(id) {
  return readJSON(versionJsonPath(id));
}

module.exports = { getManifest, listVersions, ensureVanillaJson, readLocalVersion, versionJsonPath };
