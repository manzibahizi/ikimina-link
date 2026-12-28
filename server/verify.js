// Compares the PostgreSQL database against the blockchain (source of truth).
const db = require('./db');
const { reader, profileHash, LOAN_STATUS } = require('./chain');
module.exports = async function verify() {
  const c = reader(), issues = [], checks = { contributions: 0, loans: 0, profiles: 0, totals: 0 };
  const T = { contributions: Number(await c.totalContributions()), disbursed: Number(await c.totalDisbursed()), repaid: Number(await c.totalRepaid()),
              penalties: Number(await c.totalPenaltiesPaid()), payouts: Number(await c.totalPayouts()) };
  const sum = async q => (await db.prepare(q).get()).s || 0;
  const D = { contributions: await sum('SELECT SUM(amount) s FROM contributions'),
              disbursed: await sum("SELECT SUM(principal) s FROM loans WHERE status IN ('Disbursed','Repaid')"),
              repaid: await sum('SELECT SUM(repaid) s FROM loans'),
              penalties: await sum('SELECT SUM(amount) s FROM penalties WHERE paid=1'), payouts: await sum('SELECT SUM(amount) s FROM payouts WHERE paid=1') };
  for (const k of Object.keys(T)) { checks.totals++; if (T[k] !== D[k]) issues.push({ type: 'TOTAL_MISMATCH', detail: `${k}: blockchain ${T[k]} vs database ${D[k]}` }); }
  const n = Number(await c.contributionCount());
  for (let i = 0; i < n; i++) { checks.contributions++;
    const ch = await c.contributions(i), row = await db.prepare('SELECT * FROM contributions WHERE id=?').get(i);
    if (!row) { issues.push({ type: 'MISSING_CONTRIBUTION', id: i, detail: `Contribution #${i} is on the blockchain but missing in the database` }); continue; }
    if (Number(ch.amount) !== row.amount) issues.push({ type: 'CONTRIBUTION_ALTERED', id: i, detail: `Contribution #${i}: blockchain ${Number(ch.amount)} RWF, database says ${row.amount} RWF` });
    if (ch.member.toLowerCase() !== row.member) issues.push({ type: 'CONTRIBUTION_MEMBER_ALTERED', id: i, detail: `Contribution #${i}: member differs` });
  }
  const bad = await db.prepare('SELECT id FROM contributions WHERE id >= ?').all(n);
  bad.forEach(r => issues.push({ type: 'FAKE_CONTRIBUTION', id: r.id, detail: `Contribution #${r.id} exists in the database but NOT on the blockchain` }));
  const ln = Number(await c.loanCount());
  for (let i = 0; i < ln; i++) { checks.loans++;
    const ch = await c.loans(i), row = await db.prepare('SELECT * FROM loans WHERE id=?').get(i);
    if (!row) { issues.push({ type: 'MISSING_LOAN', id: i, detail: `Loan #${i} missing in database` }); continue; }
    const st = LOAN_STATUS[Number(ch.status)];
    if (Number(ch.principal) !== row.principal || Number(ch.repaid) !== row.repaid || Number(ch.totalDue) !== row.total_due || st !== row.status)
      issues.push({ type: 'LOAN_ALTERED', id: i, detail: `Loan #${i}: blockchain ${Number(ch.principal)} loan, ${Number(ch.totalDue)} due, ${Number(ch.repaid)} repaid, ${st}; database ${row.principal} loan, ${row.total_due} due, ${row.repaid} repaid, ${row.status}` });
  }
  const pn = Number(await c.penaltyCount()); checks.penalties = 0;
  for (let i = 0; i < pn; i++) { checks.penalties++;
    const ch = await c.penalties(i), row = await db.prepare('SELECT * FROM penalties WHERE id=?').get(i);
    if (!row) { issues.push({ type: 'MISSING_PENALTY', id: i, detail: `Penalty #${i} missing in database` }); continue; }
    if (Number(ch.amount) !== row.amount || ch.paid !== !!row.paid) issues.push({ type: 'PENALTY_ALTERED', id: i, detail: `Penalty #${i}: blockchain ${Number(ch.amount)} RWF ${ch.paid ? 'paid' : 'unpaid'}, database ${row.amount} RWF ${row.paid ? 'paid' : 'unpaid'}` });
  }
  checks.payouts = 0;
  for (const row of await db.prepare('SELECT * FROM payouts').all()) { checks.payouts++;
    const ch = await c.payouts(row.cycle);
    if (Number(ch.amount) !== row.amount || ch.paid !== !!row.paid || ch.beneficiary.toLowerCase() !== row.beneficiary)
      issues.push({ type: 'PAYOUT_ALTERED', id: row.cycle, detail: `Payout for cycle ${row.cycle}: blockchain ${Number(ch.amount)} RWF to ${ch.beneficiary.slice(0, 8)}… ${ch.paid ? 'paid' : 'unpaid'}; database says ${row.amount} RWF ${row.paid ? 'paid' : 'unpaid'}` });
  }
  for (const m of await db.prepare("SELECT * FROM members WHERE role != 'Pending' OR chain_hash IS NOT NULL").all()) {
    const on = await c.members(m.address); if (!on.active) continue; checks.profiles++;
    if (on.profileHash === '0x' + '0'.repeat(64)) continue;
    if (profileHash(m) !== on.profileHash) issues.push({ type: 'PROFILE_ALTERED', id: m.address, detail: `Member details for ${m.full_name} no longer match the hash recorded on the blockchain` });
  }
  return { ok: issues.length === 0, checkedAt: new Date().toISOString(), checks, issues, chainTotals: T, dbTotals: D };
};
