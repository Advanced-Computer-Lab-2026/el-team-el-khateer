// Owner: M7 - requirement 128 (import courses from a CSV file).
// Pure functions: read the CSV text and check every row. Nothing in this file touches the database.
const { parse } = require('csv-parse/sync');
const { HttpError } = require('../middleware/errorHandler');

const COURSE_TYPES = ['core', 'elective', 'huma'];
const MAJORS = ['CS', 'DMET'];
const SEASONS = ['Winter', 'Spring', 'Summer'];

const REQUIRED = ['code', 'name', 'creditHours', 'type', 'major', 'recommendedSemester', 'offeringSeasons', 'prerequisites'];
// The header names shown to the administrator (also the downloadable template).
const COLUMN_LABEL = {
  code: 'course code', name: 'name', creditHours: 'credit hours', type: 'course type', major: 'faculty/major',
  recommendedSemester: 'recommended semester', offeringSeasons: 'offering season', prerequisites: 'prerequisites',
};

const ALIASES = {
  code: ['code', 'coursecode'],
  name: ['name', 'coursename', 'coursetitle', 'title'],
  creditHours: ['credithours', 'credithour', 'credits'],
  type: ['type', 'coursetype'],
  major: ['major', 'majors', 'facultymajor'],
  recommendedSemester: ['recommendedsemester', 'recommendedsemesters', 'semester'],
  offeringSeasons: ['offeringseason', 'offeringseasons', 'season', 'seasons'],
  prerequisites: ['prerequisites', 'prerequisite', 'prereq', 'prereqs'],
  faculty: ['faculty'],
  lectureHours: ['lecturehours'],
  tutorialHours: ['tutorialhours'],
  labHours: ['labhours'],
};

const HEADER_LOOKUP = {};
Object.entries(ALIASES).forEach(([key, names]) => names.forEach((n) => { HEADER_LOOKUP[n] = key; }));

const normalizeHeader = (text) => String(text).toLowerCase().replace(/[^a-z0-9]/g, '');
const splitList = (text) => String(text).split(/[|;/]/).map((t) => t.trim()).filter(Boolean);
const NOTHING = ['', 'x', '-', 'none', 'n/a', 'na'];

function parseCode(raw) {
  const match = String(raw).trim().replace(/\s+/g, ' ').match(/^([A-Za-z]{2,6}) ?(\d{3,4})$/);
  return match ? `${match[1].toUpperCase()} ${match[2]}` : null;
}

function readCsv(buffer) {
  const text = buffer.toString('utf8');
  const firstLine = text.replace(/^﻿/, '').split(/\r?\n/, 1)[0];
  const count = (ch) => firstLine.split(ch).length - 1;
  const delimiter = count(';') > count(',') ? ';' : ',';

  let records;
  try {
    records = parse(text, { bom: true, delimiter, skip_empty_lines: true, trim: true, relax_column_count: true, info: true });
  } catch (err) {
    throw new HttpError(400, `The file is not a valid CSV (${err.message}).`);
  }
  if (records.length === 0) throw new HttpError(400, 'The file is empty.');

  const header = records[0].record;
  const columnOf = {};
  header.forEach((cell, i) => {
    const key = HEADER_LOOKUP[normalizeHeader(cell)];
    if (!key) return;
    if (key in columnOf) throw new HttpError(400, `The column "${key}" appears more than once in the header row.`);
    columnOf[key] = i;
  });

  const missing = REQUIRED.filter((key) => !(key in columnOf));
  if (missing.length) {
    const err = new HttpError(400, `Missing required column(s): ${missing.map((k) => COLUMN_LABEL[k]).join(', ')}. Required columns: ${REQUIRED.map((k) => COLUMN_LABEL[k]).join(', ')}.`);
    err.missingColumns = missing.map((k) => COLUMN_LABEL[k]);
    throw err;
  }
  if (records.length === 1) throw new HttpError(400, 'The file has a header row but no courses.');

  return records.slice(1).map(({ record, info }) => ({ line: info.lines, cells: record, columnOf, width: header.length }));
}

