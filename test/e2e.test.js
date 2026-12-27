// Run while the app is up:  npm test
const B = process.env.BASE || 'http://localhost:3000/api';
const get = async p => (await fetch(B + '/' + p)).json();
const post = async (p, body) => { const r = await fetch(B + '/' + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { ok: r.ok, ...(await r.json()) }; };
let pass = 0, fail = 0;
const t = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + extra)); };
(async () => {
  const P = await get('people'); const [chair, treas, sec, aud, m1, m2, m3, m4, m5, free] = P.map(p => p.address);
  t('Ledger matches blockchain at start', (await get('verify')).ok);
  let r = await post('loans/1/approve', { as: m1 }); t('Member cannot approve loans', !r.ok && /Role not permitted/.test(r.error), r.error);
  r = await post('contributions', { as: m1, member: m1, amount: 5000, cycle: 9 }); t('Member cannot record contributions', !r.ok && /Role not permitted/.test(r.error), r.error);
  r = await post('loans', { as: m5, amount: 1000000, months: 3 }); t('Loan above 3x savings is refused', !r.ok && /Above savings limit/.test(r.error), r.error);
  r = await post('contributions/1/confirm', { as: m1 }); t('Member cannot confirm someone else\'s contribution', !r.ok && /Not your contribution/.test(r.error), r.error);
  r = await post('loans/1/approve', { as: chair }); t('Chairperson approves loan', r.ok, r.error);
  r = await post('loans/1/disburse', { as: treas }); t('Treasurer records payout', r.ok, r.error);
  r = await post('loans/1/repay', { as: treas, amount: 99999999 }); t('Over-repayment refused', !r.ok && /Exceeds amount due/.test(r.error), r.error);
  r = await post('loans/1/repay', { as: treas, amount: 21000 }); t('Full repayment accepted (20,000 + 5% interest)', r.ok, r.error);
  const loans = await get('loans'); t('Loan marked Repaid in database', loans.find(l => l.id === 1).status === 'Repaid');
  r = await post('members', { as: sec, address: free, full_name: 'Test Member', phone: '0788999999', national_id: '1199999999999999', role: 'Member' }); t('Secretary registers a new member', r.ok, r.error);
  r = await post('members', { as: m1, address: free, full_name: 'X', phone: '1', national_id: '1' }); t('Member cannot register members', !r.ok);
  t('Ledger still matches after new activity', (await get('verify')).ok);
  const st = await get('state'); t('Pool = contributions + repaid - disbursed', st.pool === st.totalContributions + st.totalRepaid - st.totalDisbursed);
  r = await post('audit', { as: aud }); t('Auditor result recorded on-chain', r.ok && r.report.ok, r.error);
  r = await post('audit', { as: m2 }); t('Non-auditor cannot record audit', !r.ok);
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
