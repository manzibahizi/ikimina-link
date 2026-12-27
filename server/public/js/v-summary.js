App.tab('summary', 'tab.summary', el => {
  const { t, fmt, esc } = App, s = App.data.state, mine = App.me.address;
  const my = App.data.members.find(m => m.address === mine) || { saved: 0 };
  const myLoan = App.data.loans.filter(l => l.borrower === mine && l.status === 'Disbursed').reduce((a, l) => a + l.total_due - l.repaid, 0);
  const myPen = App.data.penalties.filter(p => p.member === mine && !p.paid).reduce((a, p) => a + p.amount, 0);
  const rows = App.data.events.slice(0, 10).map(e => `<div class="ev"><span>${t('block')} ${e.block}</span><b>${esc(e.name)}</b><code>${esc(e.tx_hash)}</code></div>`).join('');
  el.innerHTML = `<h3>${t('sum.mine')}</h3><div class="stats">
      <div class="stat"><b>${fmt(my.saved)}</b><span>${t('sum.mySaved')}</span></div>
      <div class="stat"><b>${fmt(myLoan)}</b><span>${t('sum.myLoan')}</span></div>
      <div class="stat"><b>${fmt(myPen)}</b><span>${t('sum.myPenalty')}</span></div></div>
    <h3>${t('sum.group')}</h3><div class="stats">
      <div class="stat"><b>${fmt(s.pool)}</b><span>${t('sum.fund')}</span></div>
      <div class="stat"><b>${fmt(s.totalContributions)}</b><span>${t('sum.saved')}</span></div>
      <div class="stat"><b>${fmt(s.totalDisbursed - s.totalRepaid)}</b><span>${t('sum.onLoan')}</span></div>
      <div class="stat"><b>${fmt(s.totalPayouts)}</b><span>${t('sum.payouts')}</span></div>
      <div class="stat"><b>${s.members}</b><span>${t('sum.people', { n: s.openLoans })}</span></div></div>
    <p class="note">${t('sum.rules', { share: fmt(s.contributionAmount), i: s.interestBps / 100, m: s.maxLoanMultiple, l: s.lateFeeBps / 100 })}</p>
    <h3>${t('sum.events')}</h3>${rows}`;
});
