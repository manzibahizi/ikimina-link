// Business actions: write personal data to SQLite, financial truth to the blockchain.
const db = require('./db');
const { send, profileHash, ethers, wallets } = require('./chain');
const { sync } = require('./indexer');
const ROLE_ID = { Member: 1, Treasurer: 2, Chairperson: 3, Secretary: 4, Auditor: 5 };
const after = async rc => { await sync(); return { tx: rc.hash, block: rc.blockNumber }; };

const saveProfile = m => db.prepare(`INSERT INTO members(address,full_name,phone,national_id,role) VALUES (?,?,?,?, 'Pending')
  ON CONFLICT(address) DO UPDATE SET full_name=excluded.full_name, phone=excluded.phone, national_id=excluded.national_id`)
  .run(m.address.toLowerCase(), m.full_name, m.phone, m.national_id);

// The blockchain decides first. Personal data is written to the database ONLY after the contract accepts the action.
exports.registerMember = async (as, { address, full_name, phone, national_id, role = 'Member' }) => {
  if (!ethers.isAddress(address)) throw new Error('Invalid wallet address');
  if (!full_name || !phone || !national_id) throw new Error('Name, phone and national ID are required');
  const m = { address, full_name, phone, national_id };
  const rc = await send(as, 'registerMember', address, ROLE_ID[role], profileHash(m));
  saveProfile(m);
  return after(rc);
};
exports.setProfile = async (as, m) => {
  const rc = await send(as, 'updateProfileHash', m.address, profileHash(m));
  saveProfile(m);
  return after(rc);
};
exports.contribute = async (as, { member, amount, cycle }) => after(await send(as, 'recordContribution', member, amount, cycle));
exports.confirmContribution = async (as, id) => after(await send(as, 'confirmContribution', id));
exports.requestLoan = async (as, { amount, months }) => after(await send(as, 'requestLoan', amount, months));
exports.approveLoan = async (as, id) => after(await send(as, 'approveLoan', id));
exports.rejectLoan = async (as, id, reason) => after(await send(as, 'rejectLoan', id, reason || 'Not approved'));
exports.disburseLoan = async (as, id) => after(await send(as, 'disburseLoan', id));
exports.repay = async (as, id, amount) => after(await send(as, 'recordRepayment', id, amount));
exports.meeting = async (as, { title, minutes }) => {
  const hash = ethers.keccak256(ethers.toUtf8Bytes(minutes));
  const next = (db.prepare('SELECT COALESCE(MAX(id)+1,0) n FROM meetings').get()).n;
  const r = await after(await send(as, 'recordMeeting', hash, title));
  db.prepare('UPDATE meetings SET minutes_text=? WHERE minutes_hash=? AND minutes_text IS NULL').run(minutes, hash);
  return r;
};
exports.audit = async (as, { kind, refId, ok, note }) => after(await send(as, 'auditRecord', kind, refId, ok, note));
