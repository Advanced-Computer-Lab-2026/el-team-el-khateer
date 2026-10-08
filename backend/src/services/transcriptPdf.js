const PDFDocument = require('pdfkit');

function generateTranscriptPdf(res, data) {
  const student = data.student;

  const doc = new PDFDocument({
    margin: 50,
  });

  const filename = `transcript-${student.studentId}-${data.academicYear}.pdf`;

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${filename}"`
  );

  doc.pipe(res);

  // Title
  doc
    .fontSize(20)
    .font('Helvetica-Bold')
    .text('Student Transcript', { align: 'center' });

  doc.moveDown();

  // Student information
  doc.fontSize(11).font('Helvetica');

  doc.text(`Name: ${student.fullName || 'N/A'}`);
  doc.text(`Student ID: ${student.studentId || 'N/A'}`);
  doc.text(`Email: ${student.email || 'N/A'}`);
  doc.text(`Major: ${student.major || 'N/A'}`);
  doc.text(`Academic Year: ${data.academicYear}`);
  doc.text(`Total Credit Hours: ${data.totalCreditHours || 0}`);

  doc.moveDown();

  doc
    .fontSize(14)
    .font('Helvetica-Bold')
    .text('Transcript');

  doc.moveDown();

  if (!data.terms || data.terms.length === 0) {
    doc
      .fontSize(11)
      .font('Helvetica')
      .text('No transcript records found for this academic year.');
  } else {
    data.terms.forEach((term) => {
      doc
        .fontSize(13)
        .font('Helvetica-Bold')
        .text(term.season);

      doc.moveDown(0.3);

      term.courses.forEach((course) => {
        doc
          .fontSize(10)
          .font('Helvetica')
          .text(
            `${course.code || 'N/A'} | ${course.name || 'N/A'} | ` +
              `${course.creditHours || 0} CH | ` +
              `Grade: ${course.grade || 'N/A'} | ` +
              `Status: ${course.status || 'N/A'}`
          );

        doc.moveDown(0.2);
      });

      doc.moveDown(0.5);
    });
  }

  doc.end();
}

module.exports = {
  generateTranscriptPdf,
};