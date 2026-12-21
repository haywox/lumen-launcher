// Téléchargements : JSON, fichiers avec vérification SHA-1, file d'attente parallèle.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const UA = 'LumenLauncher/1.0';

// Anciens domaines Mojang -> leurs équivalents actuels (même contenu)
function normalize(url) {
  return url
    .replace('://launchermeta.mojang.com/', '://piston-meta.mojang.com/')
    .replace('://launcher.mojang.com/', '://piston-data.mojang.com/');
}

async function request(url, opts = {}) {
  url = normalize(url);
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: opts.method || 'GET',
        headers: { 'User-Agent': UA, ...(opts.headers || {}) },
        body: opts.body,
        redirect: 'follow',
      });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status} pour ${url}`);
        err.status = res.status;
        if (res.status >= 400 && res.status < 500 && res.status !== 429) throw err;
        lastErr = err;
      } else {
        return res;
      }
    } catch (e) {
      lastErr = e;
      if (e.status && e.status >= 400 && e.status < 500 && e.status !== 429) throw e;
    }
    await new Promise(r => setTimeout(r, 600 * (attempt + 1)));
  }
  throw lastErr;
}

async function getJSON(url, opts = {}) {
  const res = await request(url, opts);
  return res.json();
}

async function postJSON(url, body) {
  return getJSON(url, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
}

function hashFile(file, algo = 'sha1') {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash(algo);
    fs.createReadStream(file)
      .on('data', d => h.update(d))
      .on('end', () => resolve(h.digest('hex')))
      .on('error', reject);
  });
}

// Télécharge `url` vers `dest`. Renvoie false si le fichier était déjà bon.
async function download(url, dest, { sha1, size, onBytes } = {}) {
  if (fs.existsSync(dest)) {
    if (sha1) {
      if ((await hashFile(dest)) === sha1) return false;
    } else if (!size || fs.statSync(dest).size === size) {
      return false;
    }
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.${process.pid}.${Math.random().toString(36).slice(2)}.part`;
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await request(url);
      const body = Readable.fromWeb(res.body);
      if (onBytes) body.on('data', c => onBytes(c.length));
      await pipeline(body, fs.createWriteStream(tmp));
      if (sha1) {
        const got = await hashFile(tmp);
        if (got !== sha1) throw new Error(`Somme de contrôle invalide pour ${path.basename(dest)}`);
      }
      fs.renameSync(tmp, dest);
      return true;
    } catch (e) {
      lastErr = e;
      try { fs.unlinkSync(tmp); } catch {}
    }
  }
  throw lastErr;
}

// Exécute une liste de téléchargements {url, dest, sha1, size} en parallèle.
async function downloadAll(tasks, { concurrency = 16, onProgress } = {}) {
  let done = 0;
  let i = 0;
  const total = tasks.length;
  const errors = [];
  async function worker() {
    while (i < tasks.length) {
      const t = tasks[i++];
      try { await download(t.url, t.dest, t); }
      catch (e) { errors.push(e); }
      done++;
      if (onProgress) onProgress(done, total);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, worker));
  if (errors.length) throw new Error(`${errors.length} fichier(s) n'ont pas pu être téléchargés : ${errors[0].message}`);
}

module.exports = { UA, request, getJSON, postJSON, download, downloadAll, hashFile };
