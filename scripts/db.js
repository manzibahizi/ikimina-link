// Terminal database tool:  node scripts/db.js init | reset | "<any SQL>"
const { DatabaseSync } = require('../server/sqlite'), fs = require('fs'), path = require('path');
const P = require('../server/paths'); const FILE = P.DB_FILE; fs.mkdirSync(path.dirname(FILE), { recursive: true });
const cmd = process.argv.slice(2).join(' ').trim();
if (!cmd) { console.log('Usage: node scripts/db.js init | reset | "SELECT * FROM members"'); process.exit(0); }
if (cmd === 'reset') { for (const s of ['', '-wal', '-shm']) fs.rmSync(FILE + s, { force: true }); console.log('Database deleted.'); process.exit(0); }
const db = new DatabaseSync(FILE);
if (cmd === 'init') { db.exec(fs.readFileSync(P.SCHEMA, 'utf8')); console.log('Schema created:', FILE);
  console.log(db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(r => r.name).join(', ')); process.exit(0); }
const stmt = db.prepare(cmd);
if (/^\s*(select|pragma|with)\b/i.test(cmd)) { const rows = stmt.all().map(r => ({ ...r })); rows.length ? console.table(rows) : console.log('(no rows)'); } else console.log(stmt.run());
