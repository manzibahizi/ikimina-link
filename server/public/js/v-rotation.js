App.tab('rotation', 'tab.rotation', el => {
  const { t, esc, fmt } = App, role = App.me.role, R = App.data.rotation, started = R.cycles.some(c => c.status === 'Paid');
  const rows = R.cycles.map(c => {
    let a = '';
    if (role === 'Chairperson' && c.status === 'Open' && c.beneficiary) a = `<button class="act small" data-a="approve" data-c="${c.cycle}">${t('btn.approve')}</button>`;
    if (role === 'Treasurer' && c.status === 'Approved') a = `<button class="act small" data-a="pay" data-c="${c.cycle}">${t('rot.pay')}</button>`;
    return `<tr><td>${c.cycle}</td><td>${esc(c.beneficiary_name || t('rot.noOrder'))}</td><td class="n">${fmt(c.pot)}</td><td>${App.status(c.status)}</td><td class="hash">${App.short(c.tx_hash)}</td><td>${a}</td></tr>`; });
  el.innerHTML = `<p class="note">${t('rot.help')}</p>` +
    `<h3>${t('rot.order')}</h3>` + (R.order.length ? `<ol>${R.order.map(o => `<li>${esc(o.full_name)}</li>`).join('')}</ol>` : `<p class="note">${t('rot.noOrder')}</p>`) +
    (role === 'Chairperson' && !started ? `<p><button class="act" id="draw">${t('rot.draw')}</button> <span class="hash">${t('rot.drawHelp')}</span></p>` : '') +
    `<h3>${t('rot.cycles')}</h3>` + App.table([t('f.cycle'), t('rot.beneficiary'), '>' + t('rot.pot'), t('f.status'), t('f.tx'), ''], rows);
  const d = el.querySelector('#draw'); if (d) d.onclick = () => { if (!R.order.length || confirm(t('rot.confirmDraw'))) App.act(() => App.api('rotation/order', { random: true }), 'toast.order'); };
  el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => App.act(() => App.api(`rotation/${b.dataset.c}/${b.dataset.a}`, {})));
});
