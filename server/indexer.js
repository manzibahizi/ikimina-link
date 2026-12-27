// Reads smart-contract events and mirrors them into SQLite (read model).
const db = require('./db');
const { reader, provider, deployment, ROLES, LOAN_STATUS } = require('./chain');
const get = k => (db.prepare('SELECT value FROM sync_state WHERE key=?').get(k) || {}).value;
const set = (k, v) => db.prepare('INSERT INTO sync_state(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, String(v));
const addr = a => String(a).toLowerCase();

let running = null;
const sync = () => (running ??= syncOnce().finally(() => { running = null; }));
async function syncOnce() {
  const c = reader();
  const head = await provider.getBlockNumber();
  const from = Number(get('last_block') ?? deployment().startBlock - 1) + 1;
  if (from > head) return 0;
  const logs = await c.queryFilter('*', from, head);
  const bps = Number(await c.interestBps());
  const tsCache = {};
  const ts = async n => tsCache[n] ??= (await provider.getBlock(n)).timestamp;
  let n = 0;
  for (const log of logs) {
    if (!log.fragment) continue;
    const a = log.args, name = log.fragment.name, t = await ts(log.blockNumber);
    const ins = db.prepare('INSERT OR IGNORE INTO chain_events VALUES (?,?,?,?,?,?)').run(
      log.transactionHash, log.index, log.blockNumber, name,
      JSON.stringify(Object.fromEntries(log.fragment.inputs.map((p, i) => [p.name, typeof a[i] === 'bigint' ? Number(a[i]) : Array.isArray(a[i]) ? Array.from(a[i]) : a[i]]))), t);
    if (!ins.changes) continue; // already applied
    n++; apply(name, a, log, t, bps);
  }
  set('last_block', head);
  return n;
}

function ensureMember(address) {
  db.prepare("INSERT OR IGNORE INTO members(address,full_name,phone,national_id,role) VALUES (?, '(profile not in database)', '', '', 'Pending')").run(addr(address));
}
function apply(name, a, log, t, bps) {
  const tx = log.transactionHash, bl = log.blockNumber;
  switch (name) {
    case 'MemberRegistered':
      ensureMember(a.member);
      db.prepare('UPDATE members SET role=?, chain_hash=?, active=1 WHERE address=?').run(ROLES[Number(a.role)], a.profileHash, addr(a.member)); break;
    case 'MemberDeactivated': db.prepare('UPDATE members SET active=0 WHERE address=?').run(addr(a.member)); break;
    case 'ContributionRecorded':
      db.prepare('INSERT OR REPLACE INTO contributions(id,member,amount,cycle,confirmed,tx_hash,block,ts) VALUES (?,?,?,?,0,?,?,?)')
        .run(Number(a.id), addr(a.member), Number(a.amount), Number(a.cycle), tx, bl, t); break;
    case 'ContributionConfirmed': db.prepare('UPDATE contributions SET confirmed=1 WHERE id=?').run(Number(a.id)); break;
    case 'LoanRequested':
      db.prepare("INSERT OR REPLACE INTO loans(id,borrower,principal,total_due,repaid,months,status,tx_hash,block,ts) VALUES (?,?,?,?,0,?,'Requested',?,?,?)")
        .run(Number(a.id), addr(a.borrower), Number(a.amount), Number(a.amount) + Math.floor(Number(a.amount) * bps / 10000), Number(a.months), tx, bl, t); break;
    case 'LoanApproved': db.prepare("UPDATE loans SET status='Approved', approver=? WHERE id=?").run(addr(a.approver), Number(a.id)); break;
    case 'LoanRejected': db.prepare("UPDATE loans SET status='Rejected', reason=? WHERE id=?").run(a.reason, Number(a.id)); break;
    case 'LoanDisbursed': db.prepare("UPDATE loans SET status='Disbursed', due_at=? WHERE id=?").run(Number(a.dueAt), Number(a.id)); break;
    case 'LateFeeApplied': db.prepare('UPDATE loans SET total_due=?, late_fees = late_fees + ? WHERE id=?').run(Number(a.newTotalDue), Number(a.fee), Number(a.id)); break;
    case 'PenaltyCharged':
      db.prepare('INSERT OR REPLACE INTO penalties(id,member,amount,reason,paid,tx_hash,ts) VALUES (?,?,?,?,0,?,?)').run(Number(a.id), addr(a.member), Number(a.amount), a.reason, tx, t); break;
    case 'PenaltyPaid': db.prepare('UPDATE penalties SET paid=1 WHERE id=?').run(Number(a.id)); break;
    case 'PayoutOrderSet':
      db.prepare('DELETE FROM payout_order').run();
      Array.from(a.order).forEach((m, i) => db.prepare('INSERT INTO payout_order(position,address) VALUES (?,?)').run(i, addr(m))); break;
    case 'PayoutApproved':
      db.prepare('INSERT OR REPLACE INTO payouts(cycle,beneficiary,amount,approved,paid,ts) VALUES (?,?,?,1,0,?)').run(Number(a.cycle), addr(a.beneficiary), Number(a.amount), t); break;
    case 'PayoutRecorded': db.prepare('UPDATE payouts SET paid=1, tx_hash=?, ts=? WHERE cycle=?').run(tx, t, Number(a.cycle)); break;
    case 'RepaymentRecorded':
      db.prepare('INSERT INTO repayments(loan_id,amount,remaining,tx_hash,block,ts) VALUES (?,?,?,?,?,?)').run(Number(a.loanId), Number(a.amount), Number(a.remaining), tx, bl, t);
      db.prepare('UPDATE loans SET repaid = repaid + ? WHERE id=?').run(Number(a.amount), Number(a.loanId)); break;
    case 'LoanRepaid': db.prepare("UPDATE loans SET status='Repaid' WHERE id=?").run(Number(a.id)); break;
    case 'MeetingRecorded':
      db.prepare(`INSERT INTO meetings(id,title,minutes_hash,tx_hash,ts) VALUES (?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET title=excluded.title, minutes_hash=excluded.minutes_hash, tx_hash=excluded.tx_hash, ts=excluded.ts`)
        .run(Number(a.id), a.title, a.minutesHash, tx, t); break;
    case 'AuditFlag':
      db.prepare('INSERT INTO audit_flags(auditor,kind,ref_id,ok,note,tx_hash,ts) VALUES (?,?,?,?,?,?,?)').run(addr(a.auditor), a.kind, Number(a.refId), a.ok ? 1 : 0, a.note, tx, t); break;
  }
}
module.exports = { sync };
if (require.main === module) sync().then(n => console.log('Indexed', n, 'new events')).catch(e => { console.error(e.message); process.exit(1); });
