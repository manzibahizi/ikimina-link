// Mobile Money simulation: request -> approve on the simulated phone -> receipt
App.tab('momo', 'tab.momo', el => {
  const { t, esc, fmt } = App, mine = App.me.address, now = Math.floor(Date.now() / 1000);
  const pre = App.momoPrefill || {}; App.momoPrefill = null;
  const myLoans = App.data.loans.filter(l => l.borrower === mine && l.status === 'Disbursed');
  const myPens = App.data.penalties.filter(p => p.member === mine && !p.paid);
  const purposeName = p => t('momo.for.' + p.purpose) + (p.cycle ? ` (${t('f.cycle')} ${p.cycle})` : p.loan_id !== null && p.loan_id !== undefined ? ` (#${p.loan_id})` : '');
  const pending = App.data.momo.filter(p => p.member === mine && p.status === 'pending' && now - p.created_at < 300);
  const phones = pending.map(p => `<div class="phone" role="group" aria-label="${t('momo.phone')}"><h4>MoMo</h4>
      <p>${t('momo.prompt', { amount: `<b>${fmt(p.amount)}</b>`, what: esc(purposeName(p)), group: esc(App.data.state.groupName) })}</p>
      <p class="hash" style="color:#666">${t('momo.number')} ${esc(p.phone)} · ${esc(p.ref)}</p>
      <input id="pin${p.id}" type="password" inputmode="numeric" maxlength="5" placeholder="•••••" aria-label="${t('momo.pin')}">
      <div class="row"><button class="act" data-ok="${p.id}">${t('momo.approve')}</button><button class="act warn" data-no="${p.id}">${t('momo.decline')}</button></div></div>`).join('');
  const purposeOpts = ['contribution', ...(myLoans.length ? ['repayment'] : []), ...(myPens.length ? ['penalty'] : [])].map(k => `<option value="${k}" ${pre.purpose === k ? 'selected' : ''}>${t('momo.for.' + k)}</option>`).join('');
  const hist = App.data.momo.map(p => `<tr>${App.isOfficer() ? `<td>${esc(p.full_name)}</td>` : ''}<td>${esc(p.receipt_no || '-')}</td><td class="hash">${esc(p.ref)}</td><td>${App.when(p.created_at)}</td><td>${esc(purposeName(p))}</td><td class="n">${fmt(p.amount)}</td>
      <td>${App.status(p.status === 'pending' && now - p.created_at >= 300 ? 'expired' : p.status)}${p.reason ? `<br><span class="hash">${esc(p.reason)}</span>` : ''}</td>
      <td>${p.status === 'success' ? `<button class="act small ghost" data-rc="${p.id}" data-rno="${esc(p.receipt_no)}">${t('momo.receipt')}</button>` : ''}</td></tr>`);
  el.innerHTML = `<div class="banner">${t('momo.sim')}</div>${phones}
    <form id="f"><h3>${t('momo.pay')}</h3>
      <label>${t('momo.what')}<select name="purpose" id="purpose">${purposeOpts}</select></label>
      <label id="l_amount">${t('f.amount')}<input name="amount" type="number" min="1" value="${pre.amount || App.data.state.contributionAmount}"></label>
      <label id="l_cycle">${t('f.cycle')}<input name="cycle" type="number" min="1" value="${Math.max(1, ...App.data.contributions.map(c => c.cycle)) + 1}"></label>
      <label id="l_loan">${t('momo.loan')}<select name="loan_id">${myLoans.map(l => `<option value="${l.id}" ${pre.loan_id === l.id ? 'selected' : ''}>#${l.id} · ${t('momo.left', { n: fmt(l.total_due - l.repaid) })}</option>`).join('')}</select></label>
      <label id="l_pen">${t('momo.penalty')}<select name="penalty_id">${myPens.map(p => `<option value="${p.id}" ${pre.penalty_id === p.id ? 'selected' : ''}>#${p.id} · ${fmt(p.amount)} · ${esc(p.reason)}</option>`).join('')}</select></label>
      <label>${t('momo.phoneNo')}<input name="momo_phone" inputmode="tel" placeholder="${t('momo.phoneDefault')}"></label>
      <button class="act">${t('momo.send')}</button></form>
    <h3>${App.isOfficer() ? t('momo.all') : t('momo.mine')}</h3>` +
    App.table([...(App.isOfficer() ? [t('f.member')] : []), t('momo.receiptNo'), t('momo.ref'), t('f.date'), t('momo.what'), '>' + t('f.amount'), t('f.status'), ''], hist);
  const sync = () => { const p = el.querySelector('#purpose').value; const show = (id, on) => { const e = el.querySelector(id); e.style.display = on ? '' : 'none'; e.querySelectorAll('input,select').forEach(i => i.disabled = !on); };
    show('#l_amount', p !== 'penalty'); show('#l_cycle', p === 'contribution'); show('#l_loan', p === 'repayment'); show('#l_pen', p === 'penalty'); };
  el.querySelector('#purpose').onchange = sync; sync();
  App.form('#f', b => { const body = { purpose: b.purpose, momo_phone: b.momo_phone || undefined };
    if (b.purpose === 'contribution') Object.assign(body, { amount: +b.amount, cycle: +b.cycle });
    if (b.purpose === 'repayment') Object.assign(body, { amount: +b.amount, loan_id: +b.loan_id });
    if (b.purpose === 'penalty') body.penalty_id = +b.penalty_id;
    App.act(() => App.api('momo/request', body), 'toast.momoSent'); });
  el.querySelectorAll('[data-ok]').forEach(b => b.onclick = async () => { const id = b.dataset.ok;
    const r = await App.act(() => App.api(`momo/${id}/respond`, { approve: true, momo_pin: el.querySelector('#pin' + id).value }), null);
    if (r) App.toast(r.status === 'success' ? t('momo.success', { no: r.receipt_no }) : t('momo.failed', { why: r.reason || '' }), r.status !== 'success'); });
  el.querySelectorAll('[data-no]').forEach(b => { b.onclick = () => App.act(() => App.api(`momo/${b.dataset.no}/respond`, { approve: false }), 'toast.declined'); });
  el.querySelectorAll('[data-rc]').forEach(b => b.onclick = () => App.download(`momo/${b.dataset.rc}/receipt.pdf`, `receipt-${b.dataset.rno}.pdf`));
});
