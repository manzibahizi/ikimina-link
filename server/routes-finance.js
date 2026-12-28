// Penalties, late loan fees, rotating payouts (gusaranganya) and the demo time machine.
const db = require('./db'), A = require('./actions');
const { provider } = require('./chain');
module.exports = (app, { wrap, int }) => {
  app.get('/api/penalties', wrap(() => db.prepare('SELECT p.*, m.full_name FROM penalties p JOIN members m ON m.address=p.member ORDER BY p.id DESC').all()));
  app.post('/api/penalties', wrap(req => A.chargePenalty(req.user.address, { member: req.body.member, amount: int(req.body.amount, 'Amount'), reason: String(req.body.reason || '').slice(0, 200) })));
  app.post('/api/penalties/:id/pay', wrap(req => A.payPenalty(req.user.address, +req.params.id)));   // treasurer records a cash payment
  app.post('/api/loans/:id/late-fee', wrap(req => A.applyLateFee(req.user.address, +req.params.id)));

  // Rotation: who receives the pot each cycle
  app.get('/api/rotation', wrap(async () => {
    const order = await db.prepare('SELECT o.position, o.address, m.full_name FROM payout_order o JOIN members m ON m.address=o.address ORDER BY o.position').all();
    const pots = await db.prepare('SELECT cycle, SUM(amount) pot, COUNT(*) n FROM contributions GROUP BY cycle ORDER BY cycle').all();
    const paid = Object.fromEntries((await db.prepare('SELECT p.*, m.full_name FROM payouts p JOIN members m ON m.address=p.beneficiary').all()).map(p => [p.cycle, p]));
    const cycles = pots.map(c => {
      const b = order.length ? order[(c.cycle - 1) % order.length] : null, p = paid[c.cycle];
      return { cycle: c.cycle, pot: c.pot, contributions: c.n, beneficiary: b && b.address, beneficiary_name: b && b.full_name, status: p ? (p.paid ? 'Paid' : 'Approved') : 'Open', tx_hash: p && p.tx_hash };
    });
    return { order, cycles };
  }));
  app.post('/api/rotation/order', wrap(async req => {
    let addrs = req.body.order;
    if (req.body.random) {                              // fair draw among active members (Fisher-Yates with crypto randomness)
      addrs = (await db.prepare("SELECT address FROM members WHERE role='Member' AND active=1 ORDER BY wallet_index").all()).map(r => r.address);
      for (let i = addrs.length - 1; i > 0; i--) { const j = require('crypto').randomInt(0, i + 1); [addrs[i], addrs[j]] = [addrs[j], addrs[i]]; }
    }
    if (!Array.isArray(addrs) || !addrs.length) throw new Error('No members to put in the rotation');
    return A.setPayoutOrder(req.user.address, addrs);
  }));
  app.post('/api/rotation/:cycle/approve', wrap(req => A.approvePayout(req.user.address, int(req.params.cycle, 'Cycle'))));
  app.post('/api/rotation/:cycle/pay', wrap(req => A.recordPayout(req.user.address, int(req.params.cycle, 'Cycle'))));

  // Demo only: jump the blockchain clock forward so a loan becomes overdue during a presentation.
  app.post('/api/dev/advance-time', wrap(async req => {
    if (process.env.ALLOW_TIME_TRAVEL !== '1') throw new Error('Time travel is disabled on this server');
    if (req.user.role !== 'Chairperson') throw new Error('Only the chairperson can do this in the demo');
    const days = int(req.body.days, 'Days'); if (days < 1 || days > 400) throw new Error('Choose between 1 and 400 days');
    await provider.send('evm_increaseTime', [days * 86400]); await provider.send('evm_mine', []);
    return { ok: true, days };
  }));
};
