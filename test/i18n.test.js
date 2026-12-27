// Checks every text key used by the dashboard exists in English and Kinyarwanda, with the same {placeholders}.
const fs = require('fs'), path = require('path'), vm = require('vm');
const dir = path.join(__dirname, '../server/public/js');
const ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(dir, 'i18n.js'), 'utf8'), ctx);
const { en, rw } = ctx.window.I18N;
const src = fs.readdirSync(dir).filter(f => f.endsWith('.js') && f !== 'i18n.js').map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
const keys = new Set([...src.matchAll(/\bt\('([a-zA-Z0-9_.]+)'/g)].map(m => m[1]).filter(k => !k.endsWith('.')));
[...src.matchAll(/App\.tab\('[a-z]+', '([a-z.]+)'/g)].forEach(m => keys.add(m[1]));
[...src.matchAll(/'(toast\.[a-zA-Z]+)'/g)].forEach(m => keys.add(m[1]));
['Member', 'Treasurer', 'Chairperson', 'Secretary', 'Auditor', 'Pending', 'None'].forEach(r => keys.add('role.' + r));
['Requested', 'Approved', 'Rejected', 'Disbursed', 'Repaid', 'pending', 'success', 'failed', 'declined', 'expired', 'Open', 'Paid', 'Unpaid', 'Overdue', 'Confirmed', 'Passed', 'Failed'].forEach(s => keys.add('status.' + s));
['contribution', 'repayment', 'penalty'].forEach(p => keys.add('momo.for.' + p));
const ph = s => (s.match(/\{[a-zA-Z]+\}/g) || []).sort().join(',');
let bad = 0; const report = m => { bad++; console.log('FAIL ' + m); };
for (const k of keys) { if (!(k in en)) report('missing English: ' + k); if (!(k in rw)) report('missing Kinyarwanda: ' + k); else if (k in en && ph(en[k]) !== ph(rw[k])) report('placeholders differ: ' + k); }
for (const k of Object.keys(en)) if (!keys.has(k)) console.log('note: unused key ' + k);
console.log(`${keys.size} keys checked, ${bad} problems`); process.exit(bad ? 1 : 0);
