// Emplacements des données du launcher (partagées entre toutes les instances, comme Prism).
const path = require('path');
const fs = require('fs');

let base = null;

function init(appDataDir) {
  base = path.join(appDataDir, 'LumenLauncher');
  for (const d of ['instances', 'versions', 'libraries', 'assets', 'runtime', 'cache', 'icons']) {
    fs.mkdirSync(path.join(base, d), { recursive: true });
  }
}

const p = (...parts) => path.join(base, ...parts);

module.exports = {
  init,
  get base() { return base; },
  instances: (...x) => p('instances', ...x),
  versions: (...x) => p('versions', ...x),
  libraries: (...x) => p('libraries', ...x),
  assets: (...x) => p('assets', ...x),
  runtime: (...x) => p('runtime', ...x),
  cache: (...x) => p('cache', ...x),
  file: (...x) => p(...x),
};
