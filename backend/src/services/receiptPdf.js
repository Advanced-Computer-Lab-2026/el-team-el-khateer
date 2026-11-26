const PDFDocument = require('pdfkit');

// Owner: M8 | Req 94 - builds a payment receipt PDF and streams it to the response.
// A paid receipt carries the transaction reference. A deferral confirmation is clearly labelled
// NOT PAID, because nothing was charged: the amount goes to the next installment.

const money = (amount, currency) => `${Number(amount).toFixed(2)} ${currency}`;

exports.streamReceipt = (res, data) => {
  const doc = new PDFDocument({ size: 'A4', margin: 50 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${data.fileName}"`);
  doc.pipe(res);

  doc.fontSize(20).text('GUC Advising', { align: 'center' });
  doc.fontSize(16).text(data.title, { align: 'center' });
  doc.moveDown();
  doc.fontSize(14).fillColor(data.notPaid ? '#b42318' : '#067647').text(data.statusLabel, { align: 'center' });
  doc.fillColor('black').moveDown();

  doc.fontSize(11);
  for (const [label, value] of data.rows) {
    doc.font('Helvetica-Bold').text(`${label}: `, { continued: true });
    doc.font('Helvetica').text(String(value));
  }

  doc.moveDown();
  doc.font('Helvetica-Bold').text('Courses');
  doc.font('Helvetica');
  for (const c of data.courses) {
    doc.text(
      `${c.code} - ${c.name}: ${c.hours} extra hour(s) x ${money(c.pricePerHour, data.currency)} = ${money(c.amount, data.currency)}`
    );
  }

  doc.moveDown();
  doc.font('Helvetica-Bold').fontSize(13).text(`Total: ${money(data.amount, data.currency)}`);

  if (data.note) {
    doc.moveDown();
    doc.font('Helvetica').fontSize(10).text(data.note);
  }

  doc.end();
};