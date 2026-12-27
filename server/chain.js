const { ethers } = require('ethers'), fs = require('fs'), path = require('path');
const MNEMONIC = 'myth like bonus scare over problem client lizard pioneer submit female collect'; // ganache deterministic
const RPC = process.env.RPC_URL || 'http://127.0.0.1:8545';
const provider = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true, cacheTimeout: -1, batchMaxCount: 1 });
const root = ethers.HDNodeWallet.fromPhrase(MNEMONIC, undefined, "m/44'/60'/0'/0");
const WALLET_COUNT = 100;
const wallets = Array.from({ length: WALLET_COUNT }, (_, i) => root.deriveChild(i).connect(provider));
const ROLES = ['None', 'Member', 'Treasurer', 'Chairperson', 'Secretary', 'Auditor'];
const LOAN_STATUS = ['Requested', 'Approved', 'Rejected', 'Disbursed', 'Repaid'];
const P = require('./paths');
const art = JSON.parse(fs.readFileSync(P.BUILD, 'utf8'));
let dep = null;
function deployment() {
  if (!dep) { const f = P.DEPLOY_FILE;
    if (!fs.existsSync(f)) throw new Error('No deployment.json - run: npm run deploy'); dep = JSON.parse(fs.readFileSync(f, 'utf8')); }
  return dep;
}
const reader = () => new ethers.Contract(deployment().address, art.abi, provider);
const byAddr = new Map(wallets.map(w => [w.address.toLowerCase(), w]));
const walletFor = addr => byAddr.get(String(addr).toLowerCase());
const version = () => require('crypto').createHash('sha256').update(art.bytecode).digest('hex').slice(0, 12) + '-w' + WALLET_COUNT;
// one transaction at a time so nonces never collide
let queue = Promise.resolve();
function send(asAddr, method, ...args) {
  const run = async () => {
    const w = walletFor(asAddr); if (!w) throw new Error('Unknown demo wallet: ' + asAddr);
    const c = new ethers.Contract(deployment().address, art.abi, w);
    try { await c[method].staticCall(...args); }   // dry-run first so the contract's rule message is shown
    catch (e) { throw new Error(e.reason || (e.revert && e.revert.args && e.revert.args[0]) || e.shortMessage || e.message); }
    const tx = await c[method](...args); return tx.wait();
  };
  const p = queue.then(run, run); queue = p.catch(() => {}); return p;
}
const profileHash = m => ethers.keccak256(ethers.toUtf8Bytes(JSON.stringify(
  [m.address.toLowerCase(), m.full_name, m.phone, m.national_id])));
function reason(e) { return e.reason || e.shortMessage || (e.message || '').split('\n')[0]; }
const resetDeployment = () => { dep = null; };
module.exports = { version, WALLET_COUNT, resetDeployment, provider, wallets, ROLES, LOAN_STATUS, art, deployment, reader, send, profileHash, reason, ethers };
