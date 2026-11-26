// Run with: npm run seed   (from /backend)
// Wipes ONLY the users collection and recreates the evaluation users. M1 owns this file.
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');

const PASSWORD = 'Password123!'; // same for every seeded account (dev only)

async function seed() {
  await mongoose.connect(process.env.MONGO_URI);
  await User.deleteMany({});
  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  const staff = [
    { fullName: 'Admin User', email: 'admin@guc.edu.eg', role: 'administrator' },
    { fullName: 'Coordinator User', email: 'coordinator@guc.edu.eg', role: 'coordinator' },
    // Real advisors. The emails do not follow one pattern, so they are listed explicitly.
    ...[
      ['Meriam Khalifa', 'meriam.khalifa@guc.edu.eg'],
      ['Hadwa Hassan', 'hadwa.hassan@guc.edu.eg'],
      ['Karim Ahmed', 'karim.abdel-aziz@guc.edu.eg'],
      ['Nada Hesham', 'nada.abdelfattah@guc.edu.eg'],
      ['Noha Abdellatif', 'noha.hamid@guc.edu.eg'],
    ].map(([fullName, email]) => ({ fullName, email, role: 'advisor' })),
  ];
  const createdStaff = await User.insertMany(staff.map((s) => ({ ...s, passwordHash })));
  const advisors = createdStaff.filter((u) => u.role === 'advisor');

  // 10 advising students. GUC scale: GPA 3.70 or above = probation.
  const advisingData = [
    ['Omar Hassan', 3.9, 3, 'CS', true],
    ['Sara Mostafa', 1.4, 3, 'DMET', true],
    ['Youssef Adel', 3.75, 5, 'CS', true],
    ['Nour Khaled', 2.1, 5, 'DMET', true],
    ['Mariam Samir', 1.9, 5, 'CS', true],
    ['Ahmed Tarek', 2.6, 7, 'DMET', true],
    ['Hana Ibrahim', 3.8, 7, 'CS', true],
    ['Karim Fathy', 1.2, 7, 'CS', true],
    ['Laila Magdy', 2.3, 9, 'DMET', true],
    ['Ziad Nabil', 2.8, 9, 'CS', false], // inactive account, for req 10 testing
  ];
  const advising = advisingData.map(([fullName, gpa, sem, major, active], i) => ({
    fullName,
    email: `${fullName.toLowerCase().replace(/ /g, '.')}@student.guc.edu.eg`,
    passwordHash,
    role: 'student',
    studentType: 'advising',
    studentId: `64-${10001 + i}`,
    major,
    currentSemester: sem,
    studyGroup: `${sem}th semester`,
    gpa,
    academicStanding: gpa >= 3.7 ? 'Probation' : 'Good Academic Standing',
    isActive: active,
    advisor: i < 8 ? advisors[i % advisors.length]._id : undefined, // last 2 unassigned (req 14)
  }));

  // Expanded normal students to test swaps (Req 36 & 37).
  // We distribute them across A, B, and C groups so they have things to swap!
  const normal = [
    // CS Semester 1 (Groups: A, B, C, A)
    ['Dina Ashraf', 'CS', 1], 
    ['Yara Hany', 'CS', 1],
    ['Khaled Zaki', 'CS', 1],
    ['Hassan Ali', 'CS', 1],
    
    // CS Semester 3 (Groups: B, C, A, B, C)
    ['Mostafa Reda', 'CS', 3], 
    ['Maged Emad', 'CS', 3],
    ['Rana Tarek', 'CS', 3],
    ['Omar Sherif', 'CS', 3],
    ['Nada Hany', 'CS', 3],
    
    // DMET Semester 3 & 5
    ['Salma Wael', 'DMET', 3], 
    ['Heba Fathy', 'DMET', 3],
    
    ['Tamer Sherif', 'DMET', 5],
    ['Ali Mahmoud', 'DMET', 5],
    ['Mona Yasser', 'DMET', 5]
  ].map(([fullName, major, sem], i) => ({
    fullName,
    email: `${fullName.toLowerCase().replace(/ /g, '.')}@student.guc.edu.eg`,
    passwordHash,
    role: 'student',
    studentType: 'normal',
    studentId: `65-${20001 + i}`,
    major,
    currentSemester: sem,
    
    // This distributes them across A, B, and C!
    studyGroup: `${sem}-${['A', 'B', 'C'][i % 3]}`, 
    
    gpa: 1.8,
    academicStanding: 'Good Academic Standing',
  }));

  // Req 59 (M4): the only advising reason that needs stored data
  const TRANSFERRED_FROM = {
    'Nour Khaled': 'Mechatronics Engineering (GUC)',
    'Mariam Samir': 'Cairo University',
  };
  for (const student of advising) {
    if (TRANSFERRED_FROM[student.fullName]) student.transferredFrom = TRANSFERRED_FROM[student.fullName];
  }
  
  await User.insertMany([...advising, ...normal]);
  console.log(`Seeded ${staff.length + advising.length + normal.length} users. Password for all: ${PASSWORD}`);
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});