// Meetings and Audit log
App.tab('meetings', 'tab.meetings', el => {
  const { t, esc } = App, role = App.me.role;
  el.innerHTML = (role === 'Secretary' ? `<form id="f"><h3>${t('meet.record')}</h3><label>${t('f.title')}<input name="title" required></label>
      <label style="grid-column:1/-1">${t('meet.minutes')}<textarea name="minutes" rows="3" required></textarea></label><button class="act">${t('meet.save')}</button></form>` : `<p class="note">${t('meet.help')}</p>`) +
    App.table([t('f.date'), t('f.title'), t('meet.minutes'), t('mem.fingerprint')], App.data.meetings.map(m => `<tr><td>${App.when(m.ts)}</td><td>${esc(m.title)}</td><td>${esc(m.minutes_text || '')}</td><td class="hash">${App.short(m.minutes_hash)}</td></tr>`));
  App.form('#f', b => App.act(() => App.api('meetings', b), 'toast.minutes'));
});
App.tab('audit', 'tab.audit', el => {
  const { t, esc } = App;
  el.innerHTML = `<p class="note">${App.me.role === 'Auditor' ? t('aud.auditorHelp') : t('aud.help')}</p>` +
    App.table([t('f.date'), t('aud.auditor'), t('aud.check'), t('aud.result'), t('f.note')], App.data.audit.map(a => `<tr><td>${App.when(a.ts)}</td><td>${esc(a.full_name)}</td><td>${esc(a.kind)}</td><td>${a.ok ? App.tag(t('status.Passed')) : App.tag(t('status.Failed'), 'r')}</td><td>${esc(a.note)}</td></tr>`));
});
