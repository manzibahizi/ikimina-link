// Mobile Money (MTN MoMo / Airtel Money) SIMULATION.
// Flow: member asks to pay -> a pending request appears on their "phone" -> member approves with a MoMo PIN ->
// the payment is written to the blockchain and a numbered receipt is issued.
// A real integration would replace the approval step with the operator's collection API and webhook.
const db = require('./db'), A = require('./actions'), auth = require('./auth');
const { deployment } = require('./chain');
const EXPIRES = 5 * 60, now = () => Math.floor(Date.now() / 1000);
const READERS = ['Chairperson', 'Treasurer', 'Secretary', 'Auditor'];

const view = p => ({ ...p, simulated: true, contract: deployment().address });
const fail = m => { const e = new Error(m); e.status = 400; throw e; };

module.exports = (app, { wrap, int }) => {
  app.post('/api/momo/request', wrap(async req => {
    const u = req.user, b = req.body, purpose = b.purpose;
    const me = await db.prepare('SELECT phone FROM members WHERE address=?').get(u.address);
    let phone = me.phone;
    if (b.momo_phone) { phone = auth.normPhone(b.momo_phone); if (!/^0\d{9}$/.test(phone)) fail('Mobile Money number must have 10 digits'); }
    let amount, cycle = null, loan_id = null, penalty_id = null;
    if (purpose === 'contribution') {
      amount = int(b.amount, 'Amount'); cycle = int(b.cycle, 'Cycle'); if (amount < 1 || cycle < 1) fail('Enter an amount and a cycle number');
    } else if (purpose === 'repayment') {
      loan_id = int(b.loan_id, 'Loan'); amount = int(b.amount, 'Amount');
      const l = await db.prepare('SELECT * FROM loans WHERE id=?').get(loan_id);
      if (!l || l.borrower !== u.address) fail('This is not your loan');
      if (l.status !== 'Disbursed') fail('This loan is not active');
      if (amount < 1 || amount > l.total_due - l.repaid) fail(`You can pay between 1 and ${l.total_due - l.repaid} RWF on this loan`);
    } else if (purpose === 'penalty') {
      penalty_id = int(b.penalty_id, 'Penalty');
      const p = await db.prepare('SELECT * FROM penalties WHERE id=?').get(penalty_id);
      if (!p || p.member !== u.address) fail('This is not your penalty');
      if (p.paid) fail('This penalty is already paid'); amount = p.amount;
    } else fail('Choose what you are paying for');
    const ref = 'MOMO-' + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 1296).toString(36).toUpperCase();
    return view(await db.tx(async q => {
      await q.prepare('SELECT pg_advisory_xact_lock(hashtext(?))').run(u.address); // one request at a time per member (stops double clicks)
      const dup = await q.prepare("SELECT 1 FROM momo_payments WHERE member=? AND purpose=? AND status='pending' AND created_at > ? AND COALESCE(loan_id,-1)=COALESCE(?,-1) AND COALESCE(penalty_id,-1)=COALESCE(?,-1)")
        .get(u.address, purpose, now() - EXPIRES, loan_id, penalty_id);
      if (dup) fail('You already have a pending request for this. Approve or decline it first.');
      return q.prepare('INSERT INTO momo_payments(ref,member,phone,purpose,amount,cycle,loan_id,penalty_id,created_at) VALUES (?,?,?,?,?,?,?,?,?) RETURNING *')
        .get(ref, u.address, phone, purpose, amount, cycle, loan_id, penalty_id, now());
    }));
  }));

  // The "phone prompt": the member approves with their MoMo PIN (any 5 digits in this simulation) or declines.
  app.post('/api/momo/:id/respond', wrap(async req => {
    const p = await db.prepare('SELECT * FROM momo_payments WHERE id=? AND member=?').get(+req.params.id, req.user.address);
    if (!p) fail('Payment not found');
    if (p.status !== 'pending') fail('This request was already ' + p.status);
    const done = async (status, reason, extra = {}) => {
      await db.prepare('UPDATE momo_payments SET status=?, reason=?, receipt_no=?, tx_hash=?, completed_at=? WHERE id=?')
        .run(status, reason || null, extra.receipt || null, extra.tx || null, now(), p.id);
      return view(await db.prepare('SELECT * FROM momo_payments WHERE id=?').get(p.id));
    };
    if (now() - p.created_at > EXPIRES) return done('expired', 'The request timed out after 5 minutes');
    if (!req.body.approve) return done('declined', 'Declined on the phone');
    if (!/^\d{5}$/.test(String(req.body.momo_pin || ''))) fail('Enter your 5-digit Mobile Money PIN');
    const t = await db.prepare("SELECT address FROM members WHERE role='Treasurer' AND active=1").get();
    if (!t) return done('failed', 'The group has no treasurer to record the payment');
    try {   // the treasurer account records what the payment gateway confirmed
      let r;
      if (p.purpose === 'contribution') {
        r = await A.contribute(t.address, { member: p.member, amount: p.amount, cycle: p.cycle });
        const c = await db.prepare('SELECT id FROM contributions WHERE tx_hash=?').get(r.tx);
        if (c) await A.confirmContribution(p.member, c.id);   // the member paid personally, so it is confirmed at once
      } else if (p.purpose === 'repayment') r = await A.repay(t.address, p.loan_id, p.amount);
      else r = await A.payPenalty(t.address, p.penalty_id);
      return done('success', null, { tx: r.tx, receipt: 'RCPT-' + String(p.id).padStart(6, '0') });
    } catch (e) { return done('failed', e.reason || e.message); }
  }));

  app.get('/api/momo', wrap(async req => {
    const all = READERS.includes(req.user.role);
    return (await db.prepare(`SELECT p.*, m.full_name FROM momo_payments p JOIN members m ON m.address=p.member ${all ? '' : 'WHERE p.member=?'} ORDER BY p.id DESC LIMIT 200`)
      .all(...(all ? [] : [req.user.address]))).map(view);
  }));
  app.get('/api/momo/:id', wrap(async req => {
    const p = await db.prepare('SELECT p.*, m.full_name FROM momo_payments p JOIN members m ON m.address=p.member WHERE p.id=?').get(+req.params.id);
    if (!p || (p.member !== req.user.address && !READERS.includes(req.user.role))) fail('Payment not found');
    return view(p);
  }));
};
