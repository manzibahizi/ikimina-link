// Business actions: personal data goes to PostgreSQL, financial truth goes to the blockchain.
// Rule: the blockchain decides first; the database is written only after the contract accepts.
const db = require('./db');
const { send, profileHash, ethers, wallets, WALLET_COUNT } = require('./chain');
const { sync } = require('./indexer');
const auth = require('./auth');
const ROLE_ID = { Member: 1, Treasurer: 2, Chairperson: 3, Secretary: 4, Auditor: 5 };
const after = async rc => { await sync(); return { tx: rc.hash, block: rc.blockNumber }; };

const saveProfile = m => db.prepare(`INSERT INTO members(address,full_name,phone,national_id,role,wallet_index) VALUES (?,?,?,?, 'Pending', ?)
  ON CONFLICT(address) DO UPDATE SET full_name=excluded.full_name, phone=excluded.phone, national_id=excluded.national_id, wallet_index=excluded.wallet_index`)
  .run(m.address.toLowerCase(), m.full_name, m.phone, m.national_id, m.wallet_index ?? null);

exports.registerMember = async (as, { full_name, phone, national_id, role = 'Member' }) => {
  phone = auth.normPhone(phone);
  if (!full_name || !phone || !national_id) throw new Error('Name, phone and national ID are required');
  if (!/^0\d{9}$/.test(phone)) throw new Error('Phone number must have 10 digits, for example 0788123456');
  if (await db.prepare('SELECT 1 FROM members WHERE phone=?').get(phone)) throw new Error('This phone number is already registered');
  const idx = (await db.prepare('SELECT COALESCE(MAX(wallet_index), -1) + 1 AS n FROM members').get()).n;
  if (idx >= WALLET_COUNT) throw new Error('This demo group is full (' + WALLET_COUNT + ' wallets used)');
  const m = { address: wallets[idx].address, full_name, phone, national_id, wallet_index: idx };
  const rc = await send(as, 'registerMember', m.address, ROLE_ID[role], profileHash(m));
  await saveProfile(m);
  const tempPin = auth.newTempPin(); await auth.setPin(m.address, tempPin, true);
  return { ...(await after(rc)), address: m.address, tempPin };
};
exports.setProfile = async (as, m) => { // used by the demo seed for officers
  m = { ...m, phone: auth.normPhone(m.phone) };
  const rc = await send(as, 'updateProfileHash', m.address, profileHash(m));
  await saveProfile(m);
  return after(rc);
};
exports.contribute = async (as, { member, amount, cycle }) => after(await send(as, 'recordContribution', member, amount, cycle));
exports.confirmContribution = async (as, id) => after(await send(as, 'confirmContribution', id));
exports.requestLoan = async (as, { amount, months }) => after(await send(as, 'requestLoan', amount, months));
exports.approveLoan = async (as, id) => after(await send(as, 'approveLoan', id));
exports.rejectLoan = async (as, id, reason) => after(await send(as, 'rejectLoan', id, reason || 'Not approved'));
exports.disburseLoan = async (as, id) => after(await send(as, 'disburseLoan', id));
exports.repay = async (as, id, amount) => after(await send(as, 'recordRepayment', id, amount));
exports.applyLateFee = async (as, id) => after(await send(as, 'applyLateFee', id));
exports.chargePenalty = async (as, { member, amount, reason }) => after(await send(as, 'chargePenalty', member, amount, reason || 'Penalty'));
exports.payPenalty = async (as, id) => after(await send(as, 'recordPenaltyPayment', id));
exports.setPayoutOrder = async (as, order) => after(await send(as, 'setPayoutOrder', order));
exports.approvePayout = async (as, cycle) => after(await send(as, 'approvePayout', cycle));
exports.recordPayout = async (as, cycle) => after(await send(as, 'recordPayout', cycle));
exports.meeting = async (as, { title, minutes }) => {
  const hash = ethers.keccak256(ethers.toUtf8Bytes(minutes));
  const r = await after(await send(as, 'recordMeeting', hash, title));
  await db.prepare('UPDATE meetings SET minutes_text=? WHERE minutes_hash=? AND minutes_text IS NULL').run(minutes, hash);
  return r;
};
exports.audit = async (as, { kind, refId, ok, note }) => after(await send(as, 'auditRecord', kind, refId, ok, note));
