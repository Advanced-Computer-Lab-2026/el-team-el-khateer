// Owner: M10 - Requirement 56 - Transcript PDF
const PDFDocument = require('pdfkit');

// Same columns as the transcript shown on screen (components/TranscriptTable.jsx).
const columns = [
  { label: 'Course', x: 50, width: 60, value: (c) => c.code },
  { label: 'Name', x: 110, width: 170, value: (c) => c.name },
  { label: 'Hours', x: 280, width: 35, value: (c) => c.creditHours },
  { label: 'Grade', x: 315, width: 40, value: (c) => c.grade },
  { label: '1st makeup', x: 355, width: 55, value: (c) => c.firstMakeupGrade || '-' },
  { label: '2nd makeup', x: 410, width: 55, value: (c) => c.secondMakeupGrade || '-' },
  { label: 'Final', x: 465, width: 35, value: (c) => c.finalGrade },
  { label: 'Result', x: 500, width: 60, value: (c) => c.result },
];

function drawRow(doc, y, font, getText) {
  doc.font(font).fontSize(9);
  const height = Math.max(
    ...columns.map((col) => doc.heightOfString(String(getText(col) ?? ''), { width: col.width - 4 }))
  );
  columns.forEach((col) => {
    doc.text(String(getText(col) ?? ''), col.x, y, { width: col.width - 4 });
  });
  return y + height + 5;
}

function generateTranscriptPdf(res, data) {
  const student = data.student;

  const doc = new PDFDocument({ margin: 50, size: 'A4' });

  const filename = `transcript-${student.studentId}-${data.academicYear}.pdf`;

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

  doc.pipe(res);

  doc.fontSize(20).font('Helvetica-Bold').text('Student Transcript', { align: 'center' });
  doc.moveDown();

  doc.fontSize(11).font('Helvetica');
  doc.text(`Name: ${student.fullName || 'N/A'}`);
  doc.text(`Student ID: ${student.studentId || 'N/A'}`);
  doc.text(`Email: ${student.email || 'N/A'}`);
  doc.text(`Major: ${student.major || 'N/A'}`);
  doc.text(`Academic Year: ${data.academicYear || 'N/A'}`);
  doc.text(`Total Credit Hours: ${data.totalCreditHours || 0}`);
  doc.moveDown();

  if (!data.terms || data.terms.length === 0) {
    doc.text('No transcript records found for this academic year.');
    doc.end();
    return;
  }

  const bottom = doc.page.height - doc.page.margins.bottom;

  data.terms.forEach((term) => {
    if (doc.y > bottom - 80) doc.addPage();

    doc
      .fontSize(13)
      .font('Helvetica-Bold')
      .text(`${term.season} ${data.academicYear} (${term.creditHours} credit hours)`, 50);
    doc.moveDown(0.4);

    let y = drawRow(doc, doc.y, 'Helvetica-Bold', (col) => col.label);
    doc.moveTo(50, y - 3).lineTo(560, y - 3).stroke();

    term.courses.forEach((course) => {
      if (y > bottom - 30) {
        doc.addPage();
        y = drawRow(doc, doc.y, 'Helvetica-Bold', (col) => col.label);
      }
      y = drawRow(doc, y, 'Helvetica', (col) => col.value(course));
    });

    doc.x = 50;
    doc.y = y + 10;
  });

  doc.end();
}

module.exports = {
  generateTranscriptPdf,
};
