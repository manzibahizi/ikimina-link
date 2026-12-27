// Standalone local blockchain on port 8545 (the app embeds its own when you run `npm start`).
const { startChain } = require('../server/embeddedChain');
startChain().then(() => console.log('Local blockchain running on http://127.0.0.1:8545 (Ctrl+C to stop)'));
