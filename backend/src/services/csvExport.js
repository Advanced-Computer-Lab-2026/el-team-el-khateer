// Owner: M6 - shared CSV export helper (foundation for reqs 126 and 127, usable by anyone).
//
// Describe the columns once, then either get the CSV text or send it as a download:
//
//   const { sendCsv, csvFilename } = require('../services/csvExport');
//
//   const columns = [
//     { header: 'Student ID', value: 'student.studentId' },       // dotted path into each row
//     { header: 'Amount (EGP)', value: (r) => r.amount },          // or a function
//     { header: 'Date', value: 'createdAt', type: 'datetime' },    // 'date' | 'datetime' formatting
//   ];
//   sendCsv(res, csvFilename('financial-records'), records, columns);
//
// What it takes care of:
// - Quotes values that contain commas, quotes or line breaks (RFC 4180), with \r\n line endings.
// - Writes a UTF-8 BOM so Excel shows Arabic names correctly.
// - Formats dates in the university time zone, booleans as Yes/No, lists as "a; b".
// - Blocks spreadsheet formula injection: text starting with = + - @ is prefixed with '.

const TIMEZONE = process.env.UNIVERSITY_TIMEZONE || 'Africa/Cairo';
const BOM = '﻿';
const FORMULA_START = /^[=+\-@\t\r]/;

// 'student.studentId' -> row.student.studentId (missing parts give undefined).
function getPath(row, path) {
  return String(path)
    .split('.')
    .reduce((value, key) => (value == null ? undefined : value[key]), row);
}

function toDate(value) {
  if (value == null || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// "2026-11-16" or "2026-11-16 14:05" in the university time zone.
function formatDate(value, withTime) {
  const date = toDate(value);
  if (!date) return '';
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
  const day = `${parts.year}-${parts.month}-${parts.day}`;
  return withTime ? `${day} ${parts.hour}:${parts.minute}` : day;
}

// Turns one value into display text (before CSV quoting).
function formatValue(value, type) {
  if (type === 'date') return formatDate(value, false);
  if (type === 'datetime') return formatDate(value, true);
  if (value == null) return '';
  if (value instanceof Date) return formatDate(value, true);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.map((v) => formatValue(v)).filter(Boolean).join('; ');
  if (typeof value === 'object') {
    if (typeof value.toHexString === 'function') return value.toHexString(); // ObjectId
    return JSON.stringify(value);
  }
  return String(value);
}

// Quotes a cell when needed and neutralises formula injection for text values.
function escapeCell(text, original) {
  let cell = text;
  if (typeof original === 'string' && FORMULA_START.test(cell)) cell = `'${cell}`;
  if (/[",\r\n]/.test(cell) || /^\s|\s$/.test(cell)) cell = `"${cell.replace(/"/g, '""')}"`;
  return cell;
}

function readCell(row, column) {
  const raw = typeof column.value === 'function' ? column.value(row) : getPath(row, column.value);
  return escapeCell(formatValue(raw, column.type), raw);
}

// Returns the CSV text (header row + one line per row). No BOM: sendCsv adds it for downloads.
function toCsv(rows, columns) {
  if (!Array.isArray(columns) || columns.length === 0) {
    throw new Error('toCsv needs at least one column');
  }
  for (const c of columns) {
    if (!c || !c.header || (typeof c.value !== 'function' && typeof c.value !== 'string')) {
      throw new Error('Every column needs a header and a value (a field path or a function)');
    }
  }
  const lines = [columns.map((c) => escapeCell(String(c.header), c.header)).join(',')];
  for (const row of rows || []) {
    lines.push(columns.map((c) => readCell(row, c)).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

// "financial-records" -> "financial-records-2026-11-16.csv" (date of today in the university time zone).
function csvFilename(base, date = new Date()) {
  const safe = String(base || 'export').trim().replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'export';
  return `${safe}-${formatDate(date, false)}.csv`;
}

// Sends the rows as a CSV file download.
function sendCsv(res, filename, rows, columns) {
  const csv = toCsv(rows, columns);
  const name = String(filename || csvFilename('export'));
  const asciiName = name.replace(/[^\w.-]+/g, '_');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(name)}`
  );
  res.setHeader('Cache-Control', 'no-store');
  res.send(BOM + csv);
}

module.exports = { toCsv, sendCsv, csvFilename, formatDate };
