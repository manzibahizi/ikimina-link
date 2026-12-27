// Contributions, Loans and Penalties
App.tab('contributions', 'tab.contributions', el => {
  const { t, esc, fmt } = App, role = App.me.role, mine = App.me.address, s = App.data.state;
  const opts = App.data.members.filter(m => m.role === 'Member' && m.active).map(m => `<option value="${m.address}">${esc(m.full_name)}</option>`).join('');
  const nextCycle = Math.max(1, ...App.data.contributions.map(c => c.cycle));
  el.innerHTML = (role === 'Treasurer' ? `<form id="f"><h3>${t('con.record')}</h3><label>${t('f.member')}<select name="member">${opts}</select></label>
      <label>${t('f.amount')}<input name="amount" type="number" min="1" value="${s.contributionAmount}"></label><label>${t('f.cycle')}<input name="cycle" type="number" min="1" value="${nextCycle}"></label>
      <button class="act">${t('con.recordBtn')}</button></form>` : `<p class="note">${role === 'Member' ? t('con.memberHelp') : t('con.officerHelp')}</p>`) +
    App.table(['#', t('f.member'), '>' + t('f.amount'), t('f.cycle'), t('f.date'), t('con.confirmed'), t('f.tx')], App.data.contributions.map(c =>
      `<tr><td>${c.id}</td><td>${esc(c.full_name)}</td><td class="n">${fmt(c.amount)}</td><td>${c.cycle}</td><td>${App.when(c.ts)}</td>
       <td>${c.confirmed ? App.tag(t('status.Confirmed')) : c.member === mine ? `<button class="act small" data-c="${c.id}">${t('btn.confirm')}</button>` : App.status('pending')}</td><td class="hash">${App.short(c.tx_hash)}</td></tr>`));
  App.form('#f', b => App.act(() => App.api('contributions', { member: b.member, amount: +b.amount, cycle: +b.cycle })));
  el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => App.act(() => App.api(`contributions/${b.dataset.c}/confirm`, {}), 'toast.confirmed'));
});

