const express = require('express');
const cors = require('cors');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const passwordRoutes = require('./routes/password.routes');
const app = express();

app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

// Every feature route file is mounted here ONCE by M1.
// Teammates only edit their own route file - never this list.
app.use('/api/auth', require('./routes/auth.routes'));                    // M1 (reqs 1, 3, 10)
app.use('/api/password', require('./routes/password.routes'));            // M2 (req 2)
app.use('/api/notifications', require('./routes/notifications.routes'));  // M2 (req 5)
app.use('/api/profile', require('./routes/profile.routes'));              // M3 (req 4)
app.use('/api/advisors', require('./routes/advisors.routes'));            // M3 (reqs 11, 12, 14, 15)
app.use('/api/students', require('./routes/students.routes'));            // M4 (reqs 6-8) + M5 (req 9)
app.use('/api/advising-students', require('./routes/advisingStudents.routes')); // M5 (reqs 50-53)
app.use('/api/terms', require('./routes/terms.routes'));                  // M6 (reqs 16, 17)
app.use('/api/courses', require('./routes/courses.routes'));              // M6 (reqs 18-21) + M7 (req 128 import)
app.use('/api/offerings', require('./routes/offerings.routes'));          // M7 (reqs 22, 23, 25-27)
app.use('/api/templates', require('./routes/templates.routes'));          // M8 (reqs 28-30)
app.use('/api/preferences', require('./routes/preferences.routes'));      // M8 (reqs 57, 58)
app.use('/api/wallet', require('./routes/wallet.routes'));                // M8 (req 89)
app.use('/api/schedule', require('./routes/schedule.routes'));            // M9 (reqs 31-34, 49)
app.use('/api/history', require('./routes/history.routes')); 
app.use('/api/transcript', require('./routes/transcript.routes'));         // M10 (req 55)           // M10 (reqs 54-56, 61)
app.use('/api/password', passwordRoutes);
app.use(notFound);
app.use(errorHandler);
app.use(express.json());
module.exports = app;
