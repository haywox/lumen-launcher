// Cœur du lancement : résout la version, télécharge tout ce qu'il faut, puis démarre Minecraft.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const AdmZip = require('adm-zip');
const paths = require('./paths');
const { download, downloadAll } = require('./http');
const { readJSON } = require('./store');
const versions = require('./versions');
const loaders = require('./loaders');
const java = require('./java');
const { mavenPath, osName, archBits, rulesAllow } = require('./util');

const LAUNCHER_NAME = 'LumenLauncher';
const LAUNCHER_VERSION = '1.0.0';

function libKey(name) {
  const [g, a, , c] = name.split('@')[0].split(':');
  return `${g}:${a}${c ? ':' + c : ''}`;
}

function merge(parent, child) {
  const out = { ...parent, ...child };
  const seen = new Set();
  out.libraries = [];
  for (const lib of [...(child.libraries || []), ...(parent.libraries || [])]) {
    const k = libKey(lib.name);
    if (seen.has(k)) continue;
    seen.add(k);
    out.libraries.push(lib);
  }
  if (parent.arguments || child.arguments) {
    out.arguments = {
      game: [...((parent.arguments || {}).game || []), ...((child.arguments || {}).game || [])],
      jvm: [...((parent.arguments || {}).jvm || []), ...((child.arguments || {}).jvm || [])],
    };
  }
  out.minecraftArguments = child.minecraftArguments || parent.minecraftArguments;
  for (const k of ['assetIndex', 'assets', 'downloads', 'javaVersion', 'logging']) out[k] = child[k] || parent[k];
  out._jarFrom = parent._jarFrom || parent.id;
  out._vanilla = parent._vanilla || parent.id;
  out.id = child.id;
  delete out.inheritsFrom;
  return out;
}

async function resolveVersion(id, vanillaId) {
  let json = id === vanillaId ? await versions.ensureVanillaJson(id) : versions.readLocalVersion(id);
  if (!json) json = await versions.ensureVanillaJson(id);
  if (!json) throw new Error(`Version introuvable : ${id}`);
  if (json.inheritsFrom) {
    const parent = await resolveVersion(json.inheritsFrom, vanillaId);
    return merge(parent, json);
  }
  return { ...json, _jarFrom: json.id, _vanilla: json.id };
}

// Calcule les fichiers de bibliothèques à télécharger, le classpath et les natives.
function collectLibraries(resolved) {
  const tasks = [];
  const classpath = [];
  const natives = [];
  const os = osName();
  for (const lib of resolved.libraries || []) {
    if (!rulesAllow(lib.rules)) continue;
    const classifier = lib.name.split('@')[0].split(':')[3];
    const isNativeArtifact = classifier && classifier.startsWith('natives-');

    if (lib.downloads) {
      const a = lib.downloads.artifact;
      if (a) {
        const dest = paths.libraries(a.path || mavenPath(lib.name));
        if (a.url) tasks.push({ url: a.url, dest, sha1: a.sha1, size: a.size });
        classpath.push(dest);
        if (isNativeArtifact) natives.push({ path: dest, exclude: (lib.extract || {}).exclude });
      }
      if (lib.natives && lib.natives[os]) {
        const cls = lib.natives[os].replace('${arch}', archBits());
        const n = lib.downloads.classifiers && lib.downloads.classifiers[cls];
        if (n) {
          const dest = paths.libraries(n.path);
          tasks.push({ url: n.url, dest, sha1: n.sha1, size: n.size });
          natives.push({ path: dest, exclude: (lib.extract || {}).exclude });
        }
      }
      continue;
    }

    // Style Maven (Fabric, Quilt, ancien Forge)
    let name = lib.name;
    if (lib.natives && lib.natives[os]) name = `${lib.name}:${lib.natives[os].replace('${arch}', archBits())}`;
    const rel = mavenPath(name);
    const dest = paths.libraries(rel);
    if (!lib._local) {
      let base = lib.url || 'https://libraries.minecraft.net/';
      if (!base.endsWith('/')) base += '/';
      tasks.push({ url: base + rel, dest, sha1: lib.sha1, size: lib.size });
    }
    if (lib.natives) natives.push({ path: dest, exclude: (lib.extract || {}).exclude });
    else classpath.push(dest);
  }
  return { tasks, classpath: [...new Set(classpath)], natives };
}

