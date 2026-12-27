// Smart-contract unit tests on a private in-memory chain (no server needed):  node test/contract.test.js
const ganache = require('ganache'), { ethers } = require('ethers'), art = require('../build/IkiminaLink.json');
let pass = 0, fail = 0;
const ok = (n, c, x = '') => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + x)); };
let C; // dry-run a call and check the contract's revert message
const rv = async (signer, m, args, re) => { try { await C.connect(signer)[m].staticCall(...args); return false; } catch (e) { return re.test((e.reason || (e.revert && e.revert.args && e.revert.args[0]) || e.message) + ''); } };
(async () => {
  const gp = ganache.provider({ wallet: { deterministic: true }, logging: { quiet: true } });
  const provider = new ethers.BrowserProvider(gp, undefined, { cacheTimeout: -1 });
  const sg = async i => new ethers.NonceManager(await provider.getSigner(i));
  const [chairS, treasS, secS, audS, m1S, m2S, m3S] = await Promise.all([0, 1, 2, 3, 4, 5, 6].map(sg));
  const A = await Promise.all([chairS, treasS, secS, audS, m1S, m2S, m3S].map(s => s.getAddress()));
  const F = new ethers.ContractFactory(art.abi, art.bytecode, chairS);
  const c = await F.deploy('Test group', 5000, 500, 3, 200); await c.waitForDeployment(); C = c;
  const as = s => c.connect(s); const w = async t => (await t).wait();
  await w(as(chairS).registerMember(A[1], 2, ethers.ZeroHash)); await w(as(chairS).registerMember(A[2], 4, ethers.ZeroHash));
  for (const a of [A[4], A[5], A[6]]) await w(as(secS).registerMember(a, 1, ethers.ZeroHash));
  for (const cyc of [1, 2]) for (const a of [A[4], A[5], A[6]]) await w(as(treasS).recordContribution(a, 5000, cyc));
  ok('cycle totals tracked', Number(await c.cycleTotal(1)) === 15000);

  // --- penalties
  await w(as(chairS).chargePenalty(A[4], 1000, 'Late to meeting'));
  ok('only chairperson charges penalties', await rv(treasS, 'chargePenalty', [A[4], 1, 'x'], /Role not permitted/));
  const before = await c.poolBalance(); await w(as(treasS).recordPenaltyPayment(0));
  ok('paid penalty increases the fund', Number(await c.poolBalance()) === Number(before) + 1000);
  ok('penalty cannot be paid twice', await rv(treasS, 'recordPenaltyPayment', [0], /Already paid/));

  // --- late fees
  await w(as(m1S).requestLoan(20000, 1)); await w(as(chairS).approveLoan(0)); await w(as(treasS).disburseLoan(0));
  ok('no late fee before due date', await rv(chairS, 'applyLateFee', [0], /not overdue/));
  await gp.send('evm_increaseTime', [40 * 86400]); await gp.send('evm_mine', []);
  await w(as(chairS).applyLateFee(0));
  const l = await c.loans(0); ok('late fee = 2% of principal added to amount due', Number(l.totalDue) === 20000 + 1000 + 400, String(l.totalDue));
  ok('second fee blocked inside 30 days', await rv(chairS, 'applyLateFee', [0], /already applied/));
  await gp.send('evm_increaseTime', [31 * 86400]); await gp.send('evm_mine', []);
  await w(as(chairS).applyLateFee(0)); ok('fee applies again after 30 more days', Number((await c.loans(0)).totalDue) === 21800);

  // --- rotation (the loan took money out, so members save one more cycle first)
  ok('payout needs a rotation order', await rv(chairS, 'approvePayout', [1], /No rotation order/));
  for (const a of [A[4], A[5], A[6]]) await w(as(treasS).recordContribution(a, 5000, 3));
  await w(as(chairS).setPayoutOrder([A[5], A[6], A[4]]));
  await w(as(chairS).approvePayout(1));
  ok('beneficiary of cycle 1 is first in order', (await c.beneficiaryOf(1)) === A[5]);
  ok('cycles wrap around the order', (await c.beneficiaryOf(4)) === A[5]);
  ok('treasurer cannot approve payouts', await rv(treasS, 'approvePayout', [2], /Role not permitted/));
  await w(as(treasS).recordPayout(1));
  const p = await c.payouts(1); ok('payout = whole cycle pot, marked paid', Number(p.amount) === 15000 && p.paid);
  ok('payout cannot repeat', await rv(treasS, 'recordPayout', [1], /Not approved or already paid/));
  ok('order locked once rotation started', await rv(chairS, 'setPayoutOrder', [[A[4]]], /already started/));
  ok('fund reduced by payout', Number(await c.totalPayouts()) === 15000);
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
