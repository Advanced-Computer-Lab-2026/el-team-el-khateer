// Owner: M9 | Requirement 116: connect a Google Calendar with OAuth and sync the processed schedule
// as recurring weekly events for the teaching period, in the university timezone.
// The platform never sees or stores the calendar password: the student signs in on Google's page and we keep tokens.
const jwt = require('jsonwebtoken');
const { google } = require('googleapis');
const CalendarConnection = require('../models/CalendarConnection');
const StudentSchedule = require('../models/StudentSchedule');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const Offering = require('../models/Offering');
const Term = require('../models/Term');
const { HttpError } = require('../middleware/errorHandler');

const UNI_TZ = process.env.UNIVERSITY_TIMEZONE || 'Africa/Cairo';
const SCOPES = ['https://www.googleapis.com/auth/calendar.events'];
const CLIENT_URL = () => process.env.CLIENT_URL || 'http://localhost:5173';
const DAY_INDEX = { Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6 };
const label = (type) => (type ? type.charAt(0).toUpperCase() + type.slice(1) : '');

// ---------- helpers ----------
function isConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REDIRECT_URI);
}

function newOAuthClient() {
  if (!isConfigured()) throw new HttpError(503, 'Google Calendar is not configured on this server');
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );
}

function assertStudent(req) {
  if (!req.user || req.user.role !== 'student') throw new HttpError(403, 'Calendar sync is only available to students');
}

// Only a PROCESSED schedule can be synced, so a student can only connect once theirs is processed.
// A Normal Student's schedule is their Standard Schedule (StudentSchedule); an Advising Student's is their
// Advising Schedule (AdvisingSchedule, status 'processed').
function hasProcessedSchedule(user) {
  return user.studentType === 'advising'
    ? AdvisingSchedule.exists({ student: user._id, status: 'processed' })
    : StudentSchedule.exists({ student: user._id, status: 'processed' });
}

// The student's latest processed schedule and its Term, in one shape for both student types:
// { schedule: { _id, entries: [{ course, slots: [{ key, type, day, startTime, endTime, location }] }] }, term }
// (`key` is stable per slot, so a re-sync updates the same Google events instead of adding copies.)
async function loadProcessedSchedule(user) {
  if (user.studentType === 'advising') {
    const doc = await AdvisingSchedule.findOne({ student: user._id, status: 'processed' })
      .sort({ updatedAt: -1 })
      .populate('courses.course', 'code name')
      .lean();
    if (!doc) return null;
    const term = await Term.findById(doc.term).lean();
    if (!term) throw new HttpError(404, 'Academic term not found');
    return {
      term,
      schedule: {
        _id: doc._id,
        entries: (doc.courses || []).map((c) => ({
          course: c.course,
          slots: (c.slots || []).map((sl) => ({ ...sl, key: String(sl.slotId) })),
        })),
      },
    };
  }

  const doc = await StudentSchedule.findOne({ student: user._id, status: 'processed' })
    .sort({ createdAt: -1 })
    .populate('entries.course', 'code name')
    .lean();
  if (!doc) return null;
  const term = await findTermByName(doc.term);
  if (!term) throw new HttpError(404, `Academic term "${doc.term}" not found`);
  return {
    term,
    schedule: {
      _id: doc._id,
      entries: (doc.entries || []).map((e) => ({
        course: e.course,
        slots: (e.slots || []).map((sl) => ({ ...sl, key: String(sl._id) })),
      })),
    },
  };
}

// An OAuth client loaded with the stored tokens. Google refreshes the access token by itself;
// we keep the new one on the connection document (saved at the end of each operation).
function authFor(conn) {
  const auth = newOAuthClient();
  auth.setCredentials({
    access_token: conn.accessToken,
    refresh_token: conn.refreshToken,
    expiry_date: conn.expiryDate,
  });
  auth.on('tokens', (tokens) => {
    if (tokens.access_token) conn.accessToken = tokens.access_token;
    if (tokens.expiry_date) conn.expiryDate = tokens.expiry_date;
    if (tokens.refresh_token) conn.refreshToken = tokens.refresh_token;
  });
  return auth;
}

