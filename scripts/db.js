// Terminal database tool:  node scripts/db.js init | reset | "<any SQL>"
const db = require('../server/db');
const cmd = process.argv.slice(2).join(' ').trim();
(async () => {
  if (!cmd) return console.log('Usage: node scripts/db.js init | reset | "SELECT * FROM members"');
  if (cmd === 'reset') { await db.dropAll(); return console.log('Database tables deleted.'); }
  if (cmd === 'init') {
    const r = await db.query('SELECT tablename FROM pg_tables WHERE schemaname = current_schema() ORDER BY tablename');
    return console.log('Schema created:', r.rows.map(t => t.tablename).join(', '));
  }
  const r = await db.query(cmd);
  if (r.command === 'SELECT') r.rows.length ? console.table(r.rows) : console.log('(no rows)');
  else console.log({ command: r.command, changes: r.rowCount });
})().catch(e => { console.error('Database error:', e.message || e.code); process.exitCode = 1; }).finally(() => db.close());