function parseRow(row) {
  const get = (key) => (key in row.columnOf ? String(row.cells[row.columnOf[key]] ?? '').trim() : undefined);
  const errors = [];
  const rawCode = get('code');
  const code = parseCode(rawCode);
  const shown = code || rawCode || '';
  const fail = (message, field) => errors.push({ row: row.line, code: shown, field: field || null, message });

  if (row.cells.length !== row.width) {
    fail(`The row has ${row.cells.length} cells but the header has ${row.width}.`, 'row');
    return { errors, code };
  }

  if (!rawCode) fail('Course code is required.', 'code');
  else if (!code) fail(`Invalid course code "${rawCode}".`, 'code');

  const name = get('name');
  if (!name) fail('Course name is required.', 'name');

  const creditText = get('creditHours');
  const creditHours = Number(creditText);
  if (!creditText) fail('Credit hours are required.', 'creditHours');
  else if (!/^\d+$/.test(creditText) || creditHours < 1) fail(`Credit hours must be a whole number of at least 1.`, 'creditHours');

  const type = (get('type') || '').toLowerCase();
  if (!type) fail('Course type is required.', 'type');
  else if (!COURSE_TYPES.includes(type)) fail(`Invalid course type "${get('type')}". Use core, elective or huma.`, 'type');

  let majors = []; let facultyFromMajor = null;
  const majorText = get('major');
  if (!majorText) fail('Faculty/major is required.', 'major');
  else {
    splitList(majorText).forEach((token) => {
      const majorName = token.split(':')[0].trim().toUpperCase();
      if (['MET', 'BOTH', 'ALL'].includes(majorName)) {
        majors.push(...MAJORS);
        if (majorName === 'MET') facultyFromMajor = 'MET';
      }
      else if (MAJORS.includes(majorName)) majors.push(majorName);
      else fail(`Unknown major "${token}". Use CS, DMET, MET or BOTH.`, 'major');
    });
    majors = [...new Set(majors)];
  }

  const semesterText = get('recommendedSemester');
  const semesterOf = {};
  if (!semesterText) {
    const majorT = get('major') || '';
    splitList(majorT).forEach((pair) => {
      const m = pair.match(/^([A-Za-z]+)\s*:\s*(\d+)$/);
      if (m && MAJORS.includes(m[1].toUpperCase())) {
        semesterOf[m[1].toUpperCase()] = Number(m[2]);
      }
    });
    if (majorText && majors.some((m) => !(m in semesterOf))) {
      fail('Recommended semester is required.', 'recommendedSemester');
    }
  } else if (/^\d+$/.test(semesterText)) {
    majors.forEach((m) => { semesterOf[m] = Number(semesterText); });
  } else {
    splitList(semesterText).forEach((pair) => {
      const m = pair.match(/^([A-Za-z]+)\s*:\s*(\d+)$/);
      if (!m || !MAJORS.includes(m[1].toUpperCase())) fail(`Invalid recommended semester "${pair}".`, 'recommendedSemester');
      else semesterOf[m[1].toUpperCase()] = Number(m[2]);
    });
    majors.forEach((m) => { if (!(m in semesterOf)) fail(`No recommended semester for ${m}.`, 'recommendedSemester'); });
  }
  Object.entries(semesterOf).forEach(([m, s]) => {
    if (s < 1 || s > 10) fail(`Recommended semester for ${m} must be 1-10.`, 'recommendedSemester');
  });

  let seasons = [];
  const seasonText = get('offeringSeasons');
  if (!seasonText) fail('Offering season is required.', 'offeringSeasons');
  else {
    splitList(seasonText).forEach((token) => {
      const found = SEASONS.find((s) => s.toLowerCase() === token.toLowerCase());
      if (found) seasons.push(found);
      else if (token.toLowerCase() === 'all') seasons.push(...SEASONS);
      else fail(`Unknown offering season "${token}". Use Winter, Spring, Summer or All.`, 'offeringSeasons');
    });
    seasons = [...new Set(seasons)];
  }

  let prerequisiteCodes = [];
  const prereqText = get('prerequisites');
  if (!NOTHING.includes(prereqText.toLowerCase())) {
    splitList(prereqText).forEach((token) => {
      if (NOTHING.includes(token.toLowerCase())) return;
      const p = parseCode(token);
      if (!p) fail(`Invalid prerequisite code "${token}".`, 'prerequisites');
      else if (p === code) fail('A course cannot be its own prerequisite.', 'prerequisites');
      else prerequisiteCodes.push(p);
    });
    prerequisiteCodes = [...new Set(prerequisiteCodes)];
  }

  const optional = {};
  const faculty = get('faculty') || facultyFromMajor;
  if (faculty) optional.faculty = faculty;
  ['lectureHours', 'tutorialHours', 'labHours'].forEach((key) => {
    const text = get(key);
    if (text === undefined || text === '') return;
    if (!/^\d+$/.test(text)) fail(`${key} must be a number.`, key);
    else optional[key] = Number(text);
  });

  if (errors.length) return { errors, code };

  return {
    errors,
    code,
    course: {
      line: row.line,
      code,
      name,
      creditHours,
      type,
      majors: majors.map((m) => ({ major: m, recommendedSemester: semesterOf[m] })),
      offeringSeasons: seasons,
      prerequisiteCodes,
      ...optional,
    },
  };
}

function validateRows(rows) {
  const courses = [];
  const errors = [];
  const fileCodes = new Set();
  const firstLineOf = new Map();

  rows.forEach((row) => {
    const parsed = parseRow(row);
    errors.push(...parsed.errors);
    if (!parsed.code) return;
    if (firstLineOf.has(parsed.code)) {
      errors.push({
        row: row.line,
        code: parsed.code,
        field: 'code',
        message: `Duplicate course code ${parsed.code} (first used on row ${firstLineOf.get(parsed.code)}).`,
      });
      return;
    }
    firstLineOf.set(parsed.code, row.line);
    fileCodes.add(parsed.code);
    if (parsed.course) courses.push(parsed.course);
  });

  return { courses, errors, fileCodes };
}

async function validateCourse(data, _courseId) {
  const majorString = data.majors
    ? (Array.isArray(data.majors)
        ? data.majors.map(m => `${m.major}:${m.recommendedSemester}`).join('|')
        : data.majors)
    : '';

  const seasonString = data.offeringSeasons
    ? (Array.isArray(data.offeringSeasons) ? data.offeringSeasons.join('|') : data.offeringSeasons)
    : '';

  const mockRow = {
    line: 1,
    width: 8,
    columnOf: {
      code: 0, name: 1, creditHours: 2, type: 3, major: 4, recommendedSemester: 5, offeringSeasons: 6, prerequisites: 7
    },
    cells: [
      data.code,
      data.name,
      data.creditHours,
      data.type,
      majorString,
      '',
      seasonString,
      data.prerequisites || ''
    ]
  };

  const { errors, code: _code } = parseRow(mockRow);

  const cleanedErrors = errors
    .filter(e => !(e.message.includes('Recommended semester is required') && majorString.includes(':')))
    .map(e => e.message);

  return {
    errors: cleanedErrors,
    prerequisites: data.prerequisites || []
  };
}

module.exports = { readCsv, validateRows, parseCode, REQUIRED, COLUMN_LABEL, validateCourse, parseRow };