async function prepareAssets(resolved, gameDir, tasks) {
  const ai = resolved.assetIndex;
  if (!ai) return { root: paths.assets(), index: 'legacy', post: () => {} };
  const idxFile = paths.assets('indexes', `${ai.id}.json`);
  await download(ai.url, idxFile, { sha1: ai.sha1 });
  const index = readJSON(idxFile, { objects: {} });
  for (const { hash, size } of Object.values(index.objects)) {
    tasks.push({
      url: `https://resources.download.minecraft.net/${hash.slice(0, 2)}/${hash}`,
      dest: paths.assets('objects', hash.slice(0, 2), hash),
      sha1: hash,
      size,
    });
  }
  let gameAssets = paths.assets();
  let copyTarget = null;
  if (index.virtual) copyTarget = gameAssets = paths.assets('virtual', ai.id);
  else if (index.map_to_resources) copyTarget = gameAssets = path.join(gameDir, 'resources');
  const post = () => {
    if (!copyTarget) return;
    for (const [name, { hash }] of Object.entries(index.objects)) {
      const dest = path.join(copyTarget, name);
      if (fs.existsSync(dest)) continue;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(paths.assets('objects', hash.slice(0, 2), hash), dest);
    }
  };
  return { root: paths.assets(), index: ai.id, gameAssets, post };
}

function extractNatives(natives, dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const n of natives) {
    if (!fs.existsSync(n.path)) continue;
    const zip = new AdmZip(n.path);
    const exclude = ['META-INF/', ...(n.exclude || [])];
    for (const e of zip.getEntries()) {
      if (e.isDirectory || exclude.some(x => e.entryName.startsWith(x))) continue;
      if (/\.(class|sha1|git|txt|md)$/i.test(e.entryName)) continue;
      const segs = e.entryName.toLowerCase().split('/');
      const wrongArch = { x64: ['x86', 'arm64', 'arm32'], arm64: ['x64', 'x86', 'arm32'], ia32: ['x64', 'arm64', 'arm32'] }[process.arch] || [];
      if (segs.some(sg => wrongArch.includes(sg))) continue;
      fs.writeFileSync(path.join(dir, path.basename(e.entryName)), e.getData());
    }
  }
}

// Convertit la sortie XML de log4j (config Mojang) en lignes lisibles.
function createLogParser(onLine) {
  let buf = '';
  const fmtTime = ts => new Date(Number(ts)).toTimeString().slice(0, 8);
  const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  return chunk => {
    buf += chunk;
    for (;;) {
      const start = buf.indexOf('<log4j:Event');
      const nl = buf.indexOf('\n');
      if (start === -1 || (nl !== -1 && nl < start)) {
        if (nl === -1) { if (start === -1 && buf.length > 20000) { onLine(buf, 'INFO'); buf = ''; } return; }
        const line = buf.slice(0, nl).replace(/\r$/, '');
        buf = buf.slice(nl + 1);
        if (line.trim()) onLine(line, /error|exception|\tat /i.test(line) ? 'ERROR' : /warn/i.test(line) ? 'WARN' : 'INFO');
        continue;
      }
      const end = buf.indexOf('</log4j:Event>', start);
      if (end === -1) return;
      const xml = buf.slice(start, end);
      buf = buf.slice(end + 14);
      const attr = k => (new RegExp(`${k}="([^"]*)"`).exec(xml) || [])[1] || '';
      const msg = (/<log4j:Message><!\[CDATA\[([\s\S]*?)\]\]><\/log4j:Message>/.exec(xml) || /<log4j:Message>([\s\S]*?)<\/log4j:Message>/.exec(xml) || [])[1] || '';
      const thr = (/<log4j:Throwable><!\[CDATA\[([\s\S]*?)\]\]><\/log4j:Throwable>/.exec(xml) || [])[1];
      const level = attr('level') || 'INFO';
      onLine(`[${fmtTime(attr('timestamp'))}] [${decode(attr('thread'))}/${level}]: ${decode(msg)}`, level);
      if (thr) for (const l of thr.split('\n')) if (l.trim()) onLine(l, 'ERROR');
    }
  };
}

