// Registers many users from a CSV file. Run while the app is running:  node scripts/import-users.js <file.csv>
const fs = require('fs');
const A = require('../server/actions'), db = require('../server/db');
const ROLES = ['Member', 'Treasurer', 'Secretary', 'Auditor'];

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error('Give the CSV file: node scripts/import-users.js C:\\path\\users.csv');
  const chair = await db.prepare("SELECT address FROM members WHERE role='Chairperson' AND active=1").get();
  if (!chair) throw new Error('No Chairperson yet. Run scripts/setup-officers.js first.');
  const lines = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  const results = [];
  for (const line of lines.slice(1)) {   // the first line is the header
    const [full_name, phone, national_id, role = 'Member'] = line.split(/[,;]/).map(v => v.trim());
    try {
      if (!ROLES.includes(role || 'Member')) throw new Error('Role must be ' + ROLES.join(', '));
      const r = await A.registerMember(chair.address, { full_name, phone, national_id, role: role || 'Member' });
      results.push({ name: full_name, phone, result: 'registered', temporaryPIN: r.tempPin });
    } catch (e) { results.push({ name: full_name, phone, result: e.message, temporaryPIN: '' }); }
  }
  console.table(results);
}
main().catch(e => { console.error('Import failed:', e.message); process.exitCode = 1; }).finally(() => db.close());
