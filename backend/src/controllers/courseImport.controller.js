const Course = require('../models/Course');
const courseValidator = require('../services/courseValidator');
const { parse } = require('csv-parse/sync');

exports.importCourses = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'Please upload a CSV file.' });
    }

    const rawRecords = parse(req.file.buffer, {
      bom: true,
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

      // Use the validator's logic to handle columns correctly via aliases
      const mockRow = {
        line: i + 2,
        cells: rowArray,
        columnOf: {
          code: 0,
          name: 1,
          creditHours: 2,
          type: 3,
          major: 4,
          recommendedSemester: 5,
          offeringSeasons: 6,
          prerequisites: 7
        },
        width: rowArray.length
      };

      const { errors, course } = courseValidator.parseRow(mockRow);

      if (errors.length > 0) {
        results.errors.push(...errors.map(e => `Row ${e.row}: ${e.message}`));
        continue;
      }

      const existingCourse = await Course.findOne({ code: course.code });

      if (existingCourse) {
        existingCourse.set({
          name: course.name,
          creditHours: course.creditHours,
          type: course.type,
          majors: course.majors,
          offeringSeasons: course.offeringSeasons,
          prerequisiteCodes: course.prerequisiteCodes,
          lectureHours: course.lectureHours || 0,
          tutorialHours: course.tutorialHours || 0,
          labHours: course.labHours || 0,
        });
        await existingCourse.save();
        results.updated++;
      } else {
        await Course.create({
          code: course.code,
          name: course.name,
          creditHours: course.creditHours,
          type: course.type,
          faculty: course.faculty || 'MET',
          majors: course.majors,
          offeringSeasons: course.offeringSeasons,
          prerequisiteCodes: course.prerequisiteCodes || [],
          lectureHours: course.lectureHours || 0,
          tutorialHours: course.tutorialHours || 0,
          labHours: course.labHours || 0,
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
