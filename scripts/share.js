// Gives the running app a public https link (works from any phone or country).  Usage: npm run share
const { spawn } = require('child_process');
const port = process.env.PORT || 3000;
console.log(`Opening a public tunnel to http://localhost:${port} (keep the app running in another terminal)...`);
const p = spawn('npx', ['--yes', 'localtunnel', '--port', String(port)], { stdio: 'inherit', shell: process.platform === 'win32' });
p.on('exit', c => process.exit(c || 0));
