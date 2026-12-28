// PDF and Excel reports. Every report states whether the database matched the blockchain at the time it was made.
const PDFDocument = require('pdfkit'), ExcelJS = require('exceljs');
const db = require('./db'), verify = require('./verify');
const { deployment } = require('./chain');
const fmt = n => Number(n || 0).toLocaleString('en-US') + ' RWF';
const day = t => t ? new Date(t * 1000).toISOString().slice(0, 10) : '-';
const short = h => h ? h.slice(0, 10) + '…' : '-';
const GREEN = '#1F5B3A', GREY = '#5C6B63', RED = '#B3261E';

function pdf(res, filename, size = 'A4') {
  const doc = new PDFDocument({ size, margin: 40, bufferPages: true, info: { Title: filename, Creator: 'IkiminaLink' } });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${filename}"` });
  doc.pipe(res); return doc;
}
function head(doc, title, state) {
  doc.fillColor(GREEN).font('Helvetica-Bold').fontSize(18).text('IkiminaLink Smart Savings');
  doc.fillColor('#000').fontSize(14).text(title);
  doc.font('Helvetica').fontSize(9).fillColor(GREY).text(`${state.groupName}  |  Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`);
  doc.text(`Smart contract: ${deployment().address}`).moveDown(0.8).fillColor('#000');
}
function section(doc, text) { if (doc.y > 700) doc.addPage(); doc.moveDown(0.6).font('Helvetica-Bold').fontSize(11).fillColor(GREEN).text(text).moveDown(0.3).fillColor('#000').font('Helvetica').fontSize(9); }
function table(doc, cols, rows) {
  const x0 = doc.page.margins.left; const line = (cells, bold) => {
    if (doc.y > 770) doc.addPage();
    const y = doc.y; let x = x0; doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5).fillColor(bold ? GREY : '#000');
    cols.forEach((c, i) => { doc.text(String(cells[i] ?? ''), x, y, { width: c.w - 4, align: c.right ? 'right' : 'left', lineBreak: false, ellipsis: true }); x += c.w; });
    doc.y = y + 14; doc.moveTo(x0, doc.y - 2).lineTo(x0 + cols.reduce((a, c) => a + c.w, 0), doc.y - 2).strokeColor('#D3DCD6').lineWidth(0.5).stroke(); };
  line(cols.map(c => c.label), true);
  if (!rows.length) { doc.font('Helvetica-Oblique').fillColor(GREY).text('None', x0, doc.y); doc.fillColor('#000'); }
  rows.forEach(r => line(r, false)); doc.x = x0;
}
async function seal(doc) {
  const v = await verify();
  section(doc, 'Blockchain verification');
  doc.fillColor(v.ok ? GREEN : RED).font('Helvetica-Bold').text(v.ok ? 'Records in the database match the blockchain.' : `${v.issues.length} record(s) DIFFER from the blockchain:`);
  doc.font('Helvetica').fillColor('#000'); v.issues.slice(0, 8).forEach(i => doc.text('- ' + i.detail));
  const n = doc.bufferedPageRange().count;
  for (let i = 0; i < n; i++) { doc.switchToPage(i); doc.font('Helvetica').fontSize(8).fillColor(GREY).text(`Page ${i + 1} of ${n}`, 40, doc.page.height - 30, { align: 'center', width: doc.page.width - 80, lineBreak: false }); }
  doc.end();
}
const stateOf = () => { const c = require('./chain').reader(); return c.groupName().then(groupName => ({ groupName })); };
const PURPOSE = { contribution: 'Contribution', repayment: 'Loan repayment', penalty: 'Penalty payment' };

