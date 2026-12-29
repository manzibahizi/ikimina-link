App.tab('summary', 'tab.summary', el => {
  const { t, fmt, esc } = App, s = App.data.state, mine = App.me.address;
  const my = App.data.members.find(m => m.address === mine) || { saved: 0 };
  const myLoan = App.data.loans.filter(l => l.borrower === mine && l.status === 'Disbursed').reduce((a, l) => a + l.total_due - l.repaid, 0);
  const myPen = App.data.penalties.filter(p => p.member === mine && !p.paid).reduce((a, p) => a + p.amount, 0);
  const stat = (value, label) => `<div class="stat"><b>${value}</b><span>${label}</span></div>`;

  const byCycle = {};
  App.data.contributions.forEach(c => { byCycle[c.cycle] = (byCycle[c.cycle] || 0) + c.amount; });
  const cycles = Object.entries(byCycle).slice(-6), top = Math.max(1, ...cycles.map(c => c[1]));
  const bars = cycles.map(([n, v]) => `<div class="meter"><span>#${n}</span><div><i style="width:${v / top * 100}%"></i></div><b>${fmt(v)}</b></div>`).join('') || '<p class="note">—</p>';
  const feed = App.data.events.slice(0, 8).map(e => `<div class="feed" title="${esc(e.tx_hash)}"><span>${esc(e.name.replace(/(?!^)([A-Z])/g, ' $1'))}</span><small>${t('block')} ${e.block}</small></div>`).join('');
  const quick = ['members', 'contributions', 'loans', 'momo', 'reports'].filter(id => App.tabs.some(x => x.id === id && (!x.roles || x.roles.includes(App.me.role))));

  el.innerHTML = `<div class="hero"><span>${t('sum.fund')}</span><b>${fmt(s.pool)}</b><span>${t('sum.rules', { share: fmt(s.contributionAmount), i: s.interestBps / 100, m: s.maxLoanMultiple, l: s.lateFeeBps / 100 })}</span></div>
    <div class="quick">${quick.map(id => `<button type="button" data-go="${id}">${t('tab.' + id)} →</button>`).join('')}</div>
    <h3>${t('sum.group')}</h3><div class="stats">${stat(fmt(s.totalContributions), t('sum.saved'))}${stat(fmt(s.totalDisbursed - s.totalRepaid), t('sum.onLoan'))}${stat(fmt(s.totalPayouts), t('sum.payouts'))}${stat(s.members, t('sum.people', { n: s.openLoans }))}</div>
    <h3>${t('sum.mine')}</h3><div class="stats">${stat(fmt(my.saved), t('sum.mySaved'))}${stat(fmt(myLoan), t('sum.myLoan'))}${stat(fmt(myPen), t('sum.myPenalty'))}</div>
    <div class="grid2"><section class="panel"><h3>${t('tab.contributions')}</h3>${bars}</section><section class="panel"><h3>${t('sum.events')}</h3>${feed}</section></div>`;
  el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => App.go(b.dataset.go));
});