App.tab('loans', 'tab.loans', el => {
  const { t, esc, fmt } = App, role = App.me.role, mine = App.me.address, s = App.data.state, me = App.data.members.find(m => m.address === mine);
  const overdue = l => l.status === 'Disbursed' && l.due_at && l.due_at < s.chainTime;
  const rows = App.data.loans.map(l => {
    let a = '';
    if (role === 'Chairperson' && l.status === 'Requested') a += `<button class="act small" data-l="approve" data-id="${l.id}">${t('btn.approve')}</button><button class="act small warn" data-l="reject" data-id="${l.id}">${t('btn.reject')}</button>`;
    if (role === 'Chairperson' && overdue(l)) a += `<button class="act small warn" data-l="late-fee" data-id="${l.id}">${t('loan.lateFee')}</button>`;
    if (role === 'Treasurer' && l.status === 'Approved') a += `<button class="act small" data-l="disburse" data-id="${l.id}">${t('loan.payout')}</button>`;
    if (role === 'Treasurer' && l.status === 'Disbursed') a += `<input type="number" min="1" placeholder="${t('f.amount')}" style="width:100px;margin:0" id="r${l.id}"><button class="act small" data-l="repay" data-id="${l.id}">${t('loan.repay')}</button>`;
    if (l.borrower === mine && l.status === 'Disbursed') a += `<button class="act small ghost" data-momo="${l.id}" data-left="${l.total_due - l.repaid}">${t('loan.payMomo')}</button>`;
    return `<tr><td>${l.id}</td><td>${esc(l.full_name)}</td><td class="n">${fmt(l.principal)}</td><td class="n">${fmt(l.total_due)}${l.late_fees ? `<br><span class="hash">${t('loan.incLate', { n: fmt(l.late_fees) })}</span>` : ''}</td><td class="n">${fmt(l.repaid)}</td>
      <td>${l.due_at ? App.day(l.due_at) : '-'}</td><td>${App.status(l.status)} ${overdue(l) ? App.status('Overdue') : ''}${l.reason ? `<br><span class="hash">${esc(l.reason)}</span>` : ''}</td><td><div class="btns">${a}</div></td></tr>`; });
  el.innerHTML = (role === 'Member' ? `<form id="f"><h3>${t('loan.request')}</h3><p class="note" style="grid-column:1/-1;margin:0">${t('loan.limit', { saved: fmt(me ? me.saved : 0), max: fmt((me ? me.saved : 0) * s.maxLoanMultiple) })}</p>
      <label>${t('f.amount')}<input name="amount" type="number" min="1" required></label><label>${t('f.months')}<input name="months" type="number" min="1" max="24" value="3"></label><button class="act">${t('loan.requestBtn')}</button></form>` : '') +
    (role === 'Chairperson' && App.cfg.timeTravel ? `<p class="note"><button class="link" id="tt">${t('loan.timeTravel')}</button> ${t('loan.timeTravelHelp')}</p>` : '') +
    App.table(['#', t('f.borrower'), '>' + t('loan.loan'), '>' + t('loan.toRepay'), '>' + t('loan.repaid'), t('loan.due'), t('f.status'), ''], rows);
  App.form('#f', b => App.act(() => App.api('loans', { amount: +b.amount, months: +b.months }), 'toast.requested'));
  const tt = el.querySelector('#tt'); if (tt) tt.onclick = () => App.act(() => App.api('dev/advance-time', { days: 40 }), 'toast.clock');
  el.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { const id = b.dataset.id, k = b.dataset.l;
    App.act(() => App.api(`loans/${id}/${k}`, k === 'repay' ? { amount: +el.querySelector('#r' + id).value } : k === 'reject' ? { reason: t('loan.rejectReason') } : {})); });
  el.querySelectorAll('[data-momo]').forEach(b => b.onclick = () => { App.momoPrefill = { purpose: 'repayment', loan_id: +b.dataset.momo, amount: +b.dataset.left }; App.go('momo'); });
});

App.tab('penalties', 'tab.penalties', el => {
  const { t, esc, fmt } = App, role = App.me.role, mine = App.me.address;
  const opts = App.data.members.filter(m => m.active).map(m => `<option value="${m.address}">${esc(m.full_name)}</option>`).join('');
  el.innerHTML = (role === 'Chairperson' ? `<form id="f"><h3>${t('pen.charge')}</h3><label>${t('f.member')}<select name="member">${opts}</select></label>
      <label>${t('f.amount')}<input name="amount" type="number" min="1" required></label><label>${t('f.reason')}<input name="reason" required maxlength="200"></label><button class="act">${t('pen.chargeBtn')}</button></form>` : `<p class="note">${t('pen.help')}</p>`) +
    App.table(['#', t('f.member'), '>' + t('f.amount'), t('f.reason'), t('f.date'), t('f.status'), ''], App.data.penalties.map(p => {
      let a = ''; if (role === 'Treasurer' && !p.paid) a = `<button class="act small" data-p="${p.id}">${t('pen.recordPay')}</button>`;
      if (p.member === mine && !p.paid) a = `<button class="act small ghost" data-momo="${p.id}">${t('loan.payMomo')}</button>`;
      return `<tr><td>${p.id}</td><td>${esc(p.full_name)}</td><td class="n">${fmt(p.amount)}</td><td>${esc(p.reason)}</td><td>${App.day(p.ts)}</td><td>${App.status(p.paid ? 'Paid' : 'Unpaid')}</td><td>${a}</td></tr>`; }));
  App.form('#f', b => App.act(() => App.api('penalties', { member: b.member, amount: +b.amount, reason: b.reason }), 'toast.penalty'));
  el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => App.act(() => App.api(`penalties/${b.dataset.p}/pay`, {})));
  el.querySelectorAll('[data-momo]').forEach(b => b.onclick = () => { App.momoPrefill = { purpose: 'penalty', penalty_id: +b.dataset.momo }; App.go('momo'); });
});
