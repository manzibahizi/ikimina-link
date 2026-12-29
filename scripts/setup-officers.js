// Creates the four real officers. Run ONCE, in a second terminal, while the app is running.
const readline = require('readline/promises');
const A = require('../server/actions'), auth = require('../server/auth'), db = require('../server/db');
const { wallets } = require('../server/chain');

async function main() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    if (await db.prepare('SELECT 1 FROM users LIMIT 1').get()) throw new Error('Accounts already exist. Nothing was changed.');
    const officers = [], phones = new Set();
    for (const [i, role] of ['Chairperson', 'Treasurer', 'Secretary', 'Auditor'].entries()) {
      console.log(`\n${role}`);
      const full_name = (await rl.question('  Full name: ')).trim();
      const phone = auth.normPhone(await rl.question('  Phone (10 digits): '));
      const national_id = (await rl.question('  National ID: ')).trim();
      if (!full_name || !national_id || !/^0\d{9}$/.test(phone)) throw new Error('Name, 10-digit phone and national ID are required. Run the script again.');
      if (phones.has(phone)) throw new Error('Each officer needs a different phone number. Run the script again.');
      phones.add(phone);
      officers.push({ role, full_name, phone, national_id, address: wallets[i].address, wallet_index: i });
    }
    if ((await rl.question('\nSave these four officers? (yes/no): ')).trim().toLowerCase() !== 'yes') return console.log('Nothing saved.');
    const pins = [];
    for (const o of officers) {
      await A.setProfile(wallets[0].address, o);
      const pin = auth.newTempPin();
      await auth.setPin(o.address, pin, true);
      pins.push({ role: o.role, phone: o.phone, temporaryPIN: pin });
    }
    console.table(pins);
    console.log('Write these down now. Each person chooses a new PIN at first login.');
  } finally { rl.close(); }
}
main().catch(e => { console.error('Setup failed:', e.message); process.exitCode = 1; }).finally(() => db.close());
