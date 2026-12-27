const solc = require('solc'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../contracts/IkiminaLink.sol'), 'utf8');
const out = JSON.parse(solc.compile(JSON.stringify({
  language: 'Solidity', sources: { 'IkiminaLink.sol': { content: src } },
  settings: { optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } }
})));
(out.errors || []).forEach(e => console.log(e.formattedMessage));
if ((out.errors || []).some(e => e.severity === 'error')) process.exit(1);
const c = out.contracts['IkiminaLink.sol'].IkiminaLink;
fs.mkdirSync(path.join(__dirname, '../build'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '../build/IkiminaLink.json'), JSON.stringify({ abi: c.abi, bytecode: '0x' + c.evm.bytecode.object }));
console.log('Compiled OK -> build/IkiminaLink.json');