function quoteArg(a) {
  return `"${String(a).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * Lance une instance.
 * opts: { instance, gameDir, auth: {name, uuid, accessToken, xuid, userType}, settings, emit }
 */
async function launch({ instance, gameDir, auth, settings, emit }) {
  const status = (text, progress = null) => emit({ type: 'status', text, progress });
  const log = (line, level = 'INFO') => emit({ type: 'log', line, level });
  const mc = instance.mcVersion;
  fs.mkdirSync(gameDir, { recursive: true });

  status('Préparation de Minecraft ' + mc + '…');
  const vanilla = await versions.ensureVanillaJson(mc);

  // Java
  let javaPath = instance.javaPath || settings.javaPath || null;
  const javaMajor = (vanilla.javaVersion || {}).majorVersion || 8;
  if (!javaPath || !fs.existsSync(javaPath)) {
    javaPath = await java.ensureJava(javaMajor, (t, p) => status(t, p ?? null), { forceX64: !java.hasMacArm64Natives(vanilla) });
  }
  log(`[Lumen] Java : ${javaPath}`);

  // Loader
  let versionId = mc;
  if (instance.loader && instance.loader !== 'vanilla') {
    const key = `${instance.loader}|${mc}|${instance.loaderVersion}`;
    if (instance._resolvedFor === key && instance._versionId && fs.existsSync(versions.versionJsonPath(instance._versionId))) {
      versionId = instance._versionId;
    } else {
      status(`Installation de ${({ fabric: 'Fabric', quilt: 'Quilt', forge: 'Forge', neoforge: 'NeoForge' })[instance.loader]}…`);
      // Forge a besoin du jar vanilla présent avant l'installation
      if (instance.loader === 'forge' || instance.loader === 'neoforge') {
        const c = vanilla.downloads && vanilla.downloads.client;
        if (c) await download(c.url, paths.versions(mc, `${mc}.jar`), { sha1: c.sha1 });
      }
      versionId = await loaders.installLoader({ loader: instance.loader, mc, loaderVersion: instance.loaderVersion, javaPath, log: t => t.split('\n').forEach(l => l.trim() && log('[Installateur] ' + l)) });
      emit({ type: 'resolved', versionId, key });
    }
  }

  const resolved = await resolveVersion(versionId, mc);

  // Téléchargements
  status('Vérification des fichiers…');
  const { tasks, classpath, natives } = collectLibraries(resolved);
  const jarFrom = resolved._jarFrom;
  const client = resolved.downloads && resolved.downloads.client;
  const vanillaJar = paths.versions(jarFrom, `${jarFrom}.jar`);
  if (client) tasks.push({ url: client.url, dest: vanillaJar, sha1: client.sha1, size: client.size });
  let loggingArg = null;
  const lc = resolved.logging && resolved.logging.client;
  if (lc && lc.file) {
    const f = paths.assets('log_configs', lc.file.id);
    tasks.push({ url: lc.file.url, dest: f, sha1: lc.file.sha1, size: lc.file.size });
    loggingArg = lc.argument.replace('${path}', f);
  }
  const assets = await prepareAssets(resolved, gameDir, tasks);
  await downloadAll(tasks, {
    concurrency: settings.downloadThreads || 16,
    onProgress: (d, t) => status(`Téléchargement des fichiers (${d}/${t})`, d / t),
  });
  assets.post();

  // Jar du jeu (copié sous le nom de la version finale pour Forge/NeoForge)
  let gameJar = vanillaJar;
  if (resolved.id !== jarFrom) {
    gameJar = paths.versions(resolved.id, `${resolved.id}.jar`);
    if (!fs.existsSync(gameJar) || fs.statSync(gameJar).size !== fs.statSync(vanillaJar).size) {
      fs.mkdirSync(path.dirname(gameJar), { recursive: true });
      fs.copyFileSync(vanillaJar, gameJar);
    }
  }
  classpath.push(gameJar);

  status('Préparation des bibliothèques natives…');
  const nativesDir = path.join(path.dirname(gameDir), 'natives');
  extractNatives(natives, nativesDir);

  // Arguments
  const sep = process.platform === 'win32' ? ';' : ':';
  const width = instance.width || settings.width || null;
  const height = instance.height || settings.height || null;
  const vars = {
    auth_player_name: auth.name,
    version_name: resolved.id,
    game_directory: gameDir,
    assets_root: assets.root,
    game_assets: assets.gameAssets || assets.root,
    assets_index_name: assets.index,
    auth_uuid: auth.uuid.replace(/-/g, ''),
    auth_access_token: auth.accessToken,
    auth_session: auth.accessToken,
    auth_xuid: auth.xuid || '0',
    clientid: auth.clientId || '0',
    user_type: auth.userType,
    user_properties: '{}',
    version_type: resolved.type || 'release',
    natives_directory: nativesDir,
    launcher_name: LAUNCHER_NAME,
    launcher_version: LAUNCHER_VERSION,
    classpath: classpath.join(sep),
    classpath_separator: sep,
    library_directory: paths.libraries(),
    resolution_width: String(width || 854),
    resolution_height: String(height || 480),
  };
  const features = { has_custom_resolution: !!(width && height), is_demo_user: false };
  const sub = s => s.replace(/\$\{([^}]+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  const collect = list => {
    const out = [];
    for (const a of list || []) {
      if (typeof a === 'string') out.push(sub(a));
      else if (rulesAllow(a.rules, features)) out.push(...[].concat(a.value).map(sub));
    }
    return out;
  };

  const ram = instance.maxRam || settings.maxRam || 4096;
  const minRam = Math.min(instance.minRam || settings.minRam || 512, ram);
  const jvm = [`-Xmx${ram}M`, `-Xms${minRam}M`];
  const customJvm = (instance.jvmArgs || settings.jvmArgs || '').trim();
  if (customJvm) jvm.push(...customJvm.match(/(?:[^\s"]+|"[^"]*")+/g).map(s => s.replace(/^"|"$/g, '')));
  jvm.push('-Dlog4j2.formatMsgNoLookups=true');
  if (loggingArg) jvm.push(loggingArg);
  if (resolved.arguments && resolved.arguments.jvm) {
    jvm.push(...collect(resolved.arguments.jvm));
  } else {
    if (process.platform === 'win32') jvm.push('-XX:HeapDumpPath=MojangTricksIntelDriversForPerformance_javaw.exe_minecraft.exe.heapdump');
    if (process.platform === 'darwin') jvm.push('-XstartOnFirstThread', '-Xdock:name=Minecraft');
    jvm.push(`-Djava.library.path=${nativesDir}`, '-cp', vars.classpath);
  }

  let game = resolved.arguments && resolved.arguments.game
    ? collect(resolved.arguments.game)
    : sub(resolved.minecraftArguments || '').split(' ').filter(Boolean);
  if (features.has_custom_resolution && !game.includes('--width')) game.push('--width', String(width), '--height', String(height));
  if (instance.fullscreen) game.push('--fullscreen');
  if (instance.joinServer) {
    const modern = resolved.arguments && JSON.stringify(resolved.arguments.game || []).includes('quickPlay');
    if (modern) game.push('--quickPlayMultiplayer', instance.joinServer);
    else {
      const [host, port] = instance.joinServer.split(':');
      game.push('--server', host, '--port', port || '25565');
    }
  }

  const allArgs = [...jvm, resolved.mainClass, ...game];
  const hidden = new Set([auth.accessToken]);
  log(`[Lumen] Lancement de ${resolved.id} (${allArgs.length} arguments)`);

  // Sur Windows la ligne de commande est limitée : on passe par un fichier d'arguments (Java 9+).
  let spawnArgs = allArgs;
  const javaVer = java.normalizeMajor(javaMajor);
  if (process.platform === 'win32' && javaVer >= 9 && !instance.javaPath && !settings.javaPath) {
    const argFile = path.join(path.dirname(gameDir), '.lumen-args.txt');
    fs.writeFileSync(argFile, allArgs.map(quoteArg).join('\n'));
    spawnArgs = [`@${argFile}`];
  }

  status('Démarrage de Minecraft…');
  const proc = spawn(javaPath, spawnArgs, { cwd: gameDir, windowsHide: true });
  const parse = createLogParser((line, level) => {
    for (const h of hidden) if (h && h.length > 8) line = line.split(h).join('••••••');
    log(line, level);
  });
  proc.stdout.setEncoding('utf8');
  proc.stderr.setEncoding('utf8');
  proc.stdout.on('data', parse);
  proc.stderr.on('data', d => d.split('\n').forEach(l => l.trim() && log(l.replace(/\r$/, ''), /error|exception|\tat |fatal/i.test(l) ? 'ERROR' : 'WARN')));
  return proc;
}

module.exports = { launch, resolveVersion, collectLibraries, createLogParser, merge };