const isGone = (err) => {
  const status = err && (err.code || (err.response && err.response.status));
  return Number(status) === 404 || Number(status) === 410;
};

// Turns a Google failure into a clear message. If the access was revoked or expired, the connection is dropped,
// so the page shows "not connected" and the student connects again. (409, not 401: 401 would log the student out.)
async function googleError(err, conn) {
  const status = Number(err && (err.code || (err.response && err.response.status)));
  const text = `${(err && err.message) || ''} ${JSON.stringify((err && err.response && err.response.data) || {})}`;
  if (/invalid_grant|invalid_credentials|invalid credentials|unauthorized_client/i.test(text) || status === 401) {
    if (conn) await CalendarConnection.deleteOne({ _id: conn._id });
    return new HttpError(409, 'Google access expired or was revoked. Please connect your calendar again.');
  }
  if (status === 403) {
    return new HttpError(
      409,
      'Google refused the request. Check that the Google Calendar API is enabled and that this Google account is a test user.'
    );
  }
  return err;
}

// A Standard Schedule's term is a string such as 'Winter 2026-2027' (or 'Winter 2026'); Terms are keyed by season + year.
async function findTermByName(termName) {
  const match = /^\s*(\w+)\s+(\d{4})(?:\s*-\s*(\d{4}))?\s*$/.exec(String(termName || ''));
  if (!match) return null;
  const [, season, fromYear, toYear] = match;
  const academicYear = toYear ? `${fromYear}-${toYear}` : { $regex: `^${fromYear}-` };
  return Term.findOne({ season, academicYear }).lean();
}

// 'YYYY-MM-DD' of a date as seen in the university timezone.
function dateInZone(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: UNI_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(date));
}

// First date (YYYY-MM-DD) on or after startDate that falls on the given weekday.
function firstOccurrence(startDate, dayName) {
  const target = DAY_INDEX[dayName];
  if (target === undefined) return null;
  const [y, m, d] = startDate.split('-').map(Number);
  const base = new Date(Date.UTC(y, m - 1, d));
  base.setUTCDate(base.getUTCDate() + ((target - base.getUTCDay() + 7) % 7));
  return base.toISOString().slice(0, 10);
}

// The events to create: one weekly recurring event per slot of the processed schedule.
async function buildEvents(schedule, term) {
  const courseIds = (schedule.entries || []).map((e) => (e.course && e.course._id) || e.course);
  const offerings = await Offering.find({ course: { $in: courseIds }, term: term._id })
    .select('course instructors')
    .lean();
  const instructorsByCourse = new Map(offerings.map((o) => [String(o.course), (o.instructors || []).filter(Boolean)]));

  const startDate = dateInZone(term.teachingStart);
  const endDate = dateInZone(term.teachingEnd);
  // Last day of the teaching period, as a UTC date-time (classes end by 17:15 local, so 23:59:59Z covers that whole day).
  const until = `${endDate.replace(/-/g, '')}T235959Z`;

  const events = [];
  for (const entry of schedule.entries || []) {
    const course = entry.course || {};
    const courseId = String(course._id || entry.course);
    const instructors = instructorsByCourse.get(courseId) || [];

    for (const slot of entry.slots || []) {
      const date = firstOccurrence(startDate, slot.day);
      if (!date || date > endDate || !slot.startTime || !slot.endTime) continue;

      const lines = [
        `Course: ${course.code || ''} ${course.name || ''}`.trim(),
        `Type: ${label(slot.type)}`,
        `Time: ${slot.startTime}-${slot.endTime}`,
        `Room: ${slot.location || '-'}`,
      ];
      if (instructors.length) lines.push(`Instructor: ${instructors.join(', ')}`);

      events.push({
        key: `${schedule._id}:${slot.key}`,
        body: {
          summary: `${course.code || ''} ${course.name || ''} - ${label(slot.type)}`.trim(),
          location: slot.location || undefined,
          description: lines.join('\n'),
          start: { dateTime: `${date}T${slot.startTime}:00`, timeZone: UNI_TZ },
          end: { dateTime: `${date}T${slot.endTime}:00`, timeZone: UNI_TZ },
          recurrence: [`RRULE:FREQ=WEEKLY;UNTIL=${until}`],
        },
      });
    }
  }
  return events;
}

