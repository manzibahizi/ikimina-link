# IkiminaLink Smart Savings

Blockchain-based savings and loan management for Ikimina groups (FinTech).
Smart contract (Solidity) + local blockchain (Ganache) + SQLite database + Node/Express API + web dashboard.

## How it answers the proposal
| Proposal point | In the system |
|---|---|
| Records can be changed without members knowing | Every contribution, loan and repayment is a blockchain transaction. `Check ledger` compares the database to the blockchain and flags any difference. |
| Members depend on the treasurer | Member must **confirm** each contribution the treasurer records. |
| Smart contracts enforce rules | Roles, loan limit (3x savings), no self-approval, no over-repayment, fund balance check. |
| Sensitive details off-chain | Names, phones and IDs live only in SQLite. The chain stores a hash (fingerprint) of each profile. |
| Roles: Member, Treasurer, Chairperson, Secretary, Auditor | Each has its own permitted actions in the contract and its own buttons in the UI. |

## Requirements
Node.js 22.13 or newer (the database is built into Node, nothing to compile). Internet is only needed for `npm install`. The app itself needs no internet.

## Run (3 commands)
```bash
cd ikimina-link
npm install
npm start           # blockchain + database + app in ONE process, demo data on first run
```
Open http://localhost:3000. Data is kept between restarts. `npm run fresh` (or `./run.sh`) wipes everything and starts clean.

## Open it from other devices and from anywhere
1. **Phones on the same Wi-Fi**: `npm start` prints a "Same Wi-Fi" address such as `http://192.168.1.20:3000`. Open it on the phone. On Android Chrome or iPhone Safari use "Add to Home Screen" to install it like an app.
2. **Any phone, any country, right now (temporary https link)**: keep `npm start` running, open a second terminal and run `npm run share`. It prints a public `https://....loca.lt` link. Works until you close the terminal.
3. **Permanent public website**: the project ships a `Dockerfile`, `render.yaml` and `fly.toml`.
   - *Render.com*: push the folder to GitHub, then Render > New > Blueprint > pick the repo. It builds the Docker image and mounts a 1 GB disk at `/data` so records survive restarts.
   - *Fly.io*: `fly launch --copy-config --no-deploy`, `fly volumes create ikimina_data --size 1`, `fly deploy`.
   - *Any server with Docker*: `docker build -t ikimina . && docker run -p 80:3000 -v ikimina-data:/data ikimina`
4. **Public demo for an audience**: set `READ_ONLY=1` so visitors can browse and run "Check ledger" but cannot record transactions. Without it, anyone with the link can act as any demo role, which is fine for a classroom demo but not for real money.

Settings (environment variables): `PORT` (default 3000), `DATA_DIR` (where the database and chain are stored), `READ_ONLY=1`, `SEED_DEMO=0` (start with an empty group), `RESET=1` (wipe on start).

## Step by step (to explain each part)
```bash
npm run compile                 # Solidity -> build/IkiminaLink.json
npm run db:init                 # create SQLite tables from db/schema.sql
npm run chain                   # terminal 1: standalone blockchain on :8545 (optional; npm start embeds one)
npm run deploy                  # deploy contract, register officers
npm run seed                    # demo members, contributions, loans
npm start                       # web app + API + event indexer
npm test                        # 16 end-to-end tests (app must be running)
```

## Database from the terminal only
```bash
npm run db -- "SELECT full_name, role, phone FROM members"
npm run db -- "SELECT m.full_name, SUM(c.amount) saved FROM contributions c JOIN members m ON m.address=c.member GROUP BY m.address"
npm run db -- "SELECT id, borrower, principal, repaid, status FROM loans"
npm run db -- "SELECT name, block, tx_hash FROM chain_events ORDER BY block DESC LIMIT 5"
npm run db:reset && npm run db:init     # wipe the database, then restart the app
```
The database is a read model of the blockchain: `server/indexer.js` reads contract events and fills the tables. If the database file is lost, all money records are rebuilt from the blockchain on the next start. Member names, phones and IDs exist only in the database, so they must be backed up (copy `ikimina.db`); lost profiles are flagged by the ledger check.
(When `DATA_DIR` is set, add it before the command, for example `DATA_DIR=/data npm run db -- "SELECT ..."`.)

## Presentation script (about 5 minutes)
1. **Problem**: open the dashboard as *Habimana Eric (Treasurer)*, Contributions tab. Notebook-style records, but here each row has a transaction hash.
2. **Member confirmation**: switch to *Ingabire Claudine*, confirm her pending contribution.
3. **Rules in the contract**: as a member, try to request 1,000,000 RWF: refused ("Above savings limit"). Switch to the Chairperson and approve a loan; try the same as a member: refused.
4. **Loan lifecycle**: Member requests, Chairperson approves, Treasurer records payout, Treasurer records repayments until the loan shows Repaid.
5. **Tamper demo (the highlight)**. In a second terminal:
   ```bash
   npm run db -- "UPDATE contributions SET amount=500 WHERE id=0"
   npm run db -- "UPDATE members SET phone='0700000000' WHERE full_name='Ingabire Claudine'"
   ```
   Click **Check ledger**: the strip turns red and lists what was altered. Restore with `UPDATE contributions SET amount=5000 WHERE id=0` and the phone number, check again: green.
6. **Auditor**: switch to *Nkurunziza Patrick*, press **Check and record as auditor**. The result is written to the blockchain (Audit tab).

## Demo wallets (Ganache deterministic)
0 Chairperson, 1 Treasurer, 2 Secretary, 3 Auditor, 4-8 members, 9 unregistered (use it to register a new member as Secretary).

## Honest limitations (say these in the Q&A)
- The dashboard signs transactions with built-in test wallets so one laptop can play every role. In production each person signs with their own wallet (for example MetaMask or a USSD/mobile gateway) and the API never holds keys.
- Amounts are an accounting record in RWF. Real money moves through Mobile Money outside the contract; a production version would connect MoMo payments.
- The blockchain is an embedded Ganache test chain stored on the server's disk. For production deploy the same contract to a permissioned or public network and set `RPC_URL`.
- Protect the server's disk: the demo wallets' keys are public test keys, so never put real money behind this setup.
- Interest is flat, set at deployment (5%). Late fees and penalties are future work.

## Project layout
```
contracts/IkiminaLink.sol   smart contract (roles, contributions, loans, audit)
db/schema.sql               SQLite schema
scripts/                    compile, chain, deploy, seed, db (terminal DB tool)
server/                     start.js (one-process entry), API, event indexer, integrity verifier, dashboard (public/)
Dockerfile, render.yaml, fly.toml   hosting
test/e2e.test.js            16 end-to-end tests
run.sh                      one-command start
```
