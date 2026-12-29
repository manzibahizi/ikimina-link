// Roles: what each person is responsible for, which menus they see, and what is waiting for them.
// The smart contract is what actually blocks a wrong role; this file makes the screen match it.
(() => {
  const DUTIES = {   // [English, Kinyarwanda]
    Chairperson: [['Register members and give them roles', 'Kwandika abanyamuryango no kubaha inshingano'], ['Approve or reject loans', 'Kwemeza cyangwa kwanga inguzanyo'], ['Charge penalties and late fees', 'Guca ihazabu'], ['Set and approve the payout order', 'Gushyiraho no kwemeza uko basaranganya']],
    Treasurer: [['Record contributions', 'Kwandika imisanzu'], ['Pay out approved loans', 'Gutanga inguzanyo zemejwe'], ['Record loan and penalty payments', 'Kwandika ubwishyu bw’inguzanyo n’ihazabu'], ['Pay the rotation money', 'Gutanga amafaranga yo gusaranganya']],
    Secretary: [['Register new members', 'Kwandika abanyamuryango bashya'], ['Record meetings', 'Kwandika inama']],
    Auditor: [['Check the records against the blockchain', 'Kugenzura ibitabo na blockchain'], ['Download and review reports', 'Gusuzuma raporo']],
    Member: [['Confirm your contributions', 'Kwemeza imisanzu yawe'], ['Request a loan', 'Gusaba inguzanyo'], ['Pay with Mobile Money', 'Kwishyura na Mobile Money']],
  };
  const tr = pair => pair[App.lang === 'rw' ? 1 : 0];
  const find = id => App.tabs.find(x => x.id === id);

  // Menus that only make sense for officers.
  find('members').roles = ['Chairperson', 'Secretary', 'Treasurer', 'Auditor'];
  find('audit').roles = ['Chairperson', 'Auditor'];

  function waiting() {
    const d = App.data, me = App.me, loans = s => d.loans.filter(l => l.status === s).length;
    const list = [[d.contributions.filter(c => c.member === me.address && !c.confirmed).length, ['contributions to confirm', 'imisanzu yo kwemeza'], 'contributions'],
      [d.penalties.filter(p => p.member === me.address && !p.paid).length, ['penalties to pay', 'ihazabu zo kwishyura'], 'penalties']];
    if (me.role === 'Chairperson') list.push([loans('Requested'), ['loans waiting for approval', 'inguzanyo zitegereje kwemezwa'], 'loans']);
    if (me.role === 'Treasurer') list.push([loans('Approved'), ['approved loans to pay out', 'inguzanyo zemejwe zo gutanga'], 'loans']);
    return list.filter(x => x[0] > 0);
  }

  const summary = find('summary'), drawSummary = summary.render;
  summary.render = el => {
    drawSummary(el);
    const tasks = waiting().map(([n, label, go]) => `<button type="button" class="act" data-task="${go}">${n} ${tr(label)} →</button>`).join(' ');
    el.insertAdjacentHTML('afterbegin', `<section class="panel" style="margin-bottom:16px"><h3>${App.role(App.me.role)}: ${tr(['your responsibilities', 'inshingano zawe'])}</h3>
      <ul>${(DUTIES[App.me.role] || DUTIES.Member).map(d => `<li>${tr(d)}</li>`).join('')}</ul>${tasks}</section>`);
    el.querySelectorAll('[data-task]').forEach(b => b.onclick = () => App.go(b.dataset.task));
  };

  // The Chairperson chooses the role when registering someone.
  const members = find('members'), drawMembers = members.render;
  members.render = el => {
    drawMembers(el);
    const button = el.querySelector('#f button.act');
    if (App.me.role !== 'Chairperson' || !button || el.querySelector('#f [name=role]')) return;
    button.insertAdjacentHTML('beforebegin', `<label>${App.t('f.role')}<select name="role">${['Member', 'Treasurer', 'Secretary', 'Auditor'].map(r => `<option value="${r}">${App.role(r)}</option>`).join('')}</select></label>`);
  };
})();