// ---------- GET /api/calendar/status ----------
async function getStatus(req, res, next) {
  try {
    assertStudent(req);
    const conn = await CalendarConnection.findOne({ user: req.user._id, provider: 'google' });
    res.json({
      configured: isConfigured(),
      connected: Boolean(conn),
      scheduleProcessed: Boolean(await hasProcessedSchedule(req.user)),
      provider: 'google',
      lastSyncedAt: conn ? conn.lastSyncedAt : null,
      eventCount: conn ? conn.events.length : 0,
      timezone: UNI_TZ,
    });
  } catch (err) {
    next(err);
  }
}

// ---------- GET /api/calendar/google/connect ----------
// Returns the Google sign-in address. `state` is a short-lived signed token saying WHO is connecting,
// because Google's redirect back to us is a plain browser redirect without the student's login header.
async function getConnectUrl(req, res, next) {
  try {
    assertStudent(req);
    if (!(await hasProcessedSchedule(req.user))) {
      throw new HttpError(409, 'You can connect your calendar once your schedule is processed');
    }
    const client = newOAuthClient();
    const state = jwt.sign({ id: String(req.user._id), purpose: 'calendar-connect' }, process.env.JWT_SECRET, {
      expiresIn: '10m',
    });
    const url = client.generateAuthUrl({
      access_type: 'offline', // so we get a refresh token
      prompt: 'consent',
      scope: SCOPES,
      state,
    });
    res.json({ url });
  } catch (err) {
    next(err);
  }
}

