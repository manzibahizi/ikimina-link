// Node's built-in SQLite (no native add-ons to compile). Hides its one-line "experimental" notice.
const emit = process.emitWarning;
process.emitWarning = (w, ...a) => (/sqlite/i.test(String(w)) ? undefined : emit.call(process, w, ...a));
const { DatabaseSync } = require('node:sqlite');
process.emitWarning = emit;
module.exports = { DatabaseSync };
