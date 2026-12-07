// Run with: npm run seed:all
// Runs all development/evaluation seeds in dependency order.
//
// Order:
// users → courses → terms → offerings → schedules → history → wallets → notifications → graduation plans
// → exit-exam demo (M3) → office hours demo (M3). The last two only ADD data; they never delete another seed's data.

const { spawnSync } = require('child_process');
const path = require('path');

const seeds = [
  ['users', 'seedUsers.js'],
  ['courses', 'seedCourses.js'],
  ['terms', 'seedTerms.js'],
  ['offerings', 'seedOfferings.js'],
  ['schedules', 'seedSchedules.js'],
  ['academic history', 'seedAcademicHistory.js'],
  ['wallets', 'seedWallet.js'],
  ['notifications', 'seedNotifications.js'],
  ['graduation plans', 'seedGraduationPlans.js'],
  ['exit-exam demo (M3)', 'seedExitExamDemo.js'], // adds Rana Mahmoud (64-10011) + exit-exam requests
  ['office hours demo (M3)', 'seedOfficeHours.js'], // adds demo office hours and meetings (needs Rana)
];

function runSeed(name, file) {
  console.log(`\n========================================`);
  console.log(`Seeding ${name}...`);
  console.log(`========================================\n`);

  const result = spawnSync(
    process.execPath,
    [path.join(__dirname, file)],
    {
      stdio: 'inherit',
      env: process.env,
    }
  );

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(`${file} failed with exit code ${result.status}`);
  }

  console.log(`\n✓ ${name} seed completed successfully.\n`);
}

function seedAll() {
  try {
    for (const [name, file] of seeds) {
      runSeed(name, file);
    }

    console.log('========================================');
    console.log('✓ All seeds completed successfully!');
    console.log('========================================');
  } catch (error) {
    console.error('\n✗ Seed process failed.');
    console.error(error.message);
    process.exit(1);
  }
}

seedAll();