module.exports = (app, { wrap, OFFICERS }) => {
  const officerOnly = req => { if (!OFFICERS.includes(req.user.role)) { const e = new Error('Only officers can download group reports'); e.status = 403; throw e; } };
  const send = fn => async (req, res) => { try { await fn(req, res); } catch (e) { if (!res.headersSent) res.status(e.status || 400).json({ error: e.message }); else res.end(); } };

  app.get('/api/reports/statement.pdf', send(async (req, res) => {
    const addr = String(req.query.member || req.user.address).toLowerCase();
    if (addr !== req.user.address && !OFFICERS.includes(req.user.role)) { const e = new Error('You can only download your own statement'); e.status = 403; throw e; }
    const m = await db.prepare('SELECT * FROM members WHERE address=?').get(addr); if (!m) throw new Error('Member not found');
    const st = await stateOf(), doc = pdf(res, `statement-${m.full_name.replace(/\W+/g, '-')}.pdf`);
    head(doc, 'Member statement', st);
    doc.font('Helvetica-Bold').fontSize(11).text(m.full_name).font('Helvetica').fontSize(9).text(`Role: ${m.role}   |   Phone: ${m.phone}   |   Wallet: ${m.address}`);
    const C = await db.prepare('SELECT * FROM contributions WHERE member=? ORDER BY id').all(addr), Lo = await db.prepare('SELECT * FROM loans WHERE borrower=? ORDER BY id').all(addr);
    const P = await db.prepare('SELECT * FROM penalties WHERE member=? ORDER BY id').all(addr), Po = await db.prepare('SELECT * FROM payouts WHERE beneficiary=? AND paid=1').all(addr);
    const saved = C.reduce((a, c) => a + c.amount, 0), owed = Lo.filter(l => l.status === 'Disbursed').reduce((a, l) => a + l.total_due - l.repaid, 0), unpaid = P.filter(p => !p.paid).reduce((a, p) => a + p.amount, 0);
    section(doc, 'Summary'); doc.text(`Total saved: ${fmt(saved)}     Loan balance owed: ${fmt(owed)}     Penalties unpaid: ${fmt(unpaid)}     Rotation payouts received: ${fmt(Po.reduce((a, p) => a + p.amount, 0))}`);
    section(doc, 'Contributions'); table(doc, [{ label: '#', w: 30 }, { label: 'Cycle', w: 45 }, { label: 'Date', w: 80 }, { label: 'Amount', w: 100, right: true }, { label: 'Confirmed by member', w: 120 }, { label: 'Transaction', w: 130 }], C.map(c => [c.id, c.cycle, day(c.ts), fmt(c.amount), c.confirmed ? 'Yes' : 'Not yet', short(c.tx_hash)]));
    section(doc, 'Loans'); table(doc, [{ label: '#', w: 30 }, { label: 'Loan', w: 90, right: true }, { label: 'To repay', w: 90, right: true }, { label: 'Repaid', w: 90, right: true }, { label: 'Due date', w: 70 }, { label: 'Status', w: 80 }, { label: 'Transaction', w: 80 }], Lo.map(l => [l.id, fmt(l.principal), fmt(l.total_due), fmt(l.repaid), day(l.due_at), l.status, short(l.tx_hash)]));
    section(doc, 'Penalties'); table(doc, [{ label: '#', w: 30 }, { label: 'Date', w: 70 }, { label: 'Amount', w: 90, right: true }, { label: 'Reason', w: 240 }, { label: 'Status', w: 90 }], P.map(p => [p.id, day(p.ts), fmt(p.amount), p.reason, p.paid ? 'Paid' : 'Unpaid']));
    section(doc, 'Mobile Money payments (simulated)'); table(doc, [{ label: 'Receipt', w: 80 }, { label: 'Date', w: 70 }, { label: 'For', w: 110 }, { label: 'Amount', w: 90, right: true }, { label: 'Status', w: 70 }, { label: 'Reference', w: 110 }], (await db.prepare('SELECT * FROM momo_payments WHERE member=? ORDER BY id').all(addr)).map(p => [p.receipt_no || '-', day(p.created_at), PURPOSE[p.purpose], fmt(p.amount), p.status, p.ref]));
    await seal(doc);
  }));

  app.get('/api/reports/summary.pdf', send(async (req, res) => {
    officerOnly(req);
    const c = require('./chain').reader(), st = await stateOf(), doc = pdf(res, 'group-summary.pdf');
    head(doc, 'Group financial summary', st);
    const [pool, tc, td, tr, tp, tpay] = (await Promise.all([c.poolBalance(), c.totalContributions(), c.totalDisbursed(), c.totalRepaid(), c.totalPenaltiesPaid(), c.totalPayouts()])).map(Number);
    section(doc, 'Group fund (read from the blockchain)');
    table(doc, [{ label: 'Item', w: 300 }, { label: 'Amount', w: 150, right: true }], [['Contributions saved', fmt(tc)], ['Loan repayments received (with interest and late fees)', fmt(tr)], ['Penalties paid', fmt(tp)], ['Loans given out', fmt(-td)], ['Rotation payouts', fmt(-tpay)], ['Available in the fund', fmt(pool)]]);
    section(doc, 'Members'); table(doc, [{ label: 'Name', w: 170 }, { label: 'Role', w: 90 }, { label: 'Saved', w: 100, right: true }, { label: 'Loan balance', w: 100, right: true }, { label: 'Penalties unpaid', w: 90, right: true }],
      await Promise.all((await db.prepare("SELECT * FROM members WHERE active=1 ORDER BY wallet_index NULLS FIRST").all()).map(async m => {
        const sum = async q => fmt((await db.prepare(q).get(m.address)).s);
        return [m.full_name, m.role, await sum('SELECT SUM(amount) s FROM contributions WHERE member=?'),
          await sum("SELECT SUM(total_due-repaid) s FROM loans WHERE borrower=? AND status='Disbursed'"), await sum('SELECT SUM(amount) s FROM penalties WHERE member=? AND paid=0')];
      })));
    section(doc, 'Loans'); table(doc, [{ label: '#', w: 25 }, { label: 'Borrower', w: 130 }, { label: 'Loan', w: 80, right: true }, { label: 'To repay', w: 80, right: true }, { label: 'Repaid', w: 80, right: true }, { label: 'Due', w: 65 }, { label: 'Status', w: 65 }],
      (await db.prepare('SELECT l.*, m.full_name FROM loans l JOIN members m ON m.address=l.borrower ORDER BY l.id').all()).map(l => [l.id, l.full_name, fmt(l.principal), fmt(l.total_due), fmt(l.repaid), day(l.due_at), l.status]));
    section(doc, 'Rotation (gusaranganya)'); table(doc, [{ label: 'Cycle', w: 50 }, { label: 'Beneficiary', w: 200 }, { label: 'Amount', w: 100, right: true }, { label: 'Status', w: 100 }, { label: 'Transaction', w: 90 }],
      (await db.prepare('SELECT p.*, m.full_name FROM payouts p JOIN members m ON m.address=p.beneficiary ORDER BY cycle').all()).map(p => [p.cycle, p.full_name, fmt(p.amount), p.paid ? 'Paid' : 'Approved', short(p.tx_hash)]));
    await seal(doc);
  }));

  app.get('/api/momo/:id/receipt.pdf', send(async (req, res) => {
    const p = await db.prepare('SELECT p.*, m.full_name FROM momo_payments p JOIN members m ON m.address=p.member WHERE p.id=?').get(+req.params.id);
    if (!p || (p.member !== req.user.address && !OFFICERS.includes(req.user.role))) throw new Error('Payment not found');
    const doc = pdf(res, `receipt-${p.receipt_no || p.ref}.pdf`, 'A5');
    doc.fillColor(GREEN).font('Helvetica-Bold').fontSize(16).text('IkiminaLink');
    doc.fillColor('#000').fontSize(12).text(p.status === 'success' ? 'Payment receipt' : 'Payment record (not completed)').moveDown(0.5);
    doc.font('Helvetica').fontSize(10);
    [['Receipt no.', p.receipt_no || '-'], ['Reference', p.ref], ['Date', new Date((p.completed_at || p.created_at) * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'], ['Paid by', p.full_name], ['Mobile Money number', p.phone],
      ['Payment for', PURPOSE[p.purpose] + (p.cycle ? ` (cycle ${p.cycle})` : p.loan_id !== null ? ` (loan #${p.loan_id})` : p.penalty_id !== null ? ` (penalty #${p.penalty_id})` : '')], ['Amount', fmt(p.amount)], ['Status', p.status.toUpperCase() + (p.reason ? ' - ' + p.reason : '')]]
      .forEach(([k, v]) => { doc.font('Helvetica-Bold').text(k, { continued: true, width: 330 }).font('Helvetica').text('   ' + v); });
    doc.moveDown().font('Helvetica-Bold').text('Recorded on the blockchain').font('Helvetica').fontSize(8).text(`Transaction: ${p.tx_hash || '-'}`).text(`Contract: ${deployment().address}`);
    doc.moveDown(2).fillColor(RED).fontSize(9).text('SIMULATED PAYMENT: no real money was moved. This receipt shows how a Mobile Money collection would be recorded.', { width: 330 });
    doc.end();
  }));

  app.get('/api/reports/ledger.xlsx', send(async (req, res) => {
    officerOnly(req);
    const wb = new ExcelJS.Workbook(); wb.creator = 'IkiminaLink'; wb.created = new Date();
    const v = await verify(), c = require('./chain').reader();
    const sheet = (name, cols, rows) => { const ws = wb.addWorksheet(name); ws.columns = cols.map(([header, key, width]) => ({ header, key, width })); ws.addRows(rows);
      ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F5B3A' } }; ws.views = [{ state: 'frozen', ySplit: 1 }]; ws.autoFilter = { from: 'A1', to: { row: 1, column: cols.length } }; return ws; };
    sheet('Summary', [['Item', 'k', 42], ['Value', 'v', 40]], [['Group', await c.groupName()], ['Smart contract', deployment().address], ['Generated (UTC)', new Date().toISOString()], ['Ledger matches blockchain', v.ok ? 'YES' : `NO - ${v.issues.length} differences`],
      ['Contributions saved (RWF)', Number(await c.totalContributions())], ['Loans given (RWF)', Number(await c.totalDisbursed())], ['Repaid (RWF)', Number(await c.totalRepaid())], ['Penalties paid (RWF)', Number(await c.totalPenaltiesPaid())], ['Rotation payouts (RWF)', Number(await c.totalPayouts())], ['Fund available (RWF)', Number(await c.poolBalance())]]);
    sheet('Members', [['Name', 'full_name', 28], ['Role', 'role', 14], ['Phone', 'phone', 14], ['Active', 'active', 8], ['Wallet', 'address', 46]], await db.prepare('SELECT * FROM members ORDER BY wallet_index NULLS FIRST').all());
    sheet('Contributions', [['#', 'id', 6], ['Member', 'full_name', 28], ['Cycle', 'cycle', 8], ['Amount (RWF)', 'amount', 14], ['Date', 'date', 12], ['Confirmed', 'confirmed', 10], ['Transaction', 'tx_hash', 68]],
      (await db.prepare('SELECT c.*, m.full_name FROM contributions c JOIN members m ON m.address=c.member ORDER BY c.id').all()).map(r => ({ ...r, date: day(r.ts), confirmed: r.confirmed ? 'Yes' : 'No' })));
    sheet('Loans', [['#', 'id', 6], ['Borrower', 'full_name', 28], ['Loan (RWF)', 'principal', 14], ['To repay (RWF)', 'total_due', 15], ['Repaid (RWF)', 'repaid', 14], ['Late fees (RWF)', 'late_fees', 15], ['Months', 'months', 8], ['Due date', 'due', 12], ['Status', 'status', 12], ['Transaction', 'tx_hash', 68]],
      (await db.prepare('SELECT l.*, m.full_name FROM loans l JOIN members m ON m.address=l.borrower ORDER BY l.id').all()).map(r => ({ ...r, due: day(r.due_at) })));
    sheet('Repayments', [['Loan #', 'loan_id', 8], ['Amount (RWF)', 'amount', 14], ['Remaining (RWF)', 'remaining', 16], ['Date', 'date', 12], ['Transaction', 'tx_hash', 68]], (await db.prepare('SELECT * FROM repayments ORDER BY id').all()).map(r => ({ ...r, date: day(r.ts) })));
    sheet('Penalties', [['#', 'id', 6], ['Member', 'full_name', 28], ['Amount (RWF)', 'amount', 14], ['Reason', 'reason', 40], ['Date', 'date', 12], ['Paid', 'paid', 8]], (await db.prepare('SELECT p.*, m.full_name FROM penalties p JOIN members m ON m.address=p.member ORDER BY p.id').all()).map(r => ({ ...r, date: day(r.ts), paid: r.paid ? 'Yes' : 'No' })));
    sheet('Rotation', [['Cycle', 'cycle', 8], ['Beneficiary', 'full_name', 28], ['Amount (RWF)', 'amount', 14], ['Status', 'status', 10], ['Transaction', 'tx_hash', 68]], (await db.prepare('SELECT p.*, m.full_name FROM payouts p JOIN members m ON m.address=p.beneficiary ORDER BY cycle').all()).map(r => ({ ...r, status: r.paid ? 'Paid' : 'Approved' })));
    sheet('MoMo payments', [['Receipt', 'receipt_no', 12], ['Reference', 'ref', 20], ['Member', 'full_name', 28], ['For', 'purpose', 14], ['Amount (RWF)', 'amount', 14], ['Status', 'status', 10], ['Date', 'date', 12]], (await db.prepare('SELECT p.*, m.full_name FROM momo_payments p JOIN members m ON m.address=p.member ORDER BY p.id').all()).map(r => ({ ...r, date: day(r.created_at) })));
    sheet('Audit log', [['Date', 'date', 12], ['Check', 'kind', 22], ['Result', 'result', 10], ['Note', 'note', 70]], (await db.prepare('SELECT * FROM audit_flags ORDER BY id').all()).map(r => ({ ...r, date: day(r.ts), result: r.ok ? 'Passed' : 'Failed' })));
    res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="ikimina-ledger.xlsx"' });
    await wb.xlsx.write(res); res.end();
  }));
};
