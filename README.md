# IkiminaLink Smart Savings

A blockchain-based savings and loan system for Ikimina groups (FinTech). Members, treasurer, chairperson, secretary and auditor each have their own login and their own permissions, enforced by a smart contract.

**Stack:** Solidity smart contract · Ganache local blockchain · ethers.js · Node.js/Express API · PostgreSQL · plain JavaScript dashboard (English and Kinyarwanda) · PDFKit and ExcelJS reports.

## What it does
| Need from the proposal | How |
|---|---|
| Records can be changed without members knowing | Every contribution, loan, repayment, penalty and payout is a blockchain transaction. **Check ledger** compares the database with the blockchain and shows which record was altered. |
| Members depend on the treasurer | Members **confirm** each contribution; they can also pay themselves through Mobile Money (simulated). |
| Rules enforced automatically | Contract refuses: wrong role, loans above 3× savings, self-approval, over-repayment, payouts the fund cannot cover, a second late fee within 30 days. |
| Sensitive data off-chain | Names, phones, IDs stay in PostgreSQL. The chain stores only a hash of each profile. |
| Five roles | Member, Treasurer, Chairperson, Secretary, Auditor |

New in this version: PIN logins (scrypt-hashed, lockout after 5 wrong tries, forced PIN change for new members) · English/Kinyarwanda switch · Mobile Money simulation with numbered PDF receipts · late loan fees (2% per 30 days overdue) · penalties · rotating savings payouts (gusaranganya) · PDF member statements, PDF group summary, Excel ledger workbook.

## Run
Needs Node.js 22.13 or newer and PostgreSQL.

Create an empty database once (the app creates the tables itself):
```bash
psql -U postgres -h localhost -c "CREATE DATABASE ikimina"
```
The default connection is `postgresql://postgres:postgres@localhost:5432/ikimina`. If your user or password is different, set `DATABASE_URL`:
```bash
export DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/ikimina"   # macOS / Linux
$env:DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/ikimina"     # Windows PowerShell
```
If you ran the old SQLite version in this folder, run `npm run fresh` once. Then:
```bash
npm install
npm start            # blockchain + database + app in one process; demo data on first run
```
Open http://localhost:3000. `npm run fresh` wipes everything and starts clean. When the contract changes, the app detects it at start-up and resets the demo group automatically.

Demo logins (PIN **1234** for everyone; the login page lists them):
| Phone | Person | Role |
|---|---|---|
| 0788100001 | Mukamana Josephine | Chairperson |
| 0788100002 | Habimana Eric | Treasurer |
| 0788100003 | Uwase Diane | Secretary |
| 0788100004 | Nkurunziza Patrick | Auditor |
| 0788200001 ... 0788200005 | Ingabire Claudine and four others | Members |

## Tests
```bash
npm run test:all     # contract (16) + translations (189 keys) + API end-to-end (73) + dashboard UI (34)
```
Single suites: `npm run test:contract`, `test:i18n`, `test` (API, app must be running), `test:ui`.

## Open it from other devices and from anywhere
1. Same Wi-Fi: `npm start` prints a "Same Wi-Fi" address to open on a phone (use "Add to Home Screen").
2. Temporary public link: keep the app running, then `npm run share` in a second terminal.
3. Permanent website: `Dockerfile`, `render.yaml`, `fly.toml` are included (Render: New > Blueprint; Fly: see `fly.toml`). A persistent disk keeps the chain data; on Fly or plain Docker, also provide a PostgreSQL server in `DATABASE_URL`.

Settings (environment variables): `DATABASE_URL`, `DB_SCHEMA`, `PORT`, `DATA_DIR` (where data lives), `READ_ONLY=1` (visitors can look but not record), `SEED_DEMO=0` (start with an empty group), `DEMO_HINTS=0` (hide demo accounts on the login page), `RATE_LIMIT`, `ALLOW_TIME_TRAVEL=1` (demo clock, off in production), `RESET=1`.
**Before any real use:** set `SEED_DEMO=0` and `DEMO_HINTS=0`, otherwise everyone knows the PIN 1234.

## Database from the terminal only
```bash
npm run db -- "SELECT full_name, role FROM members"
npm run db -- "SELECT id, principal, total_due, repaid, status FROM loans"
npm run db -- "SELECT cycle, beneficiary, amount, paid FROM payouts"
npm run db -- "SELECT ref, purpose, amount, status, receipt_no FROM momo_payments"
npm run db:reset && npm run db:init
```
The database is a read model of the blockchain (`server/indexer.js` fills it from contract events). If it is lost, all money records rebuild from the chain; member names, phones and IDs exist only in the database, so back up the database (`pg_dump`).

## Presentation script (about 8 minutes)
1. **Login** as the Treasurer (0788100002 / 1234). Show the ledger strip, then the Contributions tab: every row has a transaction hash.
2. **Member confirmation and Mobile Money**: switch language to Kinyarwanda, log in as Ingabire Claudine (0788200001), open *Mobile Money*, pay a contribution, approve on the simulated phone, download the PDF receipt.
3. **Rules in the contract**: as a member request 1,000,000 RWF (refused). As a member try to approve a loan (refused).
4. **Loan, late fee**: member requests, Chairperson approves, Treasurer records payout; Chairperson clicks "Move the demo clock forward 40 days" twice, then **Add late fee** (2% of the loan).
5. **Rotation**: Rotation tab, approve cycle 2 (Chairperson), pay out (Treasurer).
6. **Tamper demo**, in a second terminal:
   ```bash
   npm run db -- "UPDATE contributions SET amount=500 WHERE id=0"
   ```
   Click **Check ledger**: the matching bar turns red and the difference is named. Restore with `UPDATE contributions SET amount=5000 WHERE id=0`.
7. **Auditor** (0788100004): *Check and record as auditor* writes the result on-chain. **Reports** tab: download the Excel ledger and PDF summary.

## Honest limitations (say these in the Q&A)
- Transactions are signed by wallets held by the server (one per member, 100 in total), so one laptop can demonstrate every role. A production system would have each person sign with their own wallet (for example MetaMask).
- Mobile Money is a simulation. A real version would use the operator's collection API.
- The blockchain is a local Ganache test chain. The contract can be deployed to a public test network by setting `RPC_URL` and a funded key.
- Kinyarwanda texts are an AI-assisted draft and need review by a native speaker. Reports and server error messages are in English.
- Demo wallet keys are public test keys. Never put real money behind this setup.

## Layout
```
contracts/IkiminaLink.sol   smart contract
db/schema.sql               PostgreSQL schema
scripts/                    compile, deploy, seed, db tool, tests runner, share
server/                     start.js, auth, API routes, indexer, verifier, reports, MoMo, public/ (dashboard)
test/                       contract, API, translation and UI tests
docs/                       GitHub steps, exam evidence map
```
