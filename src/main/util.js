// Fonctions utilitaires partagées.
const crypto = require('crypto');
const os = require('os');

// "group:artifact:version[:classifier][@ext]" -> chemin Maven relatif
function mavenPath(name) {
  let ext = 'jar';
  let n = name;
  const at = n.indexOf('@');
  if (at !== -1) { ext = n.slice(at + 1); n = n.slice(0, at); }
  const [group, artifact, version, classifier] = n.split(':');
  const file = `${artifact}-${version}${classifier ? '-' + classifier : ''}.${ext}`;
  return [...group.split('.'), artifact, version, file].join('/');
}

const osName = () => ({ win32: 'windows', darwin: 'osx', linux: 'linux' }[process.platform] || 'linux');
const archBits = () => (['x64', 'arm64', 'ppc64', 's390x'].includes(process.arch) ? '64' : '32');

// Évalue les règles "rules" des JSON de version Mojang.
function rulesAllow(rules, features = {}) {
  if (!rules || !rules.length) return true;
  let allowed = false;
  for (const r of rules) {
    let match = true;
    if (r.os) {
      if (r.os.name && r.os.name !== osName()) match = false;
      if (r.os.arch && r.os.arch !== (process.arch === 'ia32' ? 'x86' : process.arch)) match = false;
      if (r.os.version) {
        try { if (!new RegExp(r.os.version).test(os.release())) match = false; } catch {}
      }
    }
    if (r.features) {
      for (const [k, v] of Object.entries(r.features)) if (!!features[k] !== v) match = false;
    }
    if (match) allowed = r.action === 'allow';
  }
  return allowed;
}

// UUID hors ligne identique à celui du serveur vanilla ("OfflinePlayer:<pseudo>").
function offlineUUID(name) {
  const h = crypto.createHash('md5').update(`OfflinePlayer:${name}`).digest();
  h[6] = (h[6] & 0x0f) | 0x30;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

function slug(s) {
  return (s || 'instance').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9-_ ]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'instance';
}

module.exports = { mavenPath, osName, archBits, rulesAllow, offlineUUID, slug };
