require('dotenv').config();
const app = require('./src/app');
const connectDB = require('./src/config/db');
const { startNotificationJobs } = require('./src/services/notificationService');

const PORT = process.env.PORT || 5000;

connectDB().then(() => {
  startNotificationJobs();
  require('./src/jobs/advisingReminders').startAdvisingReminders(); // M6 - req 121
  app.listen(PORT, () => console.log(`API running on http://localhost:${PORT}`));
});
