// Run with: npm run seed:preferences   (from /backend). Run AFTER npm run seed. M8 owns this file.
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');
const SchedulingPreference = require('../models/SchedulingPreference');

const ORDER = [
  'desiredDaysOff',
  'preferredDays',
  'avoidedDays',
  'preferredTimeRanges',
  'avoidedTimeRanges',
  'preferredGroups',
];

const samples = {
  'omar.hassan@student.guc.edu.eg': {
    preferredDays: ['Sunday', 'Monday'],
    avoidedDays: ['Thursday'],
    desiredDaysOff: ['Saturday'],
    preferredTimeRanges: [{ start: '10:00', end: '14:00' }],
    avoidedTimeRanges: [{ start: '08:00', end: '09:00' }],
    preferredGroups: ['T01'],
    note: 'I work part-time on Tuesdays',
    priorityOrder: ORDER,
  },
  'sara.mostafa@student.guc.edu.eg': {
    preferredDays: ['Tuesday', 'Wednesday'],
    avoidedDays: [],
    desiredDaysOff: ['Thursday'],
    preferredTimeRanges: [],
    avoidedTimeRanges: [{ start: '15:00', end: '17:00' }],
    preferredGroups: [],
    note: '',
    priorityOrder: ['preferredDays', 'desiredDaysOff', 'avoidedTimeRanges', 'avoidedDays', 'preferredTimeRanges', 'preferredGroups'],
  },
};

// Students deliberately left without preferences, to test the empty case.
const noPrefs = ['nour.khaled@student.guc.edu.eg'];

async function seedPreferences() {
  await mongoose.connect(process.env.MONGO_URI);
  await SchedulingPreference.deleteMany({});

  for (const [email, data] of Object.entries(samples)) {
    const student = await User.findOne({ email });
    if (!student) {
      console.log(`Skipped ${email} (not found - run npm run seed first)`);
      continue;
    }
    await SchedulingPreference.create({ student: student._id, ...data });
    console.log(`${email}: preferences saved, student id ${student._id}`);
  }

  for (const email of noPrefs) {
    const student = await User.findOne({ email });
    if (student) console.log(`${email}: no preferences (empty case), student id ${student._id}`);
  }

  await mongoose.disconnect();
}

seedPreferences().catch((err) => {
  console.error(err);
  process.exit(1);
});