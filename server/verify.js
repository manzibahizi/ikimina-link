// Compares the SQLite database against the blockchain (source of truth).
const db = require('./db');
const { reader, profileHash, LOAN_STATUS } = require('./chain');
module.exports = async function verify() {
  const c = reader(), issues = [], checks = { contributions: 0, loans: 0, profiles: 0, totals: 0 };
  const T = { contributions: Number(await c.totalContributions()), disbursed: Number(await c.totalDisbursed()), repaid: Number(await c.totalRepaid()) };
  const sum = q => db.prepare(q).get().s || 0;
  const D = { contributions: sum('SELECT SUM(amount) s FROM contributions'),
              disbursed: sum("SELECT SUM(principal) s FROM loans WHERE status IN ('Disbursed','Repaid')"),
              repaid: sum('SELECT SUM(repaid) s FROM loans') };
  for (const k of Object.keys(T)) { checks.totals++; if (T[k] !== D[k]) issues.push({ type: 'TOTAL_MISMATCH', detail: `${k}: blockchain ${T[k]} vs database ${D[k]}` }); }
  const n = Number(await c.contributionCount());
  for (let i = 0; i < n; i++) { checks.contributions++;
    const ch = await c.contributions(i), row = db.prepare('SELECT * FROM contributions WHERE id=?').get(i);
    if (!row) { issues.push({ type: 'MISSING_CONTRIBUTION', id: i, detail: `Contribution #${i} is on the blockchain but missing in the database` }); continue; }
    if (Number(ch.amount) !== row.amount) issues.push({ type: 'CONTRIBUTION_ALTERED', id: i, detail: `Contribution #${i}: blockchain ${Number(ch.amount)} RWF, database says ${row.amount} RWF` });
    if (ch.member.toLowerCase() !== row.member) issues.push({ type: 'CONTRIBUTION_MEMBER_ALTERED', id: i, detail: `Contribution #${i}: member differs` });
  }
  const bad = db.prepare('SELECT id FROM contributions WHERE id >= ?').all(n);
  bad.forEach(r => issues.push({ type: 'FAKE_CONTRIBUTION', id: r.id, detail: `Contribution #${r.id} exists in the database but NOT on the blockchain` }));
  const ln = Number(await c.loanCount());
  for (let i = 0; i < ln; i++) { checks.loans++;
    const ch = await c.loans(i), row = db.prepare('SELECT * FROM loans WHERE id=?').get(i);
    if (!row) { issues.push({ type: 'MISSING_LOAN', id: i, detail: `Loan #${i} missing in database` }); continue; }
    const st = LOAN_STATUS[Number(ch.status)];
    if (Number(ch.principal) !== row.principal || Number(ch.repaid) !== row.repaid || st !== row.status)
      issues.push({ type: 'LOAN_ALTERED', id: i, detail: `Loan #${i}: blockchain ${Number(ch.principal)}/${Number(ch.repaid)} repaid/${st}, database ${row.principal}/${row.repaid} repaid/${row.status}` });
  }
  for (const m of db.prepare("SELECT * FROM members WHERE role != 'Pending' OR chain_hash IS NOT NULL").all()) {
    const on = await c.members(m.address); if (!on.active) continue; checks.profiles++;
    if (on.profileHash === '0x' + '0'.repeat(64)) continue;
    if (profileHash(m) !== on.profileHash) issues.push({ type: 'PROFILE_ALTERED', id: m.address, detail: `Member details for ${m.full_name} no longer match the hash recorded on the blockchain` });
  }
  return { ok: issues.length === 0, checkedAt: new Date().toISOString(), checks, issues, chainTotals: T, dbTotals: D };
};
