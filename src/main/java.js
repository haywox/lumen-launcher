// Gestion automatique de Java : télécharge le bon JRE (Eclipse Temurin) pour chaque version.
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const AdmZip = require('adm-zip');
const paths = require('./paths');
const { getJSON, download, hashFile } = require('./http');

const exeName = process.platform === 'win32' ? 'java.exe' : 'java';

function findJavaIn(dir, depth = 0) {
  if (!fs.existsSync(dir) || depth > 5) return null;
  const direct = path.join(dir, 'bin', exeName);
  if (fs.existsSync(direct)) return direct;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      const found = findJavaIn(path.join(dir, e.name), depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function normalizeMajor(major) {
  const m = Number(major) || 8;
  if (m <= 8) return 8;
  if (m === 16) return 17;
  return m;
}

function adoptiumTarget(forceX64 = false) {
  const os = { win32: 'windows', darwin: 'mac', linux: 'linux' }[process.platform] || 'linux';
  const arch = forceX64 ? 'x64' : ({ x64: 'x64', arm64: 'aarch64', ia32: 'x32' }[process.arch] || 'x64');
  return { os, arch };
}

async function installJava(major, onStatus, forceX64 = false) {
  const { os, arch } = adoptiumTarget(forceX64);
  const query = a => `https://api.adoptium.net/v3/assets/latest/${major}/hotspot?architecture=${a}&image_type=jre&os=${os}&vendor=eclipse`;
  let assets = await getJSON(query(arch));
  if (!assets.length && arch === 'aarch64') assets = await getJSON(query('x64')); // ex. Java 8 sur Mac Apple Silicon
  if (!assets.length) assets = await getJSON(query(arch).replace('image_type=jre', 'image_type=jdk'));
  if (!assets.length) throw new Error(`Aucun Java ${major} disponible pour ce système`);
  const pkg = assets[0].binary.package;
  const archive = paths.cache('java', pkg.name);
  onStatus && onStatus(`Téléchargement de Java ${major}…`);
  let received = 0;
  await download(pkg.link, archive, {
    size: pkg.size,
    onBytes: n => { received += n; onStatus && onStatus(`Téléchargement de Java ${major}…`, received / pkg.size); },
  });
  if (pkg.checksum && (await hashFile(archive, 'sha256')) !== pkg.checksum) {
    fs.unlinkSync(archive);
    throw new Error('Archive Java corrompue, réessaie');
  }
  onStatus && onStatus(`Installation de Java ${major}…`);
  const dest = paths.runtime(forceX64 ? `java-${major}-x64` : `java-${major}`);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  if (pkg.name.endsWith('.zip')) {
    new AdmZip(archive).extractAllTo(dest, true);
  } else {
    await new Promise((resolve, reject) => {
      const p = spawn('tar', ['-xzf', archive, '-C', dest]);
      p.on('error', reject);
      p.on('close', c => (c === 0 ? resolve() : reject(new Error('Extraction de Java impossible'))));
    });
  }
  fs.rmSync(archive, { force: true });
  const exe = findJavaIn(dest);
  if (!exe) throw new Error('Java installé mais introuvable');
  if (process.platform !== 'win32') fs.chmodSync(exe, 0o755);
  return exe;
}

// Renvoie le chemin de Java pour la version majeure demandée (le télécharge si besoin).
// forceX64 : sur Mac Apple Silicon, les vieilles versions (sans natives arm64) tournent via Rosetta avec un Java Intel.
async function ensureJava(major, onStatus, { forceX64 = false } = {}) {
  const m = normalizeMajor(major);
  const x64 = forceX64 && process.platform === 'darwin' && process.arch === 'arm64';
  const existing = findJavaIn(paths.runtime(x64 ? `java-${m}-x64` : `java-${m}`));
  if (existing) return existing;
  return installJava(m, onStatus, x64);
}

// Vrai si la version de Minecraft fournit des bibliothèques natives pour Mac Apple Silicon.
function hasMacArm64Natives(versionJson) {
  return (versionJson.libraries || []).some(l => /natives-macos-arm64/.test(l.name) || (l.downloads && l.downloads.classifiers && l.downloads.classifiers['natives-macos-arm64']));
}

// Liste les Java gérés par le launcher.
function listManaged() {
  const dir = paths.runtime();
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter(d => d.startsWith('java-'))
    .map(d => ({ major: Number(d.slice(5).replace('-x64', '')), path: findJavaIn(path.join(dir, d)) }))
    .filter(j => j.path)
    .sort((a, b) => b.major - a.major);
}

// Vérifie un exécutable Java personnalisé et renvoie sa version.
function testJava(javaPath) {
  return new Promise(resolve => {
    execFile(javaPath, ['-version'], { windowsHide: true, timeout: 10000 }, (err, stdout, stderr) => {
      if (err) return resolve({ ok: false, error: err.message });
      const m = /version "([^"]+)"/.exec(stderr || stdout);
      resolve({ ok: true, version: m ? m[1] : 'inconnue' });
    });
  });
}

module.exports = { ensureJava, listManaged, testJava, normalizeMajor, hasMacArm64Natives };
