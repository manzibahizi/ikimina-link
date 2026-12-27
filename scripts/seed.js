// Demo data: officers + members + contributions + loans (all through the real contract).
const A = require('../server/actions'), { wallets } = require('../server/chain'), { sync } = require('../server/indexer');
async function seed() {
  const [chair, treas, sec, aud, ...mem] = wallets;
  await sync();
  const P = (w, full_name, phone, national_id, role) => ({ address: w.address, full_name, phone, national_id, role });
  const officers = [P(chair, 'Mukamana Josephine', '0788100001', '1198070012345678', 'Chairperson'), P(treas, 'Habimana Eric', '0788100002', '1199080023456789', 'Treasurer'),
    P(sec, 'Uwase Diane', '0788100003', '1199570034567890', 'Secretary'), P(aud, 'Nkurunziza Patrick', '0788100004', '1198580045678901', 'Auditor')];
  for (const o of officers) await A.setProfile(chair.address, o);
  const people = [['Ingabire Claudine', '0788200001', '1199270056789012'], ['Niyonzima Jean Claude', '0788200002', '1198870067890123'],
    ['Mukeshimana Alice', '0788200003', '1199470078901234'], ['Bizimana Olivier', '0788200004', '1198370089012345'], ['Uwimana Grace', '0788200005', '1199670090123456']];
  for (let i = 0; i < people.length; i++) await A.registerMember(sec.address, { address: mem[i].address, full_name: people[i][0], phone: people[i][1], national_id: people[i][2], role: 'Member' });
  for (let cycle = 1; cycle <= 3; cycle++) for (let i = 0; i < 4; i++) {
    await A.contribute(treas.address, { member: mem[i].address, amount: 5000, cycle });
    if (cycle < 3) await A.confirmContribution(mem[i].address, (cycle - 1) * 4 + i);
  }
  await A.contribute(treas.address, { member: mem[4].address, amount: 10000, cycle: 3 });
  // Loan 0: fully walked through; Loan 1: waiting for chairperson
  await A.requestLoan(mem[0].address, { amount: 30000, months: 3 });
  await A.approveLoan(chair.address, 0); await A.disburseLoan(treas.address, 0); await A.repay(treas.address, 0, 15000);
  await A.requestLoan(mem[1].address, { amount: 20000, months: 2 });
  await A.meeting(sec.address, { title: 'December general meeting', minutes: 'Attendance 9/10. Agreed: share stays at 5,000 RWF. Loan 0 approved. Next meeting 18 Jan.' });
  await sync();
}
module.exports = { seed };
if (require.main === module) seed().then(() => console.log('Seeded demo group. Wallets: chair=0 treasurer=1 secretary=2 auditor=3 members=4..8'))
  .catch(e => { console.error('Seed failed:', e.reason || e.message); process.exit(1); });
