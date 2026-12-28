// PIN logins. PINs are stored as salted scrypt hashes. Sessions are random tokens that expire after 12 hours.
const crypto = require('crypto'), db = require('./db');
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const now = () => Math.floor(Date.now() / 1000);
const SESSION_SECONDS = 12 * 3600, MAX_FAILS = 5, LOCK_SECONDS = 15 * 60;

// "+250 788 200 001", "788200001" and "0788200001" are the same phone number
const normPhone = p => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('250') && d.length === 12) d = '0' + d.slice(3); else if (d.length === 9) d = '0' + d; return d; };
const hash = (pin, salt) => crypto.scryptSync(String(pin), salt, 32);
const validPin = p => /^\d{4,8}$/.test(String(p));
const newTempPin = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

async function setPin(address, pin, mustChange) {
  if (!validPin(pin)) throw new HttpError(400, 'PIN must be 4 to 8 digits');
  const salt = crypto.randomBytes(16).toString('hex');
  await db.prepare(`INSERT INTO users(address,pin_hash,salt,must_change,failed,locked_until) VALUES (?,?,?,?,0,0)
    ON CONFLICT(address) DO UPDATE SET pin_hash=excluded.pin_hash, salt=excluded.salt, must_change=excluded.must_change, failed=0, locked_until=0`)
    .run(address.toLowerCase(), hash(pin, salt).toString('hex'), salt, mustChange ? 1 : 0);
}
const pinOk = (u, pin) => { const a = hash(pin, u.salt), b = Buffer.from(u.pin_hash, 'hex'); return a.length === b.length && crypto.timingSafeEqual(a, b); };

async function login(phone, pin) {
  const bad = new HttpError(401, 'Wrong phone number or PIN');
  const m = await db.prepare('SELECT * FROM members WHERE phone=? AND active=1').get(normPhone(phone));
  if (!m) throw bad;
  // The user row stays locked while the PIN is checked, so parallel guesses cannot get round the lockout.
  const { u, error } = await db.tx(async q => {
    const u = await q.prepare('SELECT * FROM users WHERE address=? FOR UPDATE').get(m.address);
    if (!u) return { error: bad };
    if (u.locked_until > now()) return { error: new HttpError(429, `Too many wrong attempts. Try again in ${Math.ceil((u.locked_until - now()) / 60)} minutes.`) };
    if (!pinOk(u, pin)) {
      const f = u.failed + 1;
      await q.prepare('UPDATE users SET failed=?, locked_until=? WHERE address=?').run(f >= MAX_FAILS ? 0 : f, f >= MAX_FAILS ? now() + LOCK_SECONDS : 0, u.address);
      return { error: bad };   // returned, not thrown, so the failed attempt is saved
    }
    await q.prepare('UPDATE users SET failed=0, locked_until=0 WHERE address=?').run(u.address);
    return { u };
  });
  if (error) throw error;
  await db.prepare('DELETE FROM sessions WHERE expires < ?').run(now());
  const token = crypto.randomBytes(24).toString('hex');
  await db.prepare('INSERT INTO sessions(token,address,expires) VALUES (?,?,?)').run(token, m.address, now() + SESSION_SECONDS);
  return { token, mustChange: !!u.must_change, user: { address: m.address, name: m.full_name, role: m.role } };
}
async function authenticate(token) {
  if (!token) return null;
  const r = await db.prepare(`SELECT m.address, m.full_name AS name, m.role, u.must_change AS "mustChange" FROM sessions s
    JOIN members m ON m.address=s.address JOIN users u ON u.address=s.address WHERE s.token=? AND s.expires > ? AND m.active=1`).get(token, now());
  return r ? { ...r, mustChange: !!r.mustChange } : null;
}
const logout = token => db.prepare('DELETE FROM sessions WHERE token=?').run(token);
async function changePin(address, oldPin, newPin) {
  const u = await db.prepare('SELECT * FROM users WHERE address=?').get(address);
  if (!u || !pinOk(u, oldPin)) throw new HttpError(401, 'Current PIN is wrong');
  if (String(oldPin) === String(newPin)) throw new HttpError(400, 'Choose a different PIN from the current one');
  await setPin(address, newPin, false);
}
module.exports = { HttpError, normPhone, setPin, newTempPin, login, authenticate, logout, changePin, validPin };
