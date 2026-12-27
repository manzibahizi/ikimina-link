const { DatabaseSync } = require('./sqlite'), fs = require('fs'), path = require('path');
const P = require('./paths');
fs.mkdirSync(path.dirname(P.DB_FILE), { recursive: true });
const db = new DatabaseSync(P.DB_FILE);
db.exec(fs.readFileSync(P.SCHEMA, 'utf8'));
db.resetAll = () => db.exec('DELETE FROM momo_payments; DELETE FROM sessions; DELETE FROM users; DELETE FROM payout_order; DELETE FROM payouts; DELETE FROM penalties; DELETE FROM chain_events; DELETE FROM repayments; DELETE FROM audit_flags; DELETE FROM meetings; DELETE FROM loans; DELETE FROM contributions; DELETE FROM members; DELETE FROM sync_state;');
module.exports = db;
