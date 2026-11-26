// Owner: M7 - requirement 128 (import courses from a CSV file).
// All or nothing: every row is checked first, and nothing is written unless the whole file is valid.
const mongoose = require('mongoose');
const Course = require('../models/Course');
const { HttpError } = require('../middleware/errorHandler');
const { readCsv, validateRows } = require('../services/courseValidator');

// Prerequisite codes that exist neither in the catalogue nor in the file, and prerequisite cycles.
// `courses` are the parsed rows; the catalogue is only consulted for codes the file does not define.
async function checkPrerequisites(courses, fileCodes) {
  const errors = [];

  const wanted = new Set();
  courses.forEach((c) => c.prerequisiteCodes.forEach((p) => { if (!fileCodes.has(p)) wanted.add(p); }));
  const existing = wanted.size
    ? await Course.find({ code: { $in: [...wanted] } }).select('code').lean()
    : [];
  const known = new Set(existing.map((c) => c.code));

  courses.forEach((c) => {
    c.prerequisiteCodes.forEach((p) => {
      if (!fileCodes.has(p) && !known.has(p)) {
        errors.push({
          row: c.line,
          code: c.code,
          field: 'prerequisites',
          message: `Unknown prerequisite ${p}. It is neither in the catalogue nor defined in this file.`,
        });
      }
    });
  });

  // Cycles: A needs B needs A would make both impossible to take. The file's rows replace the catalogue's.
  const graph = new Map();
  const others = await Course.find({ code: { $nin: [...fileCodes] } }).select('code prerequisites').populate('prerequisites', 'code').lean();
  others.forEach((c) => graph.set(c.code, (c.prerequisites || []).map((p) => p.code)));
  courses.forEach((c) => graph.set(c.code, c.prerequisiteCodes));

  const state = new Map(); // 1 = on the current path, 2 = done
  const reported = new Set();
  const lineOf = new Map(courses.map((c) => [c.code, c.line]));
  function visit(code, path) {
    state.set(code, 1);
    for (const next of graph.get(code) || []) {
      if (state.get(next) === 1) {
        const cycle = [...path.slice(path.indexOf(next)), next];
        const first = cycle.find((x) => lineOf.has(x));
        if (first && !reported.has(first)) {
          reported.add(first);
          errors.push({
            row: lineOf.get(first),
            code: first,
            field: 'prerequisites',
            message: `Prerequisites form a cycle: ${cycle.join(' -> ')}.`,
          });
        }
      } else if (!state.has(next) && graph.has(next)) {
        visit(next, [...path, next]);
      }
    }
    state.set(code, 2);
  }
  for (const c of courses) if (!state.has(c.code)) visit(c.code, [c.code]);

  return errors;
}

// Applies the validated rows. Documents are validated by Mongoose before the first write, and if a write still
// fails the earlier ones are undone, so the catalogue never ends up half imported.
async function applyCourses(courses) {
  const existing = await Course.find({ code: { $in: courses.map((c) => c.code) } });
  const byCode = new Map(existing.map((c) => [c.code, c]));

  // Create the ids of new courses first, so prerequisites can point at courses created in the same file.
  const idOf = new Map(existing.map((c) => [c.code, c._id]));
  courses.forEach((c) => { if (!idOf.has(c.code)) idOf.set(c.code, new mongoose.Types.ObjectId()); });

  const lookup = new Map();
  const needed = new Set();
  courses.forEach((c) => c.prerequisiteCodes.forEach((p) => { if (!idOf.has(p)) needed.add(p); }));
  if (needed.size) {
    (await Course.find({ code: { $in: [...needed] } }).select('code').lean()).forEach((c) => lookup.set(c.code, c._id));
  }
  const prereqId = (code) => idOf.get(code) || lookup.get(code);

  const jobs = [];
  for (const c of courses) {
    const fields = {
      name: c.name,
      creditHours: c.creditHours,
      type: c.type,
      majors: c.majors, // includes each major's recommended semester
      offeringSeasons: c.offeringSeasons,
      prerequisites: c.prerequisiteCodes.map(prereqId),
    };
    ['faculty', 'lectureHours', 'tutorialHours', 'labHours'].forEach((f) => {
      if (c[f] !== undefined) fields[f] = c[f];
    });

    const current = byCode.get(c.code);
    let doc;
    if (current) {
      doc = current;
      jobs.push({ doc, created: false, snapshot: current.toObject() });
      doc.set(fields);
    } else {
      doc = new Course({ _id: idOf.get(c.code), code: c.code, ...fields });
      jobs.push({ doc, created: true });
    }
    jobs[jobs.length - 1].line = c.line;
  }

  // Mongoose validation of every document before anything is written.
  const errors = [];
  for (const job of jobs) {
    try {
      await job.doc.validate();
    } catch (err) {
      Object.values(err.errors || {}).forEach((e) =>
        errors.push({ row: job.line, code: job.doc.code, field: e.path || null, message: e.message })
      );
      if (!err.errors) errors.push({ row: job.line, code: job.doc.code, field: null, message: err.message });
    }
  }
  if (errors.length) return { errors };

  const done = [];
  try {
    for (const job of jobs) {
      await job.doc.save();
      done.push(job);
    }
  } catch (err) {
    for (const job of done.reverse()) {
      try {
        if (job.created) await Course.deleteOne({ _id: job.doc._id });
        else await Course.replaceOne({ _id: job.doc._id }, job.snapshot);
      } catch (undoError) {
        console.error('[courseImport] could not undo a row:', undoError);
      }
    }
    throw err;
  }

  return {
    errors: [],
    imported: jobs.filter((j) => j.created).length,
    updated: jobs.filter((j) => !j.created).length,
  };
}

// POST /api/courses/import   (administrator only)   multipart field "file"
exports.importCourses = async (req, res, next) => {
  try {
    if (!req.file) throw new HttpError(400, 'Please upload a CSV file.');

    let rows;
    try {
      rows = readCsv(req.file.buffer);
    } catch (err) {
      // Wrong header / empty / unreadable file: nothing to import, say which columns are missing.
      if (err instanceof HttpError) {
        return res.status(err.status).json({
          message: `${err.message} No courses were imported.`,
          missingColumns: err.missingColumns || [],
          imported: 0,
          updated: 0,
          errors: [],
        });
      }
      throw err;
    }

    const { courses, errors, fileCodes } = validateRows(rows);
    errors.push(...(await checkPrerequisites(courses, fileCodes)));

    let result = { errors };
    if (errors.length === 0) result = await applyCourses(courses);

    if (result.errors.length > 0) {
      const sorted = [...result.errors].sort((a, b) => a.row - b.row);
      return res.status(422).json({
        message: `The file has ${sorted.length} error(s). No courses were imported. Correct the file and upload it again.`,
        imported: 0,
        updated: 0,
        errors: sorted,
      });
    }

    res.json({
      message: `Import complete: ${result.imported} created, ${result.updated} updated.`,
      imported: result.imported,
      updated: result.updated,
      errors: [],
    });
  } catch (err) {
    next(err);
  }
};
