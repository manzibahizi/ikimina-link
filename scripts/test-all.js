// Runs every test suite: contract, translations, API, and browser-style UI.  Usage: npm run test:all
const { spawn, spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const PORT = 3900 + Math.floor(Math.random() * 90), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ikimina-test-'));
const env = { ...process.env, PORT: String(PORT), DATA_DIR: dir, RATE_LIMIT: '5000', SEED_DEMO: '1', ALLOW_TIME_TRAVEL: '1', NODE_ENV: 'test', DEMO_HINTS: '1', READ_ONLY: '', DB_SCHEMA: 'ikimina_test_' + PORT }; // own schema, so tests never touch your real data
delete env.RPC_URL;
const run = (name, file, extra = {}) => { console.log(`\n=== ${name} ===`); const r = spawnSync('node', [file], { stdio: 'inherit', env: { ...env, ...extra } }); return r.status === 0; };
(async () => {
  const results = {};
  results['Smart contract'] = run('Smart contract', 'test/contract.test.js');
  results['Translations'] = run('Translations', 'test/i18n.test.js');
  console.log('\nStarting the app for API and UI tests...');
  const srv = spawn('node', ['server/start.js'], { env, stdio: 'ignore' });
  let up = false; for (let i = 0; i < 90 && !up; i++) { await new Promise(r => setTimeout(r, 1000)); try { up = (await fetch(`http://localhost:${PORT}/healthz`)).ok; } catch (e) { /* not yet */ } }
  if (!up) { console.error('App did not start'); srv.kill(); process.exit(1); }
  results['API (end-to-end)'] = run('API (end-to-end)', 'test/e2e.test.js', { BASE: `http://localhost:${PORT}/api` });
  results['Dashboard (UI)'] = run('Dashboard (UI)', 'test/ui.test.js', { ORIGIN: `http://localhost:${PORT}` });
  srv.kill(); fs.rmSync(dir, { recursive: true, force: true });
  process.env.DB_SCHEMA = env.DB_SCHEMA; const db = require('../server/db'); await db.query(`DROP SCHEMA IF EXISTS ${env.DB_SCHEMA} CASCADE`); await db.close();
  console.log('\n=== Summary ==='); for (const [k, v] of Object.entries(results)) console.log((v ? 'PASS  ' : 'FAIL  ') + k);
  process.exit(Object.values(results).every(Boolean) ? 0 : 1);
})();
