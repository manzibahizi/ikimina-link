// End-to-end tests against a running app (start it with RATE_LIMIT=1000):  npm test   (BASE=http://localhost:3100/api to change the address)
const B = process.env.BASE || 'http://localhost:3000/api';
const call = async (method, p, body, token) => { const r = await fetch(B + '/' + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); return { ok: r.ok, status: r.status, ...(Array.isArray(j) ? { data: j } : j) }; };
const get = (p, tok) => call('GET', p, null, tok), post = (p, body, tok) => call('POST', p, body, tok);
let pass = 0, fail = 0;
const t = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(extra))); };
const login = async (phone, pin = '1234') => (await post('login', { phone, pin })).token;
(async () => {
  // ---- access control
  t('API needs a login', (await get('state')).status === 401);
  t('Wrong PIN refused', (await post('login', { phone: '0788100001', pin: '9999' })).status === 401);
  const [chair, treas, sec, aud, m1, m2, m3, m4, m5] = await Promise.all(['0788100001', '0788100002', '0788100003', '0788100004', '0788200001', '0788200002', '0788200003', '0788200004', '0788200005'].map(p => login(p)));
  t('All demo accounts can log in', [chair, treas, sec, aud, m1, m2, m3, m4, m5].every(Boolean));
  t('Phone formats are equivalent (+250 788 100 001)', !!(await login('+250 788 100 001')));
  const A = Object.fromEntries((await get('members', chair)).data.map(m => [m.full_name, m.address]));
  const [a1, a2, a3, a4, a5] = ['Ingabire Claudine', 'Niyonzima Jean Claude', 'Mukeshimana Alice', 'Bizimana Olivier', 'Uwimana Grace'].map(n => A[n]);
  const mm = (await get('members', m1)).data;
  t('Members cannot see other people\'s phone numbers', mm.find(x => x.address === a2).phone === undefined && mm.find(x => x.address === a1).phone === '0788200001');
  t('Officers see phone numbers and masked IDs', (await get('members', treas)).data.every(x => x.phone) && !(await get('members', sec)).data[0].national_id.includes('1198'));
  t('Ledger matches blockchain at start', (await get('verify', m1)).ok);

  // ---- contract rules
  let r = await post('loans/1/approve', {}, m1); t('Member cannot approve loans', !r.ok && /Role not permitted/.test(r.error), r);
  r = await post('contributions', { member: a1, amount: 5000, cycle: 9 }, m1); t('Member cannot record contributions', !r.ok && /Role not permitted/.test(r.error), r);
  r = await post('loans', { amount: 1000000, months: 3 }, m5); t('Loan above 3x savings refused', !r.ok && /Above savings limit/.test(r.error), r);
  r = await post('contributions/1/confirm', {}, m1); t('Cannot confirm someone else\'s contribution', !r.ok && /Not your contribution/.test(r.error), r);

  // ---- loan, late fee, repayment
  r = await post('loans/1/approve', {}, chair); t('Chairperson approves loan', r.ok, r);
  r = await post('loans/1/disburse', {}, treas); t('Treasurer records payout', r.ok, r);
  r = await post('loans/1/late-fee', {}, chair); t('No late fee before the due date', !r.ok && /not overdue/.test(r.error), r);
  r = await post('dev/advance-time', { days: 70 }, m1); t('Only the chairperson can move the demo clock', !r.ok);
  r = await post('dev/advance-time', { days: 70 }, chair); t('Demo clock moves forward 70 days', r.ok, r);
  r = await post('loans/1/late-fee', {}, treas); t('Treasurer cannot add late fees', !r.ok && /Role not permitted/.test(r.error), r);
  r = await post('loans/1/late-fee', {}, chair); t('Chairperson adds 2% late fee', r.ok, r);
  const L = (await get('loans', m1)).data.find(l => l.id === 1); t('Amount due = 20,000 + 5% + 2% late fee = 21,400', L.total_due === 21400 && L.late_fees === 400, L);
  r = await post('loans/1/repay', { amount: 99999999 }, treas); t('Over-repayment refused', !r.ok && /Exceeds amount due/.test(r.error), r);
  r = await post('loans/1/repay', { amount: 21400 }, treas); t('Full repayment accepted', r.ok, r);
  t('Loan marked Repaid', (await get('loans', m1)).data.find(l => l.id === 1).status === 'Repaid');

  // ---- penalties
  r = await post('penalties', { member: a4, amount: 3000, reason: 'Missed contribution' }, treas); t('Treasurer cannot charge penalties', !r.ok && /Role not permitted/.test(r.error), r);
  r = await post('penalties', { member: a4, amount: 3000, reason: 'Missed contribution' }, chair); t('Chairperson charges a penalty', r.ok, r);
  const pen = (await get('penalties', m4)).data[0]; t('Penalty visible to the member, unpaid', pen.amount === 3000 && !pen.paid, pen);
  r = await post(`penalties/${pen.id}/pay`, {}, treas); t('Treasurer records penalty payment', r.ok, r);
  r = await post(`penalties/${pen.id}/pay`, {}, treas); t('Penalty cannot be paid twice', !r.ok && /Already paid/.test(r.error), r);

  // ---- rotation
  let rot = (await get('rotation', m1)).data || (await get('rotation', m1));
  rot = await get('rotation', m1);
  const c2 = rot.cycles.find(c => c.cycle === 2); t('Rotation shows cycle 2 pot of 20,000 for the 2nd member', c2.pot === 20000 && c2.beneficiary_name === 'Niyonzima Jean Claude' && c2.status === 'Open', c2);
  r = await post('rotation/2/approve', {}, treas); t('Treasurer cannot approve payouts', !r.ok && /Role not permitted/.test(r.error), r);
  r = await post('rotation/2/pay', {}, treas); t('Payout needs approval first', !r.ok && /Not approved/.test(r.error), r);
  r = await post('rotation/2/approve', {}, chair); t('Chairperson approves payout', r.ok, r);
  r = await post('rotation/2/pay', {}, treas); t('Treasurer records payout to the beneficiary', r.ok, r);
  t('Cycle 2 shows as Paid', (await get('rotation', m1)).cycles.find(c => c.cycle === 2).status === 'Paid');
  r = await post('rotation/order', { random: true }, chair); t('Rotation order locked after payouts begin', !r.ok && /already started/.test(r.error), r);

  // ---- registration, temporary PIN, change PIN
  r = await post('members', { full_name: 'X', phone: '0788300001', national_id: '1' }, m1); t('Member cannot register members', !r.ok && /Only secretary/.test(r.error), r);
  t('Failed registration leaves no trace', !(await get('members', chair)).data.some(m => m.full_name === 'X'));
  r = await post('members', { full_name: 'Test Member', phone: '+250 788 300 002', national_id: '1199999999999999' }, sec); t('Secretary registers member and gets a temporary PIN', r.ok && /^\d{6}$/.test(r.tempPin), r);
  const temp = r.tempPin;
  r = await post('members', { full_name: 'Dup', phone: '0788300002', national_id: '1' }, sec); t('Duplicate phone number refused', !r.ok && /already registered/.test(r.error), r);
  let nl = await post('login', { phone: '0788300002', pin: temp }); t('New member logs in with the temporary PIN', nl.ok && nl.mustChange, nl);
  t('Must choose a new PIN before using the app', (await get('state', nl.token)).status === 403);
  r = await post('pin', { old_pin: temp, new_pin: temp }, nl.token); t('New PIN must differ', !r.ok);
  r = await post('pin', { old_pin: temp, new_pin: '4821' }, nl.token); t('PIN changed', r.ok, r);
  t('App works after PIN change', (await get('state', nl.token)).ok);
  t('Old PIN no longer works', (await post('login', { phone: '0788300002', pin: temp })).status === 401);
  for (let i = 0; i < 5; i++) await post('login', { phone: '0788300002', pin: '0000' });
  t('Account locks after 5 wrong PINs', (await post('login', { phone: '0788300002', pin: '4821' })).status === 429);
  t('Logout ends the session', (await post('logout', {}, m2)).ok && (await get('state', m2)).status === 401);

  // ---- Mobile Money simulation
  const a5loans = (await get('loans', m5)).data;
  r = await post('momo/request', { purpose: 'contribution', amount: 5000, cycle: 4 }, m5); t('MoMo contribution request is created pending', r.ok && r.status === 'pending' && r.simulated, r);
  const mid = r.id;
  r = await post('momo/request', { purpose: 'contribution', amount: 5000, cycle: 4 }, m5); t('Cannot create a duplicate pending request', !r.ok && /already have a pending/.test(r.error), r);
  r = await post(`momo/${mid}/respond`, { approve: true, momo_pin: '12' }, m5); t('MoMo PIN must be 5 digits', !r.ok, r);
  r = await post(`momo/${mid}/respond`, { approve: true, momo_pin: '12345' }, m4); t('Another member cannot approve my payment', !r.ok, r);
  const before = (await get('state', m5)).totalContributions;
  r = await post(`momo/${mid}/respond`, { approve: true, momo_pin: '12345' }, m5); t('Approved MoMo payment succeeds with a receipt number', r.ok && r.status === 'success' && /^RCPT-\d{6}$/.test(r.receipt_no), r);
  t('Payment appears on the blockchain totals', (await get('state', m5)).totalContributions === before + 5000);
  const lastC = (await get('contributions', m5)).data[0]; t('Contribution recorded, already confirmed by the member', lastC.amount === 5000 && lastC.cycle === 4 && lastC.confirmed === 1 && lastC.tx_hash === r.tx_hash, lastC);
  r = await post(`momo/${mid}/respond`, { approve: true, momo_pin: '12345' }, m5); t('A payment cannot be approved twice', !r.ok, r);
  r = await post('momo/request', { purpose: 'penalty', penalty_id: 1 }, m1); t('Cannot pay someone else\'s penalty', !r.ok && /not your/.test(r.error), r);
  const pend = (await get('penalties', m4)).data.find(x => x.member === a4 && !x.paid);
  r = await post('momo/request', { purpose: 'penalty', penalty_id: pend.id }, m4); const pid = r.id; t('Penalty MoMo request uses the exact penalty amount', r.ok && r.amount === pend.amount, r);
  r = await post(`momo/${pid}/respond`, { approve: false }, m4); t('Member can decline on the phone', r.ok && r.status === 'declined', r);
  r = await post('momo/request', { purpose: 'penalty', penalty_id: pend.id }, m4); r = await post(`momo/${r.id}/respond`, { approve: true, momo_pin: '54321' }, m4);
  t('Penalty paid through MoMo is marked paid on-chain', r.status === 'success' && (await get('penalties', m4)).data.find(x => x.id === pend.id).paid === 1, r);
  r = await post('momo/request', { purpose: 'repayment', loan_id: 0, amount: 1000 }, m1); const lr = r;
  r = await post(`momo/${lr.id}/respond`, { approve: true, momo_pin: '11111' }, m1); t('Loan repayment through MoMo reduces the balance', r.status === 'success' && (await get('loans', m1)).data.find(l => l.id === 0).repaid === 16000, r);
  r = await post('momo/request', { purpose: 'repayment', loan_id: 0, amount: 99999999 }, m1); t('Cannot overpay a loan via MoMo', !r.ok, r);
  t('Members see only their own MoMo payments', (await get('momo', m5)).data.every(x => x.member === a5) && (await get('momo', treas)).data.length >= 4);

  // ---- reports
  const dl = async (p, tok) => { const r = await fetch(B + '/' + p, { headers: { authorization: 'Bearer ' + tok } }); const b = Buffer.from(await r.arrayBuffer()); return { status: r.status, type: r.headers.get('content-type'), b }; };
  let d = await dl('reports/statement.pdf', m1); t('Member downloads own statement PDF', d.status === 200 && d.b.slice(0, 4).toString() === '%PDF' && d.b.length > 2000, d.status);
  d = await dl('reports/statement.pdf?member=' + a2, m1); t('Member cannot download another member\'s statement', d.status === 403);
  d = await dl('reports/summary.pdf', m1); t('Member cannot download the group summary', d.status === 403);
  d = await dl('reports/summary.pdf', treas); t('Treasurer downloads group summary PDF', d.status === 200 && d.b.slice(0, 4).toString() === '%PDF');
  d = await dl('reports/ledger.xlsx', aud); t('Auditor downloads Excel ledger (valid .xlsx)', d.status === 200 && d.b.slice(0, 2).toString() === 'PK' && d.b.length > 4000, d.status);
  d = await dl('reports/ledger.xlsx', m1); t('Member cannot download the ledger workbook', d.status === 403);
  d = await dl(`momo/${mid}/receipt.pdf`, m5); t('Member downloads own MoMo receipt PDF', d.status === 200 && d.b.slice(0, 4).toString() === '%PDF');
  d = await dl(`momo/${mid}/receipt.pdf`, m4); t('Another member cannot download my receipt', d.status !== 200);

  // ---- integrity and audit
  t('Ledger still matches after all activity', (await get('verify', m1)).ok);
  const st = (await get('state', m1)); t('Fund = contributions + repaid + penalties - loans - payouts', st.pool === st.totalContributions + st.totalRepaid + st.totalPenaltiesPaid - st.totalDisbursed - st.totalPayouts, st);
  r = await post('audit', {}, aud); t('Auditor result recorded on-chain', r.ok && r.report.ok, r);
  r = await post('audit', {}, m3); t('Non-auditor cannot record audit', !r.ok);
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
