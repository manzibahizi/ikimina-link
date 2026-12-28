// Demo group: officers + members + contributions + loans + penalties + rotation (all through the real contract).
// Everybody gets the demo PIN 1234. Change it, or start with SEED_DEMO=0, before real use.
const A = require('../server/actions'), auth = require('../server/auth'), { wallets } = require('../server/chain'), { sync } = require('../server/indexer');
async function seed() {
  const [chair, treas, sec, aud] = wallets;
  await sync();
  const officers = [[chair, 'Mukamana Josephine', '0788100001', '1198070012345678', 'Chairperson'], [treas, 'Habimana Eric', '0788100002', '1199080023456789', 'Treasurer'],
    [sec, 'Uwase Diane', '0788100003', '1199570034567890', 'Secretary'], [aud, 'Nkurunziza Patrick', '0788100004', '1198580045678901', 'Auditor']];
  for (const [i, [w, full_name, phone, national_id, role]] of officers.entries()) {
    await A.setProfile(chair.address, { address: w.address, full_name, phone, national_id, role, wallet_index: i });
    await auth.setPin(w.address, '1234', false);
  }
  const people = [['Ingabire Claudine', '0788200001', '1199270056789012'], ['Niyonzima Jean Claude', '0788200002', '1198870067890123'],
    ['Mukeshimana Alice', '0788200003', '1199470078901234'], ['Bizimana Olivier', '0788200004', '1198370089012345'], ['Uwimana Grace', '0788200005', '1199670090123456']];
  const mem = [];
  for (const [full_name, phone, national_id] of people) {
    const r = await A.registerMember(sec.address, { full_name, phone, national_id });
    await auth.setPin(r.address, '1234', false); mem.push({ address: r.address });
  }
  for (let cycle = 1; cycle <= 3; cycle++) for (let i = 0; i < 4; i++) {
    await A.contribute(treas.address, { member: mem[i].address, amount: 5000, cycle });
    if (cycle < 3) await A.confirmContribution(mem[i].address, (cycle - 1) * 4 + i);
  }
  await A.contribute(treas.address, { member: mem[4].address, amount: 10000, cycle: 3 });
  // Loan 0: fully walked through; Loan 1: waiting for the chairperson
  await A.requestLoan(mem[0].address, { amount: 30000, months: 3 });
  await A.approveLoan(chair.address, 0); await A.disburseLoan(treas.address, 0); await A.repay(treas.address, 0, 15000);
  await A.requestLoan(mem[1].address, { amount: 20000, months: 2 });
  // Penalties: one paid, one still due
  await A.chargePenalty(chair.address, { member: mem[2].address, amount: 1000, reason: 'Late to the November meeting' });
  await A.payPenalty(treas.address, 0);
  await A.chargePenalty(chair.address, { member: mem[3].address, amount: 2000, reason: 'Absent from the December meeting' });
  // Rotation (gusaranganya): cycle 1 pot goes to the first member in the order
  await A.setPayoutOrder(chair.address, mem.map(m => m.address));
  await A.approvePayout(chair.address, 1); await A.recordPayout(treas.address, 1);
  await A.meeting(sec.address, { title: 'December general meeting', minutes: 'Attendance 9/10. Agreed: share stays at 5,000 RWF. Loan 0 approved. Next meeting 18 Jan.' });
  await sync();
}
module.exports = { seed };
if (require.main === module) seed().then(() => console.log('Seeded demo group (PIN 1234 for everyone).'))
  .catch(e => { console.error('Seed failed:', e.reason || e.message); process.exit(1); });
