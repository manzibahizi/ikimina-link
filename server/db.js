// PostgreSQL connection. Set DATABASE_URL to point at your server.
const { Pool, types } = require('pg'), fs = require('fs');
const P = require('./paths');
// COUNT(), SUM() and BIGINT columns arrive as strings by default; this app works with numbers.
types.setTypeParser(types.builtins.INT8, Number);
types.setTypeParser(types.builtins.NUMERIC, Number);

const URL = process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/ikimina';
const SCHEMA_NAME = process.env.DB_SCHEMA; // optional: keep the tables in their own PostgreSQL schema (used by the tests)
if (SCHEMA_NAME && !/^[a-z_][a-z0-9_]*$/.test(SCHEMA_NAME)) throw new Error('DB_SCHEMA may only contain lowercase letters, numbers and _');
const pool = new Pool({ connectionString: URL, allowExitOnIdle: true, ...(SCHEMA_NAME ? { options: `-c search_path=${SCHEMA_NAME}` } : {}) });
pool.on('error', e => console.error('Database connection lost:', e.message));

// Creates the tables once, before the first query.
let ready = null;
const init = () => (ready ??= (async () => {
  if (SCHEMA_NAME) await pool.query(`CREATE SCHEMA IF NOT EXISTS ${SCHEMA_NAME}`);
  await pool.query(fs.readFileSync(P.SCHEMA, 'utf8'));
})().catch(e => { ready = null; throw e; }));

// prepare(sql).get() / .all() / .run() with "?" placeholders. All three return promises.
const statements = query => ({
  prepare(sql) {
    let i = 0; const text = sql.replace(/\?/g, () => '$' + ++i);
    const exec = args => query(text, args);
    return {
      get: async (...args) => (await exec(args)).rows[0],
      all: async (...args) => (await exec(args)).rows,
      run: async (...args) => ({ changes: (await exec(args)).rowCount }),
    };
  },
});

const db = statements(async (text, args) => { await init(); return pool.query(text, args); });
db.init = init;
db.query = async text => { await init(); return pool.query(text); };
// Runs fn inside one transaction; use the object passed to fn for every query in it.
db.tx = async fn => {
  await init();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(statements((text, args) => client.query(text, args)));
    await client.query('COMMIT');
    return out;
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
  finally { client.release(); }
};
const TABLES = 'momo_payments, sessions, users, payout_order, payouts, penalties, chain_events, repayments, audit_flags, meetings, loans, contributions, members, sync_state';
db.resetAll = () => db.query(`TRUNCATE ${TABLES} RESTART IDENTITY`);
db.dropAll = async () => { await pool.query(`DROP TABLE IF EXISTS ${TABLES} CASCADE`); ready = null; };
db.close = () => pool.end();
module.exports = db;
