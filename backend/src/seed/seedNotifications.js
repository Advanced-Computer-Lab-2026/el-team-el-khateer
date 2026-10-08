// backend/seed/seedNotifications.js
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../src/models/User'); // Adjust relative path if needed
const { notify, notifyRole, ROLES } = require('../src/services/notificationService');

async function seedNotifications() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB for notification seeding...\n');

    // Fetch existing users across roles
    const advisingStudent = await User.findOne({ role: 'student', studentType: 'advising' });
    const normalStudent = await User.findOne({ role: 'student', studentType: 'normal' });
    const advisor = await User.findOne({ role: 'advisor' });

    // ==========================================
    // 1. COORDINATOR NOTIFICATIONS (In-App)
    // ==========================================
    console.log('--- Seeding Coordinator Notifications ---');
    
    await notifyRole(ROLES.COORDINATOR, 'GRADUATION_PLAN_SUBMITTED', {
      advisorName: 'Dr. Sarah Smith',
      studentName: 'Omar Hassan',
      studentId: '64-10001'
    }, { related: { kind: 'graduationPlan', id: 'plan_101' } });

    await notifyRole(ROLES.COORDINATOR, 'EXTRA_HOURS_REQUESTED', {
      advisorName: 'Dr. Sarah Smith',
      studentName: 'Mariam Ali',
      studentId: '64-10002',
      hours: 6
    }, { related: { kind: 'extraHours', id: 'req_202' } });

    await notifyRole(ROLES.COORDINATOR, 'EXIT_EXAM_REQUESTED', {
      advisorName: 'Dr. Ahmed Zaki',
      studentName: 'Youssef Mansour',
      studentId: '64-10003',
      courseCode: 'CSEN 901'
    }, { related: { kind: 'exitExam', id: 'exam_303' } });

    await notifyRole(ROLES.COORDINATOR, 'REMOVAL_REQUESTED', {
      advisorName: 'Dr. Ahmed Zaki',
      studentName: 'Nour El-Din',
      studentId: '64-10004',
      courseCode: 'DMET 502'
    }, { related: { kind: 'courseRemoval', id: 'rem_404' } });

    await notifyRole(ROLES.COORDINATOR, 'FINANCIAL_REVERSAL_REQUESTED', {
      studentName: 'Salma Khaled',
      studentId: '64-10005',
      amount: 1500
    }, { related: { kind: 'financialReversal', id: 'fin_505' } });

    await notifyRole(ROLES.COORDINATOR, 'ADVISING_DEADLINE_REMINDER', {
      daysLeft: 3,
      count: 12
    });


    // ==========================================
    // 2. ADVISING STUDENT NOTIFICATIONS (In-App)
    // ==========================================
    if (advisingStudent) {
      console.log(`--- Seeding Advising Student Notifications (${advisingStudent.email}) ---`);

      await notify(advisingStudent._id, 'SLOT_CHANGE_DECISION', {
        courseCode: 'CSEN 501',
        decision: 'approved',
        note: 'Moved to Slot 3 on Tuesday'
      }, { related: { kind: 'slotChange', id: 'slot_101' } });

      await notify(advisingStudent._id, 'EXTRA_HOURS_DECISION', {
        decision: 'approved',
        amount: 1500,
        note: 'Approved for 6 additional credit hours'
      }, { related: { kind: 'extraHours', id: 'req_202' } });

      await notify(advisingStudent._id, 'SCHEDULE_READY_FOR_REVIEW');
      await notify(advisingStudent._id, 'SCHEDULE_PROCESSED');
      await notify(advisingStudent._id, 'PROBATION_WARNING');
    } else {
      console.log('Skipping Advising Student notifications (No advising student found in DB).');
    }


    // ==========================================
    // 3. NORMAL STUDENT NOTIFICATIONS (In-App)
    // ==========================================
    if (normalStudent) {
      console.log(`--- Seeding Normal Student Notifications (${normalStudent.email}) ---`);

      await notify(normalStudent._id, 'SWAP_REQUEST_AVAILABLE', {
        requesterGroup: 'G1',
        yourGroup: 'G3'
      }, { related: { kind: 'swap', id: 'swap_301' } });

      await notify(normalStudent._id, 'SWAP_COMPLETED', {
        newGroup: 'G1'
      }, { related: { kind: 'swap', id: 'swap_302' } });
    } else {
      console.log('Skipping Normal Student notifications (No normal student found in DB).');
    }


    // ==========================================
    // 4. ADVISOR NOTIFICATIONS (Email-Only Logs)
    // ==========================================
    if (advisor) {
      console.log(`--- Triggering Advisor Email-Only Events (${advisor.email}) ---`);
      
      // These will log [EMAIL STUB] in terminal and return null (no DB record created)
      await notify(advisor._id, 'ADVISOR_ADDED');
      await notify(advisor._id, 'ADVISOR_REMOVED');
    } else {
      console.log('Skipping Advisor notifications (No advisor found in DB).');
    }

    console.log('\nSeeding completed successfully!');
  } catch (err) {
    console.error('Error seeding notifications:', err.message);
  } finally {
    await mongoose.disconnect();
  }
}

seedNotifications();