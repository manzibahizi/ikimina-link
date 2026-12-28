# Where to find the evidence for each part of the exam report (Question 15)

| Report section | Evidence in this project | Status |
|---|---|---|
| Project title and problem | `IkiminaLink Smart Savings` and your proposal (Activity 5.1) | Ready |
| Blockchain justification and architecture | README "What it does"; architecture: dashboard > API > contract (ethers.js) > Ganache; PostgreSQL as read model | Ready: draw your own diagram |
| Technologies used | README stack line, `package.json` | Ready |
| Smart-contract design and implementation | `contracts/IkiminaLink.sol` (roles, contributions, loans, late fees, penalties, rotation, audit events) | Ready |
| Frontend / backend / Web3 integration | `server/public/` (dashboard), `server/index.js` and routes (API), `server/chain.js` + `server/actions.js` (ethers.js calls), `server/indexer.js` (events) | Ready |
| Deployment and transactions | Contract address is shown in the dashboard header and in `deployment.json` (printed at start-up); transaction hashes appear in every table and in `npm run db -- "SELECT * FROM chain_events"` | Local test chain only |
| Testing results | `npm run test:all` output (16 + 189 keys + 73 + 34 checks) | Ready: take a screenshot of the summary |
| **Evidence of wallet connectivity** | The app signs with server-held test wallets. There is **no browser-wallet (MetaMask) connection yet** | **Gap: see below** |
| Conclusion and originality declaration | You write it | Yours to write |
| GitHub link | `docs/GITHUB.md` | After you push |

## Gaps to close before you submit (ask your lecturer if unsure)
1. **Wallet connectivity.** The exam asks for evidence of wallet connectivity. Today every action is signed by the server. To satisfy the requirement you can add a "Connect MetaMask" button and let the logged-in person sign transactions with their own wallet, on a public test network such as Sepolia. This is the most important missing piece.
2. **Public test network deployment.** Deploy the same contract to Sepolia and record its address and a few transaction hashes (set `RPC_URL`, fund a key with test ETH).
3. **Screenshots** must be your own and clearly labelled: login, dashboard per role, MoMo flow, ledger check (green and red), PDF receipt, test results.
