// All writable locations. Set DATA_DIR (e.g. a mounted disk) to keep data across restarts when hosted.
const path = require('path'), fs = require('fs');
const R = path.join(__dirname, '..'), D = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : null;
if (D) fs.mkdirSync(D, { recursive: true });
module.exports = {
  ROOT: R, SCHEMA: path.join(R, 'db/schema.sql'), BUILD: path.join(R, 'build/IkiminaLink.json'),
  CHAIN_DIR: D ? path.join(D, 'chaindata') : path.join(R, 'chaindata'),
  DEPLOY_FILE: D ? path.join(D, 'deployment.json') : path.join(R, 'deployment.json'),
};
