// Single entry point: blockchain + database + web app in ONE process. Works on a laptop or any host.
const fs = require('fs'), os = require('os'), P = require('./paths');
(async () => {
  if (!fs.existsSync(P.BUILD)) require('../scripts/compile');
  let newVersion = false;
  // A new contract version cannot read old demo data: start a clean group (never touches an external RPC_URL chain).
  if (!process.env.RPC_URL && fs.existsSync(P.DEPLOY_FILE)) {
    let old = {}; try { old = JSON.parse(fs.readFileSync(P.DEPLOY_FILE, 'utf8')); } catch (e) { /* damaged file */ }
    if (old.version !== require('./chain').version()) {
      console.log('New contract version detected: resetting the demo group (old demo data is not compatible).');
      newVersion = true;
      for (const f of [P.CHAIN_DIR, P.DEPLOY_FILE]) fs.rmSync(f, { recursive: true, force: true });
    }
  }
  if (!process.env.RPC_URL) {
    if (process.env.RESET === '1') { fs.rmSync(P.CHAIN_DIR, { recursive: true, force: true }); fs.rmSync(P.DEPLOY_FILE, { force: true }); }
    await require('./embeddedChain').startChain();
  }
  // The demo "time machine" (jump the chain clock) is on for local runs and off on production hosts unless you opt in.
  if (process.env.ALLOW_TIME_TRAVEL === undefined && !process.env.RPC_URL && process.env.NODE_ENV !== 'production') process.env.ALLOW_TIME_TRAVEL = '1';
  const db = require('./db'), chain = require('./chain');
  try { if (newVersion) await db.dropAll(); await db.init(); }
  catch (e) { throw new Error(`Cannot use PostgreSQL (${e.message || e.code}). Is it running, and is DATABASE_URL correct?`); }
  let deployed = false;
  try { deployed = (await chain.provider.getCode(chain.deployment().address)) !== '0x'; } catch (e) { /* first run */ }
  if (!deployed) {
    console.log('First run: creating the group on the blockchain...');
    await db.resetAll();
    await require('../scripts/deploy').deploy();
    if (process.env.SEED_DEMO !== '0') await require('../scripts/seed').seed();
  }
  const { sync } = require('./indexer');
  await sync();
  setInterval(() => sync().catch(() => {}), 3000);
  const PORT = +process.env.PORT || 3000;
  require('./index').listen(PORT, '0.0.0.0', () => {
    console.log(`\nIkiminaLink is running\n  This computer:  http://localhost:${PORT}`);
    for (const l of Object.values(os.networkInterfaces()).flat())
      if (l && l.family === 'IPv4' && !l.internal) console.log(`  Same Wi-Fi:     http://${l.address}:${PORT}   (phones and other computers)`);
    console.log('  Anywhere:       see README (npm run share, or deploy with Docker)\n');
  });
})().catch(e => { console.error('Startup failed:', e.message); process.exit(1); });
