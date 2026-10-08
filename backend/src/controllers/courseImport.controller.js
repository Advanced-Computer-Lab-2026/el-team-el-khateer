const Course = require('../models/Course');
  const csvValidator = require('../services/csvValidator');
  const { parse } = require('csv-parse/sync');

  exports.importCourses = async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'Please upload a CSV file.' });
      }

      const rawRecords = parse(req.file.buffer, {
        skip_empty_lines: true,
        trim: true,
        relax_column_count: true,
        delimiter: req.file.buffer.toString().includes(';') ? ';' : ',',
      });

      const dataRows = rawRecords.slice(1);

      const results = {
        imported: 0,
        updated: 0,
        errors: []
      };

      for (let i = 0; i < dataRows.length; i++) {
        const rowArray = dataRows[i];

        if (rowArray.length < 4) {
          results.errors.push(`Row ${i + 2}: Missing columns. Expected 4, got ${rowArray.length}.`);
          continue;
        }

        const row = {
          code: rowArray[0],
          name: rowArray[1],
          creditHours: rowArray[2],
          type: rowArray[3],
        };

        const validation = csvValidator.validateCourseRow(row, i + 2);

        if (!validation.isValid) {
          results.errors.push(...validation.errors);
          continue;
        }

        const course = await Course.findOne({ code: row.code });

        if (course) {
          course.set({
            name: row.name,
            creditHours: parseInt(row.creditHours),
            type: row.type.toLowerCase(),
          });
          await course.save();
          results.updated++;
        } else {
          // We provide concrete defaults here to satisfy the Model's 'required' validation
          await Course.create({
            code: row.code,
            name: row.name,
            creditHours: parseInt(row.creditHours),
            type: row.type.toLowerCase(),
            faculty: 'MET',
            majors: [{ major: 'CS', recommendedSemester: 1 }], // Default to satisfy model
            offeringSeasons: ['Winter'],                      // Default to satisfy model
            prerequisites: [],
            lectureHours: 0,
            tutorialHours: 0,
            labHours: 0,
          });
          results.imported++;
        }
      }

      res.json({
        message: 'Import process completed',
        summary: results
      });

    } catch (error) {
      console.error('Import Error:', error);
      res.status(500).json({ message: 'Internal server error: ' + error.message });
    }
  };