// Mod loaders : Fabric, Quilt, Forge, NeoForge.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const AdmZip = require('adm-zip');
const paths = require('./paths');
const { getJSON, download } = require('./http');
const { readJSON, writeJSON } = require('./store');
const { mavenPath } = require('./util');

const FABRIC = 'https://meta.fabricmc.net/v2';
const QUILT = 'https://meta.quiltmc.org/v3';
const FORGE_META = 'https://files.minecraftforge.net/net/minecraftforge/forge/maven-metadata.json';
const FORGE_PROMOS = 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json';
const FORGE_MAVEN = 'https://maven.minecraftforge.net/net/minecraftforge/forge';
const NEO_API = 'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge';
const NEO_MAVEN = 'https://maven.neoforged.net/releases/net/neoforged/neoforge';

const cache = new Map();
async function cached(key, fn, ttl = 15 * 60 * 1000) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < ttl) return hit.v;
  const v = await fn();
  cache.set(key, { v, t: Date.now() });
  return v;
}

// "21.1.77" -> "1.21.1", "20.4.3-beta" -> "1.20.4", "26.1.0.3" -> "26.1"
function neoToMc(v) {
  const parts = v.split('-')[0].split('.').map(Number);
  const [maj, min, patch] = parts;
  if (maj >= 26) return patch ? `${maj}.${min}.${patch}` : `${maj}.${min}`;
  return min ? `1.${maj}.${min}` : `1.${maj}`;
}

async function neoVersions() {
  return cached('neo', async () => {
    const data = await getJSON(NEO_API);
    return (data.versions || []).filter(v => !v.startsWith('0.'));
  });
}

async function forgeMeta() {
  return cached('forge', () => getJSON(FORGE_META));
}

// Versions de Minecraft compatibles avec un loader.
async function supportedGameVersions(loader) {
  switch (loader) {
    case 'fabric': return cached('fabric-game', async () => (await getJSON(`${FABRIC}/versions/game`)).map(v => v.version));
    case 'quilt': return cached('quilt-game', async () => (await getJSON(`${QUILT}/versions/game`)).map(v => v.version));
    case 'forge': return Object.keys(await forgeMeta());
    case 'neoforge': return [...new Set((await neoVersions()).map(neoToMc))];
    default: return null;
  }
}

// Versions d'un loader pour une version de Minecraft, la plus récente en premier.
async function listLoaderVersions(loader, mc) {
  switch (loader) {
    case 'fabric': {
      const list = await getJSON(`${FABRIC}/versions/loader/${encodeURIComponent(mc)}`);
      return list.map(x => ({ id: x.loader.version, stable: x.loader.stable !== false }));
    }
    case 'quilt': {
      const list = await getJSON(`${QUILT}/versions/loader/${encodeURIComponent(mc)}`);
      return list.map(x => ({ id: x.loader.version, stable: !/beta|pre|rc/i.test(x.loader.version) }));
    }
    case 'forge': {
      const meta = await forgeMeta();
      const list = (meta[mc] || []).slice().reverse();
      let promos = {};
      try { promos = (await cached('forge-promos', () => getJSON(FORGE_PROMOS))).promos || {}; } catch {}
      const rec = promos[`${mc}-recommended`];
      const latest = promos[`${mc}-latest`];
      return list.map(full => {
        const short = full.slice(mc.length + 1);
        return { id: full, label: short, stable: true, recommended: !!rec && short === rec, latest: short === latest };
      });
    }
    case 'neoforge': {
      const list = (await neoVersions()).filter(v => neoToMc(v) === mc).reverse();
      return list.map(v => ({ id: v, stable: !/beta|alpha/i.test(v) }));
    }
    default: return [];
  }
}

function ensureLauncherProfiles() {
  const f = paths.file('launcher_profiles.json');
  if (!fs.existsSync(f)) writeJSON(f, { profiles: {}, selectedProfile: null });
}

function runInstaller(javaPath, installer, args, log) {
  return new Promise((resolve, reject) => {
    const proc = spawn(javaPath, ['-jar', installer, ...args], { cwd: paths.base, windowsHide: true });
    proc.stdout.on('data', d => log && log(d.toString()));
    proc.stderr.on('data', d => log && log(d.toString()));
    proc.on('error', reject);
    proc.on('close', code => (code === 0 ? resolve() : reject(new Error(`L'installateur s'est arrêté (code ${code})`))));
  });
}

// Forge < 1.13 : l'installateur contient directement le JSON de version + le jar universel.
function installLegacyForge(zip, profile) {
  const info = profile.versionInfo;
  const install = profile.install;
  const id = info.id;
  const jarEntry = zip.getEntry(install.filePath);
  if (jarEntry) {
    const dest = paths.libraries(mavenPath(install.path));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, jarEntry.getData());
  }
  info.libraries = (info.libraries || [])
    .filter(l => l.clientreq !== false || l.name === install.path)
    .map(l => {
      if (l.name === install.path) return { name: l.name, _local: true };
      if (l.url) l.url = l.url.replace('http://files.minecraftforge.net/maven/', 'https://maven.minecraftforge.net/');
      return l;
    });
  writeJSON(paths.versions(id, `${id}.json`), info);
  return id;
}

// Installe le loader et renvoie l'identifiant de version à lancer.
async function installLoader({ loader, mc, loaderVersion, javaPath, log }) {
  if (loader === 'vanilla' || !loader) return mc;

  if (loader === 'fabric' || loader === 'quilt') {
    const base = loader === 'fabric' ? FABRIC : QUILT;
    const profile = await getJSON(`${base}/versions/loader/${encodeURIComponent(mc)}/${encodeURIComponent(loaderVersion)}/profile/json`);
    writeJSON(paths.versions(profile.id, `${profile.id}.json`), profile);
    return profile.id;
  }

  if (loader === 'forge' || loader === 'neoforge') {
    const url = loader === 'forge'
      ? `${FORGE_MAVEN}/${loaderVersion}/forge-${loaderVersion}-installer.jar`
      : `${NEO_MAVEN}/${loaderVersion}/neoforge-${loaderVersion}-installer.jar`;
    const installer = paths.cache('installers', path.basename(url));
    await download(url, installer);
    const zip = new AdmZip(installer);
    const profileEntry = zip.getEntry('install_profile.json');
    const profile = profileEntry ? JSON.parse(profileEntry.getData().toString('utf8')) : null;

    if (profile && profile.versionInfo) return installLegacyForge(zip, profile);

    const versionEntry = zip.getEntry('version.json');
    if (!versionEntry) throw new Error('Installateur non reconnu');
    const id = JSON.parse(versionEntry.getData().toString('utf8')).id;
    const target = paths.versions(id, `${id}.json`);
    const marker = paths.versions(id, '.lumen-installed');
    if (fs.existsSync(target) && fs.existsSync(marker)) return id;

    ensureLauncherProfiles();
    const flags = loader === 'neoforge' ? ['--install-client', '--installClient'] : ['--installClient', '--install-client'];
    let lastErr;
    for (const flag of flags) {
      try {
        await runInstaller(javaPath, installer, [flag, paths.base], log);
        lastErr = null;
        break;
      } catch (e) { lastErr = e; }
    }
    if (lastErr) throw lastErr;
    if (!fs.existsSync(target)) throw new Error("L'installateur n'a pas créé la version attendue");
    fs.writeFileSync(marker, new Date().toISOString());
    return id;
  }

  throw new Error(`Loader inconnu : ${loader}`);
}

module.exports = { supportedGameVersions, listLoaderVersions, installLoader, neoToMc };
