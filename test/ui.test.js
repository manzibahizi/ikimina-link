// UI smoke test in a simulated browser (jsdom): login, every tab, both languages, forced PIN change.
// Run with the app up (RATE_LIMIT=1000):  node test/ui.test.js
const { JSDOM } = require('jsdom'), fs = require('fs'), path = require('path');
const ORIGIN = process.env.ORIGIN || 'http://localhost:3000', pub = path.join(__dirname, '../server/public');
let pass = 0, fail = 0; const t = (n, c, x = '') => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  ' + x)); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { try { const v = f(); if (v) return v; } catch (e) { /* retry */ } await wait(60); } return null; };
async function open() {
  const errors = [], dom = new JSDOM(fs.readFileSync(path.join(pub, 'index.html'), 'utf8').replace(/<script[^>]*src[^>]*><\/script>|<script>App\.boot\(\);<\/script>/g, ''), { url: ORIGIN + '/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window; w.fetch = (u, o) => fetch(new URL(u, ORIGIN), o); w.confirm = () => true; w.scrollTo = () => {};
  w.addEventListener('error', e => errors.push(e.message)); w.addEventListener('unhandledrejection', e => errors.push(String(e.reason)));
  for (const f of ['i18n', 'core', 'v-summary', 'v-members', 'v-money', 'v-rotation', 'v-momo', 'v-records', 'v-reports']) w.eval(fs.readFileSync(path.join(pub, 'js', f + '.js'), 'utf8'));
  w.eval('App.boot()'); return { w, d: w.document, errors };
}
async function login(phone, pin = '1234') {
  const s = await open(); await until(() => s.d.querySelector('#lf'));
  s.d.querySelector('#lf [name=phone]').value = phone; s.d.querySelector('#lf [name=pin]').value = pin;
  s.d.querySelector('#lf').dispatchEvent(new s.w.Event('submit', { cancelable: true })); return s;
}
(async () => {
  let s = await open(); await until(() => s.d.querySelector('#lf'));
  t('Login screen shows with demo accounts', !!s.d.querySelector('#lf') && s.d.querySelectorAll('.demo button').length >= 9);
  s.d.querySelector('#lang').value = 'rw'; s.d.querySelector('#lang').dispatchEvent(new s.w.Event('change'));
  t('Login screen switches to Kinyarwanda', /Injira/.test(s.d.body.textContent));

  for (const [who, phone, role] of [['Treasurer', '0788100002', 'Treasurer'], ['Chairperson', '0788100001', 'Chairperson'], ['Secretary', '0788100003', 'Secretary'], ['Auditor', '0788100004', 'Auditor'], ['Member', '0788200001', 'Member']]) {
    for (const lang of ['en', 'rw']) {
      s = await open(); s.w.localStorage.setItem('lang', lang); s.w.eval(`App.lang='${lang}'`);
      await until(() => s.d.querySelector('#lf')); s.d.querySelector('#lf [name=phone]').value = phone; s.d.querySelector('#lf [name=pin]').value = '1234';
      s.d.querySelector('#lf').dispatchEvent(new s.w.Event('submit', { cancelable: true }));
      const ok = await until(() => s.d.querySelector('#tabs button') && s.d.querySelector('#gname').textContent);
      t(`${who} (${lang}) reaches the dashboard`, !!ok, s.errors.join(';'));
      const ids = [...s.d.querySelectorAll('#tabs button')].map(b => b.dataset.t); let all = true;
      for (const id of ids) { s.w.eval(`App.go('${id}')`); const v = s.d.querySelector('#view').innerHTML; if (!v || /undefined|\[object/.test(v)) { all = false; console.log('  bad view', id, v.slice(0, 120)); } }
      t(`${who} (${lang}): all ${ids.length} tabs render without errors`, all && s.errors.length === 0, s.errors.join(';'));
      if (lang === 'rw') t(`${who}: tabs are in Kinyarwanda`, /Incamake|Abanyamuryango/.test(s.d.querySelector('#tabs').textContent));
      s.w.close();
    }
  }
  // Treasurer sees the form to record contributions; Member sees MoMo and loan request
  s = await login('0788100002'); await until(() => s.d.querySelector('#tabs button')); s.w.eval("App.go('contributions')"); t('Treasurer sees the contribution form', !!s.d.querySelector('#f [name=cycle]'));
  s = await login('0788200001'); await until(() => s.d.querySelector('#tabs button')); s.w.eval("App.go('loans')"); t('Member sees the loan request form', !!s.d.querySelector('#f [name=months]'));
  s.w.eval("App.go('momo')"); t('Member sees the Mobile Money form with simulation notice', !!s.d.querySelector('#f #purpose') && /Simulation/.test(s.d.querySelector('.banner').textContent));
  t('Ledger strip draws one bar per record', s.d.querySelectorAll('#cells .cell').length > 10);
  s.d.querySelector('#vbtn').click(); t('Check ledger turns the status green', !!(await until(() => /matches the blockchain/.test(s.d.querySelector('#vstatus').textContent))));

  // forced PIN change for a brand-new member
  const tok = (await (await fetch(ORIGIN + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: '0788100003', pin: '1234' }) })).json()).token;
  const phone = '07' + String(Math.floor(Math.random() * 1e8)).padStart(8, '9'); const reg = await (await fetch(ORIGIN + '/api/members', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ full_name: 'UI Tester', phone, national_id: '1199000000000000' }) })).json();
  s = await login(phone, reg.tempPin); t('New member is sent to the "choose a new PIN" screen', !!(await until(() => s.d.querySelector('#pf'))));
  s.d.querySelector('#pf [name=old_pin]').value = reg.tempPin; s.d.querySelector('#pf [name=new_pin]').value = '7391'; s.d.querySelector('#pf [name=again]').value = '7391'; s.d.querySelector('#pf').dispatchEvent(new s.w.Event('submit', { cancelable: true }));
  t('After changing PIN the dashboard opens', !!(await until(() => s.d.querySelector('#tabs button'))), s.errors.join(';'));
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('UI test crashed:', e); process.exit(1); });
