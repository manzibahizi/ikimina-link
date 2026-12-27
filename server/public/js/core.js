// Core: session, API calls, language, layout, ledger strip. Views register themselves with App.tab().
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const App = window.App = { lang: localStorage.getItem('lang') || 'en', token: localStorage.getItem('token'), me: null, cfg: {}, data: {}, tabs: [], tab: 'summary', last: null, flash: null, $ };
  const OFFICERS = ['Chairperson', 'Treasurer', 'Secretary', 'Auditor'];
  App.isOfficer = () => OFFICERS.includes(App.me.role);

  // ---- helpers
  App.t = (k, v) => { let s = (I18N[App.lang] && I18N[App.lang][k]) || I18N.en[k] || k; if (v) for (const x in v) s = s.split('{' + x + '}').join(v[x]); return s; };
  const t = App.t;
  App.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  App.fmt = n => Number(n || 0).toLocaleString('en-US') + ' RWF';
  App.when = ts => ts ? new Date(ts * 1000).toLocaleString(App.lang === 'rw' ? 'rw-RW' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '-';
  App.day = ts => ts ? new Date(ts * 1000).toLocaleDateString(App.lang === 'rw' ? 'rw-RW' : 'en-GB', { dateStyle: 'medium' }) : '-';
  App.short = a => a ? a.slice(0, 6) + '…' + a.slice(-4) : '';
  App.role = r => t('role.' + r);
  App.tag = (label, kind) => `<span class="tag ${kind || ''}">${App.esc(label)}</span>`;
  App.status = s => App.tag(t('status.' + s), ['Requested', 'Approved', 'pending', 'Open', 'Unpaid'].includes(s) ? 'p' : ['Rejected', 'failed', 'declined', 'expired', 'Overdue'].includes(s) ? 'r' : '');
  App.toast = (m, err) => { const el = $('#toast'); el.textContent = m; el.className = err ? 'err' : ''; el.style.display = 'block'; clearTimeout(el._t); el._t = setTimeout(() => el.style.display = 'none', err ? 7000 : 3500); };
  App.table = (heads, rows, empty) => `<div class="wrap"><table><tr>${heads.map(h => `<th class="${h[0] === '>' ? 'n' : ''}">${App.esc(h.replace(/^>/, ''))}</th>`).join('')}</tr>${rows.length ? rows.join('') : `<tr><td colspan="${heads.length}" class="hash">${t('none')}</td></tr>`}</table></div>`;

  App.api = async (path, body) => {
    const r = await fetch('/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...(App.token ? { authorization: 'Bearer ' + App.token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && path !== 'login') { App.logout(true); throw new Error(j.error || 'Please log in'); }
    if (!r.ok) throw new Error(j.error || t('err.request'));
    return j;
  };
  App.download = async (path, name) => {
    try {
      const r = await fetch('/api/' + path, { headers: { authorization: 'Bearer ' + App.token } });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || t('err.request'));
      const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) { App.toast(e.message, true); }
  };
  App.act = async (fn, msgKey) => { try { const r = await fn(); App.toast(t(msgKey || 'toast.done')); await App.load(); return r; } catch (e) { App.toast(e.message, true); } };
  App.form = (el, fn) => { const f = typeof el === 'string' ? $(el) : el; if (f) f.onsubmit = e => { e.preventDefault(); fn(Object.fromEntries(new FormData(f))); }; };
  App.tab = (id, labelKey, render, roles) => App.tabs.push({ id, labelKey, render, roles });

  // ---- session
  App.logout = async quiet => {
    if (!quiet && App.token) { try { await App.api('logout', {}); } catch (e) { /* already ended */ } }
    localStorage.removeItem('token'); App.token = null; App.me = null; clearInterval(App._poll); showLogin();
  };
  function showLogin(msg) {
    const demo = App.cfg.demoHints && App.cfg.demoAccounts.length;
    $('#app').innerHTML = `<div class="login"><div class="card">
      <div class="brand" style="margin-bottom:6px"><img src="/icon.svg" alt="">IkiminaLink</div><p class="sub">${t('app.tagline')}</p>
      ${msg ? `<div class="banner">${App.esc(msg)}</div>` : ''}
      <form id="lf"><label>${t('f.phone')}<input name="phone" inputmode="tel" autocomplete="username" required placeholder="0788 123 456"></label>
      <label>${t('f.pin')}<input name="pin" type="password" inputmode="numeric" autocomplete="current-password" required></label>
      <button class="act" style="width:100%">${t('login.btn')}</button></form>
      <div style="margin-top:12px"><select id="lang" class="lang" aria-label="${t('lang')}">${langOptions()}</select></div>
      ${demo ? `<div class="demo"><b>${t('login.demo')}</b> <span class="hash">${t('login.demoHint', { pin: App.cfg.demoPin })}</span>${App.cfg.demoAccounts.map(a => `<button type="button" data-p="${a.phone}"><span>${App.esc(a.name)}</span><small>${App.role(a.role)} · ${a.phone}</small></button>`).join('')}</div>` : ''}
      </div></div>`;
    $('#lang').onchange = e => App.setLang(e.target.value);
    document.querySelectorAll('.demo button').forEach(b => b.onclick = () => { $('#lf [name=phone]').value = b.dataset.p; $('#lf [name=pin]').value = App.cfg.demoPin; $('#lf button.act').focus(); });
    App.form('#lf', async b => { try { const r = await App.api('login', b); App.token = r.token; localStorage.setItem('token', r.token); App.me = { ...r.user, mustChange: r.mustChange }; start(); } catch (e) { App.toast(e.message, true); } });
  }
  function showPin() {
    $('#app').innerHTML = `<div class="login"><div class="card"><h2>${t('pin.title')}</h2><p class="sub">${t('pin.first')}</p>
      <form id="pf"><label>${t('pin.old')}<input name="old_pin" type="password" inputmode="numeric" required></label>
      <label>${t('pin.new')}<input name="new_pin" type="password" inputmode="numeric" pattern="\\d{4,8}" required></label>
      <label>${t('pin.confirm')}<input name="again" type="password" inputmode="numeric" required></label>
      <button class="act" style="width:100%">${t('pin.save')}</button></form>
      <button class="link" id="lo">${t('logout')}</button></div></div>`;
    $('#lo').onclick = () => App.logout();
    App.form('#pf', async b => { if (b.new_pin !== b.again) return App.toast(t('pin.mismatch'), true);
      try { await App.api('pin', { old_pin: b.old_pin, new_pin: b.new_pin }); App.me.mustChange = false; App.toast(t('pin.done')); start(); } catch (e) { App.toast(e.message, true); } });
  }
  App.changePin = () => { App.me.mustChange = true; showPin(); };
  const langOptions = () => `<option value="en" ${App.lang === 'en' ? 'selected' : ''}>English</option><option value="rw" ${App.lang === 'rw' ? 'selected' : ''}>Kinyarwanda</option>`;
  App.setLang = l => { App.lang = l; localStorage.setItem('lang', l); document.documentElement.lang = l === 'rw' ? 'rw' : 'en'; if (!App.token || !App.me) showLogin(); else if (App.me.mustChange) showPin(); else { shell(); draw(); } };

  // ---- app shell
  async function start() { if (App.me.mustChange) return showPin(); shell(); await App.load(); clearInterval(App._poll);
    App._poll = setInterval(() => { if (!document.hidden && !document.activeElement.matches('input,textarea,select')) App.load().catch(() => {}); }, 8000); }
  function shell() {
    $('#app').innerHTML = `<header class="bar"><div class="brand"><img src="/icon.svg" alt="">IkiminaLink</div>
      <div class="right"><span class="chip"><b>${App.esc(App.me.name)}</b> · ${App.role(App.me.role)}</span>
      <select id="lang" class="lang" aria-label="${t('lang')}">${langOptions()}</select>
      <button class="link" id="cpin">${t('pin.change')}</button><button class="link" id="lo">${t('logout')}</button></div></header>
      <main><div class="top"><div><h2 id="gname" style="font-size:24px;margin:0"></h2><div class="addr" id="gaddr"></div></div></div>
      <section class="strip" aria-label="${t('strip.title')}"><div class="row"><div><div class="status" id="vstatus">${t('strip.unchecked')}</div><div class="hash" id="vsub">${t('strip.help')}</div></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="act ghost" id="vbtn">${t('strip.check')}</button><button class="act" id="vaudit" hidden>${t('strip.audit')}</button></div></div>
      <div class="cells" id="cells"></div><ul class="issues" id="issues"></ul></section>
      <nav id="tabs"></nav><div id="view"></div></main>`;
    $('#lang').onchange = e => App.setLang(e.target.value); $('#cpin').onclick = App.changePin; $('#lo').onclick = () => App.logout();
    $('#vaudit').hidden = App.me.role !== 'Auditor';
    $('#vbtn').onclick = async () => { try { runCheck(await App.api('verify')); } catch (e) { App.toast(e.message, true); } };
    $('#vaudit').onclick = () => App.act(async () => { const r = await App.api('audit', {}); runCheck(r.report); }, 'toast.audited');
    if (App.last) runCheck(App.last, true);
  }
  function runCheck(v, quiet) {
    App.last = v; const bad = v.issues.length;
    $('#vstatus').textContent = v.ok ? t('strip.ok') : t('strip.bad', { n: bad }); $('#vstatus').className = 'status ' + (v.ok ? 'ok' : 'bad');
    $('#vsub').textContent = t('strip.checked', { c: v.checks.contributions, l: v.checks.loans, p: v.checks.profiles, time: new Date(v.checkedAt).toLocaleTimeString() });
    $('#issues').innerHTML = v.issues.map(i => `<li>${App.esc(i.detail)}</li>`).join(''); cells();
  }
  function cells() {
    const d = App.data; if (!d.contributions) return;
    const bad = new Set(), extra = [];
    (App.last?.issues || []).forEach(i => { const k = i.type;
      if (k.startsWith('CONTRIBUTION') || k === 'FAKE_CONTRIBUTION') bad.add('c' + i.id);
      else if (k === 'LOAN_ALTERED') bad.add('l' + i.id); else if (k === 'PENALTY_ALTERED') bad.add('n' + i.id); else if (k === 'PAYOUT_ALTERED') bad.add('o' + i.id);
      else if (k === 'PROFILE_ALTERED') bad.add('p' + String(i.id).toLowerCase()); else extra.push(i.detail); });
    const recs = [...d.contributions.slice().reverse().map(c => ({ k: 'c' + c.id, t: `#${c.id} · ${c.full_name} · ${App.fmt(c.amount)}` })),
      ...d.loans.slice().reverse().map(l => ({ k: 'l' + l.id, t: `${t('tab.loans')} #${l.id} · ${l.full_name} · ${App.fmt(l.principal)}` })),
      ...d.penalties.slice().reverse().map(p => ({ k: 'n' + p.id, t: `${t('tab.penalties')} #${p.id} · ${p.full_name}` })),
      ...d.members.filter(m => m.chain_hash && /[1-9a-f]/.test(m.chain_hash.slice(2))).map(m => ({ k: 'p' + m.address, t: m.full_name }))].slice(-130);
    $('#cells').innerHTML = recs.map(r => `<div class="cell ${!App.last ? 'unk' : bad.has(r.k) ? 'bad' : ''}" title="${App.esc(r.t)}"></div>`).join('') + extra.map(x => `<div class="cell bad" title="${App.esc(x)}"></div>`).join('');
  }

  const FEEDS = ['state', 'members', 'contributions', 'loans', 'repayments', 'penalties', 'rotation', 'momo', 'meetings', 'audit', 'events'];
  App.load = async () => {
    const r = await Promise.all(FEEDS.map(f => App.api(f))); FEEDS.forEach((f, i) => App.data[f] = r[i]);
    App.me = { ...App.me, ...(await App.api('me')) };
    draw();
  };
  function draw() {
    if (!App.data.state || !$('#view')) return;
    $('#gname').textContent = App.data.state.groupName; $('#gaddr').textContent = `${t('contract')} ${App.data.state.contract} · ${t('block')} ${App.data.state.block}`;
    const vis = App.tabs.filter(x => !x.roles || x.roles.includes(App.me.role)); if (!vis.find(x => x.id === App.tab)) App.tab = vis[0].id;
    $('#tabs').innerHTML = vis.map(x => `<button class="${x.id === App.tab ? 'on' : ''}" data-t="${x.id}">${t(x.labelKey)}</button>`).join('');
    document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { App.tab = b.dataset.t; draw(); });
    App.tabs.find(x => x.id === App.tab).render($('#view')); cells();
  }
  App.go = id => { App.tab = id; draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  App.boot = async () => {
    document.documentElement.lang = App.lang === 'rw' ? 'rw' : 'en';
    try { App.cfg = await (await fetch('/api/config')).json(); } catch (e) { $('#app').innerHTML = '<p style="padding:24px">Cannot reach the server.</p>'; return; }
    if (App.token) { try { App.me = await App.api('me'); } catch (e) { App.token = null; } }
    if (!App.me) return showLogin(); start();
  };
})();
