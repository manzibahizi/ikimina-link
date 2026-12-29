App.tab('members', 'tab.members', el => {
  const { t, esc, fmt } = App, canReg = ['Secretary', 'Chairperson'].includes(App.me.role), flash = App.flash; App.flash = null;
  const showPhone = App.data.members.some(m => m.phone !== undefined);
  // Only the Chairperson may give officer roles; the Secretary registers ordinary members.
  const roleField = App.me.role === 'Chairperson'
    ? `<label>${t('f.role')}<select name="role">${['Member', 'Treasurer', 'Secretary', 'Auditor'].map(r => `<option value="${r}">${App.role(r)}</option>`).join('')}</select></label>`
    : '';
  el.innerHTML = (flash ? `<div class="banner ok"><b>${t('mem.created', { name: esc(flash.name) })}</b><br>${t('mem.tempPin')} <span class="pin">${esc(flash.pin)}</span><br><span class="hash">${t('mem.tempPinHelp')}</span></div>` : '') +
    (canReg ? `<form id="f"><h3>${t('mem.register')}</h3><label>${t('f.name')}<input name="full_name" required autocomplete="off"></label>
      <label>${t('f.phone')}<input name="phone" inputmode="tel" required placeholder="0788 123 456"></label><label>${t('f.nid')}<input name="national_id" inputmode="numeric" required></label>
      ${roleField}
      <button class="act">${t('mem.registerBtn')}</button></form><p class="note">${t('mem.privacy')}</p>` : `<p class="note">${t('mem.onlyReg')}</p>`) +
    App.table([t('f.name'), t('f.role'), ...(showPhone ? [t('f.phone'), t('f.nid')] : []), '>' + t('f.saved'), t('mem.fingerprint')], App.data.members.map(m =>
      `<tr><td>${esc(m.full_name)}</td><td>${App.role(m.role)}</td>${showPhone ? `<td>${esc(m.phone || '')}</td><td>${esc(m.national_id || '')}</td>` : ''}<td class="n">${fmt(m.saved)}</td><td class="hash">${App.short(m.chain_hash)}</td></tr>`));
  App.form('#f', b => App.act(async () => { const r = await App.api('members', b); App.flash = { name: b.full_name, pin: r.tempPin }; return r; }, 'toast.registered'));
});