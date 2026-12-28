const express = require('express'), path = require('path');
const db = require('./db'), A = require('./actions'), verify = require('./verify'), auth = require('./auth');
const { reader, reason, provider, deployment } = require('./chain');
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'SAMEORIGIN' }); next(); });
app.get('/healthz', (req, res) => res.json({ ok: true }));
app.use(express.json({ limit: '50kb' }));

// Public-hosting safety: optional read-only mode and a per-IP limit on actions (RATE_LIMIT, default 60 per minute).
const hits = new Map();
setInterval(() => hits.clear(), 10 * 60 * 1000).unref();
const ALWAYS_OK = ['/login', '/logout', '/pin'];
app.use('/api', (req, res, next) => {
  if (req.method !== 'POST') return next();
  const now = Date.now(), a = (hits.get(req.ip) || []).filter(t => now - t < 60000);
  if (a.length >= (+process.env.RATE_LIMIT || 60)) return res.status(429).json({ error: 'Too many actions. Wait a minute and try again.' });
  a.push(now); hits.set(req.ip, a);
  if (process.env.READ_ONLY === '1' && !ALWAYS_OK.includes(req.path)) return res.status(403).json({ error: 'This public copy is read-only. Run your own copy to record transactions.' });
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

const wrap = fn => async (req, res) => {
  try { res.json(await fn(req, res)); }
  catch (e) { const status = e.status || 400; if (status >= 500) console.error('!', e); res.status(status).json({ error: reason(e) }); }
};
const int = (v, name) => { const n = Number(v); if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a whole number`); return n; };
const OFFICERS = ['Chairperson', 'Treasurer', 'Secretary', 'Auditor'];

// ---------- public: login screen needs these ----------
app.get('/api/config', wrap(async () => {
  const demo = process.env.DEMO_HINTS === '1' || (process.env.DEMO_HINTS !== '0' && process.env.SEED_DEMO !== '0');
  return { demoHints: demo, demoPin: '1234', readOnly: process.env.READ_ONLY === '1', timeTravel: process.env.ALLOW_TIME_TRAVEL === '1',
    demoAccounts: demo ? await db.prepare("SELECT full_name AS name, phone, role FROM members WHERE wallet_index IS NOT NULL AND role != 'Pending' ORDER BY wallet_index").all() : [] };
}));
app.post('/api/login', wrap(req => auth.login(req.body.phone, req.body.pin)));

// ---------- everything below needs a session ----------
app.use('/api', async (req, res, next) => {
  const h = req.get('authorization') || '', token = h.startsWith('Bearer ') ? h.slice(7) : null;
  const u = await auth.authenticate(token);
  if (!u) return res.status(401).json({ error: 'Please log in' });
  if (u.mustChange && !['/pin', '/me', '/logout'].includes(req.path)) return res.status(403).json({ error: 'Choose a new PIN first', mustChange: true });
  req.user = u; req.token = token; next();
});
app.get('/api/me', wrap(req => req.user));
app.post('/api/logout', wrap(async req => { await auth.logout(req.token); return { ok: true }; }));
app.post('/api/pin', wrap(async req => { await auth.changePin(req.user.address, req.body.old_pin, req.body.new_pin); return { ok: true }; }));

app.get('/api/state', wrap(async () => {
  const c = reader(), [name, share, bps, mult, late, pool, tc, td, tr, tp, tpay] = await Promise.all([c.groupName(), c.contributionAmount(), c.interestBps(), c.maxLoanMultiple(), c.lateFeeBps(),
    c.poolBalance(), c.totalContributions(), c.totalDisbursed(), c.totalRepaid(), c.totalPenaltiesPaid(), c.totalPayouts()]);
  const latest = await provider.getBlock('latest');
  return { groupName: name, contributionAmount: Number(share), interestBps: Number(bps), maxLoanMultiple: Number(mult), lateFeeBps: Number(late), pool: Number(pool),
    totalContributions: Number(tc), totalDisbursed: Number(td), totalRepaid: Number(tr), totalPenaltiesPaid: Number(tp), totalPayouts: Number(tpay), contract: deployment().address,
    members: (await db.prepare('SELECT COUNT(*) n FROM members WHERE active=1').get()).n, openLoans: (await db.prepare("SELECT COUNT(*) n FROM loans WHERE status IN ('Requested','Approved','Disbursed')").get()).n,
    block: latest.number, chainTime: Math.max(latest.timestamp, Math.floor(Date.now() / 1000)) };
}));
app.get('/api/members', wrap(async req => {
  const officer = OFFICERS.includes(req.user.role);
  return (await db.prepare(`SELECT m.*, COALESCE((SELECT SUM(amount) FROM contributions c WHERE c.member=m.address),0) saved FROM members m ORDER BY wallet_index NULLS FIRST, created_at`).all()).map(r => {
    const base = { address: r.address, full_name: r.full_name, role: r.role, active: r.active, saved: r.saved, chain_hash: r.chain_hash };
    // Members only see names, roles and savings. Officers also see phone and a masked national ID.
    return officer || r.address === req.user.address ? { ...base, phone: r.phone, national_id: r.national_id ? '••••••••••••' + r.national_id.slice(-4) : '' } : base;
  });
}));
app.get('/api/contributions', wrap(() => db.prepare('SELECT c.*, m.full_name FROM contributions c JOIN members m ON m.address=c.member ORDER BY c.id DESC').all()));
app.get('/api/loans', wrap(() => db.prepare('SELECT l.*, m.full_name FROM loans l JOIN members m ON m.address=l.borrower ORDER BY l.id DESC').all()));
app.get('/api/repayments', wrap(() => db.prepare('SELECT * FROM repayments ORDER BY id DESC').all()));
app.get('/api/meetings', wrap(() => db.prepare('SELECT * FROM meetings ORDER BY id DESC').all()));
app.get('/api/audit', wrap(() => db.prepare('SELECT a.*, m.full_name FROM audit_flags a LEFT JOIN members m ON m.address=a.auditor ORDER BY a.id DESC').all()));
app.get('/api/events', wrap(() => db.prepare('SELECT * FROM chain_events ORDER BY block DESC, log_index DESC LIMIT 40').all()));
app.get('/api/verify', wrap(() => verify()));

app.post('/api/members', wrap(req => A.registerMember(req.user.address, req.body)));
app.post('/api/contributions', wrap(req => A.contribute(req.user.address, { member: req.body.member, amount: int(req.body.amount, 'Amount'), cycle: int(req.body.cycle, 'Cycle') })));
app.post('/api/contributions/:id/confirm', wrap(req => A.confirmContribution(req.user.address, +req.params.id)));
app.post('/api/loans', wrap(req => A.requestLoan(req.user.address, { amount: int(req.body.amount, 'Amount'), months: int(req.body.months, 'Months') })));
app.post('/api/loans/:id/approve', wrap(req => A.approveLoan(req.user.address, +req.params.id)));
app.post('/api/loans/:id/reject', wrap(req => A.rejectLoan(req.user.address, +req.params.id, req.body.reason)));
app.post('/api/loans/:id/disburse', wrap(req => A.disburseLoan(req.user.address, +req.params.id)));
app.post('/api/loans/:id/repay', wrap(req => A.repay(req.user.address, +req.params.id, int(req.body.amount, 'Amount'))));
app.post('/api/meetings', wrap(req => A.meeting(req.user.address, req.body)));
app.post('/api/audit', wrap(async req => {          // auditor runs a full check and anchors the result on-chain
  const v = await verify();
  const r = await A.audit(req.user.address, { kind: 'FULL_LEDGER_CHECK', refId: 0, ok: v.ok, note: v.ok ? 'Database matches blockchain' : v.issues.length + ' discrepancies: ' + v.issues[0].detail });
  return { ...r, report: v };
}));

// feature routers (each file adds routes behind the same login)
for (const f of ['routes-finance', 'routes-momo', 'routes-reports']) { try { require.resolve('./' + f); } catch (e) { continue; } require('./' + f)(app, { wrap, int, OFFICERS }); }

app.use('/api', (req, res) => res.status(404).json({ error: 'Unknown API route' }));
app.use((err, req, res, next) => res.status(err.status || 400).json({ error: err.type === 'entity.parse.failed' ? 'Invalid request body' : (err.message || 'Request failed') }));
module.exports = app;