// ---------- GET /api/calendar/google/callback ----------   (public: Google sends the browser here)
async function handleCallback(req, res) {
  const back = (query) => res.redirect(`${CLIENT_URL()}/calendar-sync?${query}`);
  try {
    const { code, state, error } = req.query;
    if (error) return back(`error=${encodeURIComponent('Google access was not granted')}`);
    if (!code || !state) return back(`error=${encodeURIComponent('Missing authorization code')}`);

    let payload;
    try {
      payload = jwt.verify(String(state), process.env.JWT_SECRET);
    } catch {
      return back(`error=${encodeURIComponent('The connection link expired. Please try again')}`);
    }
    if (payload.purpose !== 'calendar-connect') {
      return back(`error=${encodeURIComponent('Invalid connection request')}`);
    }

    const client = newOAuthClient();
    const { tokens } = await client.getToken(String(code));

    const set = { accessToken: tokens.access_token, expiryDate: tokens.expiry_date, scope: tokens.scope };
    if (tokens.refresh_token) set.refreshToken = tokens.refresh_token; // Google only sends it on first consent
    await CalendarConnection.findOneAndUpdate(
      { user: payload.id, provider: 'google' },
      { $set: set },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return back('connected=1');
  } catch (err) {
    console.error('[calendar] callback failed:', err);
    return back(`error=${encodeURIComponent('Could not connect to Google. Please try again')}`);
  }
}

// ---------- POST /api/calendar/google/sync ----------
// Creates (or updates) one recurring weekly event per slot of the student's PROCESSED schedule.
async function syncSchedule(req, res, next) {
  let conn = null;
  try {
    assertStudent(req);
    conn = await CalendarConnection.findOne({ user: req.user._id, provider: 'google' });
    if (!conn) throw new HttpError(409, 'Connect your Google Calendar first');

    const processed = await loadProcessedSchedule(req.user);
    if (!processed) throw new HttpError(409, 'Only a processed schedule can be synced to your calendar');
    const { schedule, term } = processed;

    const events = await buildEvents(schedule, term);
    const calendar = google.calendar({ version: 'v3', auth: authFor(conn) });
    const known = new Map(conn.events.map((e) => [e.key, e.eventId]));
    const next_ = [];
    let created = 0;
    let updated = 0;

    for (const ev of events) {
      const existingId = known.get(ev.key);
      if (existingId) {
        try {
          await calendar.events.update({ calendarId: 'primary', eventId: existingId, requestBody: ev.body });
          next_.push({ key: ev.key, eventId: existingId });
          updated += 1;
          continue;
        } catch (err) {
          if (!isGone(err)) throw err; // deleted by the student in Google Calendar: create it again below
        }
      }
      const { data } = await calendar.events.insert({ calendarId: 'primary', requestBody: ev.body });
      next_.push({ key: ev.key, eventId: data.id });
      created += 1;
    }

    // Events from an older version of the schedule that no longer exist in it.
    const keep = new Set(events.map((e) => e.key));
    let removed = 0;
    for (const old of conn.events) {
      if (keep.has(old.key)) continue;
      try {
        await calendar.events.delete({ calendarId: 'primary', eventId: old.eventId });
      } catch (err) {
        if (!isGone(err)) throw err;
      }
      removed += 1;
    }

    conn.events = next_;
    conn.lastSyncedAt = new Date();
    await conn.save();
    res.json({ created, updated, removed, total: next_.length, term: `${term.season} ${term.academicYear}` });
  } catch (err) {
    if (conn && !(err instanceof HttpError)) {
      try {
        await conn.save(); // keep any refreshed token
      } catch (saveErr) {
        console.error('[calendar] could not save the connection:', saveErr);
      }
      return next(await googleError(err, conn));
    }
    next(err);
  }
}

// Deletes the events this app created (best effort) and clears the list. Returns how many were removed.
async function deleteAppEvents(conn) {
  const calendar = google.calendar({ version: 'v3', auth: authFor(conn) });
  let removed = 0;
  for (const e of conn.events) {
    try {
      await calendar.events.delete({ calendarId: 'primary', eventId: e.eventId });
      removed += 1;
    } catch (err) {
      if (!isGone(err)) throw err; // already deleted by the student: fine
    }
  }
  conn.events = [];
  return removed;
}

// ---------- POST /api/calendar/google/remove ----------   (delete the synced events, stay connected)
async function removeEvents(req, res, next) {
  let conn = null;
  try {
    assertStudent(req);
    conn = await CalendarConnection.findOne({ user: req.user._id, provider: 'google' });
    if (!conn) throw new HttpError(409, 'Connect your Google Calendar first');
    const removed = await deleteAppEvents(conn);
    await conn.save();
    res.json({ removed });
  } catch (err) {
    if (conn && !(err instanceof HttpError)) return next(await googleError(err, conn));
    next(err);
  }
}

// ---------- POST /api/calendar/google/disconnect ----------   body: { keepEvents?: boolean }
// Removes the events (unless keepEvents), revokes Google's access and deletes the stored tokens.
async function disconnect(req, res, next) {
  try {
    assertStudent(req);
    const conn = await CalendarConnection.findOne({ user: req.user._id, provider: 'google' });
    if (!conn) return res.json({ disconnected: true, removed: 0 });

    let removed = 0;
    if (!(req.body && req.body.keepEvents)) {
      try {
        removed = await deleteAppEvents(conn);
      } catch (err) {
        console.error('[calendar] could not remove events while disconnecting:', err.message);
      }
    }
    try {
      await authFor(conn).revokeToken(conn.refreshToken || conn.accessToken);
    } catch (err) {
      console.error('[calendar] could not revoke the Google token:', err.message);
    }
    await CalendarConnection.deleteOne({ _id: conn._id });
    res.json({ disconnected: true, removed });
  } catch (err) {
    next(err);
  }
}

module.exports = { getStatus, getConnectUrl, handleCallback, syncSchedule, removeEvents, disconnect };