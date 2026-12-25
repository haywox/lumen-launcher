// Mises à jour de Lumen.
// - Installateur Windows et AppImage Linux : téléchargement automatique, installé au prochain redémarrage.
// - Version portable Windows, macOS (non signé) et .deb : Lumen prévient et propose de télécharger la nouvelle version.
const { app } = require('electron');
const { getJSON } = require('./http');

const REPO = 'haywox/lumen-launcher';
const RELEASES_URL = `https://github.com/${REPO}/releases/latest`;
const CHECK_EVERY = 4 * 60 * 60 * 1000;

let send = () => {};
let state = { state: 'idle' };
let autoUpdater = null;

function setState(next) {
  state = { ...next, current: app.getVersion() };
  send('update', state);
}

function canAutoUpdate() {
  if (!app.isPackaged) return false;
  if (process.platform === 'win32') return !process.env.PORTABLE_EXECUTABLE_DIR;
  if (process.platform === 'linux') return !!process.env.APPIMAGE;
  return false; // macOS : l'installation automatique exige une app signée par Apple
}

// Compare deux versions "1.2.3" : >0 si a est plus récente
function compare(a, b) {
  const pa = String(a).replace(/^v/, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}

async function checkManual() {
  const rel = await getJSON(`https://api.github.com/repos/${REPO}/releases/latest`);
  const version = String(rel.tag_name || '').replace(/^v/, '');
  if (version && compare(version, app.getVersion()) > 0) setState({ state: 'manual', version, url: rel.html_url || RELEASES_URL });
  else setState({ state: 'uptodate' });
}

async function check(userAsked = false) {
  if (!app.isPackaged) {
    setState({ state: 'dev' });
    return state;
  }
  try {
    if (autoUpdater) {
      setState({ state: 'checking' });
      await autoUpdater.checkForUpdates();
    } else {
      await checkManual();
    }
  } catch (e) {
    setState({ state: 'error', error: e.message });
    if (!userAsked) setState({ state: 'idle' });
  }
  return state;
}

function init(sendFn) {
  send = sendFn;
  if (canAutoUpdate()) {
    ({ autoUpdater } = require('electron-updater'));
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on('update-available', info => setState({ state: 'downloading', version: info.version, progress: 0 }));
    autoUpdater.on('update-not-available', () => setState({ state: 'uptodate' }));
    autoUpdater.on('download-progress', p => setState({ state: 'downloading', version: state.version, progress: p.percent / 100 }));
    autoUpdater.on('update-downloaded', info => setState({ state: 'ready', version: info.version }));
    autoUpdater.on('error', e => setState({ state: 'error', error: e ? e.message : 'Erreur inconnue' }));
  }
  setTimeout(() => check(), 8000);
  setInterval(() => check(), CHECK_EVERY);
}

function install() {
  if (autoUpdater && state.state === 'ready') autoUpdater.quitAndInstall(false, true);
}

module.exports = { init, check, install, getState: () => ({ ...state, current: app.getVersion(), auto: canAutoUpdate() }), RELEASES_URL };
