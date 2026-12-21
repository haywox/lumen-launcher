// Comptes : Microsoft (via msmc) et hors ligne. Les jetons sont chiffrés avec le coffre du système.
const crypto = require('crypto');
const { safeStorage } = require('electron');
const { Auth } = require('msmc');
const paths = require('./paths');
const { readJSON, writeJSON } = require('./store');
const { offlineUUID } = require('./util');

const file = () => paths.file('accounts.json');
const load = () => readJSON(file(), { accounts: [], active: null });
const save = data => writeJSON(file(), data);

function seal(text) {
  if (safeStorage.isEncryptionAvailable()) return 'enc:' + safeStorage.encryptString(text).toString('base64');
  return 'raw:' + Buffer.from(text).toString('base64');
}
function unseal(blob) {
  if (!blob) return null;
  if (blob.startsWith('enc:')) return safeStorage.decryptString(Buffer.from(blob.slice(4), 'base64'));
  return Buffer.from(blob.slice(4), 'base64').toString();
}

// Version publique (sans jetons) pour l'interface
function list() {
  const data = load();
  return {
    active: data.active,
    accounts: data.accounts.map(a => ({ id: a.id, type: a.type, name: a.name, uuid: a.uuid })),
  };
}

function upsert(acc) {
  const data = load();
  const i = data.accounts.findIndex(a => a.id === acc.id);
  if (i >= 0) data.accounts[i] = { ...data.accounts[i], ...acc };
  else data.accounts.push(acc);
  data.active = acc.id;
  save(data);
}

async function addMicrosoft(parentWindow) {
  const auth = new Auth('select_account');
  const xbox = await auth.launch('electron', {
    width: 520, height: 680, parent: parentWindow, modal: true, autoHideMenuBar: true,
    title: 'Connexion Microsoft', backgroundColor: '#ffffff',
  });
  const mc = await xbox.getMinecraft();
  if (!mc.profile) throw new Error("Ce compte Microsoft ne possède pas Minecraft Java Edition");
  const acc = {
    id: mc.profile.id,
    type: 'msa',
    name: mc.profile.name,
    uuid: mc.profile.id,
    refresh: seal(xbox.save()),
  };
  upsert(acc);
  return { id: acc.id, name: acc.name, type: acc.type, uuid: acc.uuid };
}

function addOffline(name) {
  const clean = String(name || '').trim();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(clean)) throw new Error('Le pseudo doit faire 3 à 16 caractères (lettres, chiffres, _)');
  const uuid = offlineUUID(clean);
  const acc = { id: 'offline-' + uuid, type: 'offline', name: clean, uuid };
  upsert(acc);
  return acc;
}

function remove(id) {
  const data = load();
  data.accounts = data.accounts.filter(a => a.id !== id);
  if (data.active === id) data.active = data.accounts[0] ? data.accounts[0].id : null;
  save(data);
}

function setActive(id) {
  const data = load();
  if (data.accounts.some(a => a.id === id)) { data.active = id; save(data); }
}

// Donne les informations d'authentification pour lancer le jeu.
async function getLaunchAuth(id) {
  const data = load();
  const acc = data.accounts.find(a => a.id === (id || data.active));
  if (!acc) throw new Error('Ajoute un compte avant de jouer');
  if (acc.type === 'offline') {
    return { name: acc.name, uuid: acc.uuid, accessToken: crypto.randomBytes(16).toString('hex'), userType: 'legacy', xuid: '0' };
  }
  const auth = new Auth('select_account');
  let xbox;
  try {
    xbox = await auth.refresh(unseal(acc.refresh));
  } catch (e) {
    throw new Error('Ta session Microsoft a expiré : reconnecte le compte ' + acc.name);
  }
  const mc = await xbox.getMinecraft();
  acc.refresh = seal(xbox.save());
  if (mc.profile) acc.name = mc.profile.name;
  save(data);
  return { name: mc.profile.name, uuid: mc.profile.id, accessToken: mc.mcToken, userType: 'msa', xuid: mc.xuid || '0' };
}

module.exports = { list, addMicrosoft, addOffline, remove, setActive, getLaunchAuth };
