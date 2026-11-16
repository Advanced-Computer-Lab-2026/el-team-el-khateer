const mongoose = require('mongoose');
const { HttpError } = require('../middleware/errorHandler');

// >>> [45]
// Confirm these values with M9's SlotChangeRequest model.
const STATUSES = ['Pending', 'Approved', 'Rejected', 'Withdrawn'];

function parseDate(value, name, endOfDay) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new HttpError(400, `${name} must look like 2026-11-15`);
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) throw new HttpError(400, `${name} is not a valid date`);
  if (endOfDay) date.setHours(23, 59, 59, 999);
  return date;
}
// <<< [45]

// Only plain strings are accepted, so query objects like ?search[$ne]= cannot reach MongoDB.
const text = (v) => (typeof v === 'string' ? v.trim() : '');

function parseReviewQuery(query = {}) {
  const filters = {};

  // >>> [44]
  const search = text(query.search);
  if (search) filters.search = search.slice(0, 100);
  // <<< [44]

  // >>> [45]
  const status = text(query.status);
  if (status) {
    if (!STATUSES.includes(status)) throw new HttpError(400, `status must be one of: ${STATUSES.join(', ')}`);
    filters.status = status;
  }

  const course = text(query.course);
  if (course) filters.course = course.replace(/\s+/g, ' ').toUpperCase().slice(0, 20);

  const advisor = text(query.advisor);
  if (advisor) {
    if (!mongoose.isValidObjectId(advisor)) throw new HttpError(400, 'Invalid advisor id');
    filters.advisor = advisor;
  }

  const from = text(query.from);
  const to = text(query.to);
  if (from) filters.from = parseDate(from, 'from', false);
  if (to) filters.to = parseDate(to, 'to', true);
  if (filters.from && filters.to && filters.from > filters.to) {
    throw new HttpError(400, 'from must not be after to');
  }
  // <<< [45]

  return filters;
}

module.exports = { parseReviewQuery };