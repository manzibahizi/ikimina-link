// Downloads: PDF statements, group summary, Excel ledger
App.tab('reports', 'tab.reports', el => {
  const { t, esc } = App, off = App.isOfficer(), mine = App.me.address;
  const opts = App.data.members.filter(m => m.active).map(m => `<option value="${m.address}" ${m.address === mine ? 'selected' : ''}>${esc(m.full_name)}</option>`).join('');
  el.innerHTML = `<p class="note">${t('rep.help')}</p><div class="cards">
    <div class="dl"><h3>${t('rep.statement')}</h3><p>${t('rep.statementHelp')}</p>${off ? `<label>${t('f.member')}<select id="who">${opts}</select></label><br>` : ''}<button class="act" id="st">${t('rep.pdf')}</button></div>
    ${off ? `<div class="dl"><h3>${t('rep.summary')}</h3><p>${t('rep.summaryHelp')}</p><button class="act" id="su">${t('rep.pdf')}</button></div>
    <div class="dl"><h3>${t('rep.ledger')}</h3><p>${t('rep.ledgerHelp')}</p><button class="act" id="lg">${t('rep.excel')}</button></div>` : ''}</div>`;
  const who = () => (el.querySelector('#who') || { value: mine }).value;
  el.querySelector('#st').onclick = () => { const n = App.data.members.find(m => m.address === who()); App.download('reports/statement.pdf?member=' + who(), `statement-${(n ? n.full_name : 'member').replace(/\W+/g, '-')}.pdf`); };
  const su = el.querySelector('#su'); if (su) su.onclick = () => App.download('reports/summary.pdf', 'group-summary.pdf');
  const lg = el.querySelector('#lg'); if (lg) lg.onclick = () => App.download('reports/ledger.xlsx', 'ikimina-ledger.xlsx');
});
