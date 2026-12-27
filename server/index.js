const express = require('express'), path = require('path');
const db = require('./db'), A = require('./actions'), verify = require('./verify');
const { reader, wallets, reason, ROLES } = require('./chain');
const { sync } = require('./indexer');
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'SAMEORIGIN' }); next(); });
app.get('/healthz', (req, res) => res.json({ ok: true }));
app.use(express.json({ limit: '50kb' }));
// Public-hosting safety: optional read-only mode and a per-IP limit on actions (60 per minute).
const hits = new Map();
setInterval(() => hits.clear(), 10 * 60 * 1000).unref();
app.use('/api', (req, res, next) => {
  if (req.method !== 'POST') return next();
  if (process.env.READ_ONLY === '1') return res.status(403).json({ error: 'This public copy is read-only. Run your own copy to record transactions.' });
  const now = Date.now(), a = (hits.get(req.ip) || []).filter(t => now - t < 60000);
  if (a.length >= 60) return res.status(429).json({ error: 'Too many actions. Wait a minute and try again.' });
  a.push(now); hits.set(req.ip, a); next();
});
app.use(express.static(path.join(__dirname, 'public')));
const wrap = fn => async (req, res) => { try { res.json(await fn(req, res)); } catch (e) { console.error('!', reason(e)); res.status(400).json({ error: reason(e) }); } };
const mask = r => ({ ...r, national_id: r.national_id ? '••••••••••••' + r.national_id.slice(-4) : '' });

app.get('/api/people', wrap(async () => {
  const rows = db.prepare('SELECT * FROM members').all(); const by = Object.fromEntries(rows.map(r => [r.address, r]));
  return wallets.map((w, i) => ({ index: i, address: w.address, name: (by[w.address.toLowerCase()] || {}).full_name || `Wallet ${i} (unregistered)`, role: (by[w.address.toLowerCase()] || {}).role || 'None' }));
}));
app.get('/api/state', wrap(async () => {
  const c = reader(), [name, share, bps, mult, pool, tc, td, tr] = await Promise.all([c.groupName(), c.contributionAmount(), c.interestBps(), c.maxLoanMultiple(), c.poolBalance(), c.totalContributions(), c.totalDisbursed(), c.totalRepaid()]);
  return { groupName: name, contributionAmount: Number(share), interestBps: Number(bps), maxLoanMultiple: Number(mult), pool: Number(pool), totalContributions: Number(tc), totalDisbursed: Number(td), totalRepaid: Number(tr), contract: require('./chain').deployment().address,
    members: db.prepare("SELECT COUNT(*) n FROM members WHERE active=1").get().n, openLoans: db.prepare("SELECT COUNT(*) n FROM loans WHERE status IN ('Requested','Approved','Disbursed')").get().n, block: Number(await require('./chain').provider.getBlockNumber()) };
}));
app.get('/api/members', wrap(() => db.prepare(`SELECT m.*, COALESCE((SELECT SUM(amount) FROM contributions c WHERE c.member=m.address),0) saved FROM members m ORDER BY created_at, address`).all().map(mask)));
app.get('/api/contributions', wrap(() => db.prepare('SELECT c.*, m.full_name FROM contributions c JOIN members m ON m.address=c.member ORDER BY c.id DESC').all()));
app.get('/api/loans', wrap(() => db.prepare('SELECT l.*, m.full_name FROM loans l JOIN members m ON m.address=l.borrower ORDER BY l.id DESC').all()));
app.get('/api/repayments', wrap(() => db.prepare('SELECT * FROM repayments ORDER BY id DESC').all()));
app.get('/api/meetings', wrap(() => db.prepare('SELECT * FROM meetings ORDER BY id DESC').all()));
app.get('/api/audit', wrap(() => db.prepare('SELECT a.*, m.full_name FROM audit_flags a LEFT JOIN members m ON m.address=a.auditor ORDER BY a.id DESC').all()));
app.get('/api/events', wrap(() => db.prepare('SELECT * FROM chain_events ORDER BY block DESC, log_index DESC LIMIT 40').all()));
app.get('/api/verify', wrap(() => verify()));

app.post('/api/members', wrap(req => A.registerMember(req.body.as, req.body)));
app.post('/api/contributions', wrap(req => A.contribute(req.body.as, req.body)));
app.post('/api/contributions/:id/confirm', wrap(req => A.confirmContribution(req.body.as, +req.params.id)));
app.post('/api/loans', wrap(req => A.requestLoan(req.body.as, req.body)));
app.post('/api/loans/:id/approve', wrap(req => A.approveLoan(req.body.as, +req.params.id)));
app.post('/api/loans/:id/reject', wrap(req => A.rejectLoan(req.body.as, +req.params.id, req.body.reason)));
app.post('/api/loans/:id/disburse', wrap(req => A.disburseLoan(req.body.as, +req.params.id)));
app.post('/api/loans/:id/repay', wrap(req => A.repay(req.body.as, +req.params.id, req.body.amount)));
app.post('/api/meetings', wrap(req => A.meeting(req.body.as, req.body)));
app.post('/api/audit', wrap(async req => {          // auditor runs a full check and anchors the result on-chain
  const v = await verify();
  const r = await A.audit(req.body.as, { kind: 'FULL_LEDGER_CHECK', refId: 0, ok: v.ok, note: v.ok ? 'Database matches blockchain' : v.issues.length + ' discrepancies: ' + v.issues[0].detail });
  return { ...r, report: v };
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Unknown API route' }));
app.use((err, req, res, next) => res.status(err.status || 400).json({ error: err.type === 'entity.parse.failed' ? 'Invalid request body' : (err.message || 'Request failed') }));
module.exports = app;
