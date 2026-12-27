const fs = require('fs');
const P = require('../server/paths');
async function deploy() {
  const { wallets, art, ethers, resetDeployment, version } = require('../server/chain');
  const [chair, treasurer, secretary, auditor] = wallets;
  const f = new ethers.ContractFactory(art.abi, art.bytecode, chair);
  const c = await f.deploy('Twisungane Ikimina - Kigali', 5000, 500, 3, 200); // 5,000 RWF share, 5% flat interest, 3x savings limit, 2% late fee per 30 days
  const rc = await c.deploymentTransaction().wait();
  const addr = await c.getAddress();
  const ch = c.connect(chair);
  // role ids: Member=1 Treasurer=2 Chairperson=3 Secretary=4 Auditor=5
  for (const [w, r] of [[treasurer, 2], [secretary, 4], [auditor, 5]]) await (await ch.registerMember(w.address, r, ethers.ZeroHash)).wait();
  fs.writeFileSync(P.DEPLOY_FILE, JSON.stringify({ address: addr, startBlock: rc.blockNumber, version: version() }, null, 2));
  resetDeployment();
  return { addr, block: rc.blockNumber, chair, treasurer, secretary, auditor };
}
module.exports = { deploy };
if (require.main === module) deploy().then(d => {
  console.log('Contract deployed at', d.addr, '(block', d.block + ')');
  console.log('Chairperson:', d.chair.address, '\nTreasurer:   ' + d.treasurer.address, '\nSecretary:   ' + d.secretary.address, '\nAuditor:     ' + d.auditor.address);
}).catch(e => { console.error('Deploy failed. Is the chain running? (npm run chain)\n', e.message); process.exit(1); });
