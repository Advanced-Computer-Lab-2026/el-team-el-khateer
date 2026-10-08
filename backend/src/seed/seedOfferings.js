require('dotenv').config();
  const mongoose = require('mongoose');
  const Offering = require('../models/Offering');
  const Course = require('../models/Course');
  const Term = require('../models/Term');

  async function seedOfferings() {
    try {
      console.log('⏳ Starting Offering seeding...');

      const terms = await Term.find({});
      const courses = await Course.find({});

      if (terms.length === 0 || courses.length === 0) {
        throw new Error('Prerequisite data missing: Please run seedTerms.js and seedCourses.js first.');
      }

      const offeringsToUpsert = [];

      terms.forEach((term) => {
        const validCourses = courses.filter(course =>
          course.offeringSeasons && course.offeringSeasons.includes(term.season)
        );

        validCourses.forEach((course, index) => {
          // Extract eligible groups from the course model
          const eligibleGroups = course.majors.map(m => ({
            major: m.major,
            semester: m.recommendedSemester
          }));

          offeringsToUpsert.push({
            course: course._id,
            term: term._id,
            status: 'published',
            eligibleGroups: eligibleGroups,
            slots: [
              {
                type: 'lecture',
                groupNumber: 1,
                day: 'Monday',
                startTime: '08:00',
                endTime: '10:00',
                room: `Room ${100 + index}`,
                maxCapacity: 30,
                assignedCount: 0
              }
            ]
          });
        });
      });

      let createdCount = 0;
      let updatedCount = 0;

      for (const data of offeringsToUpsert) {
        const result = await Offering.updateOne(
          { course: data.course, term: data.term },
          { $set: data },
          { upsert: true }
        );

        if (result.upsertedCount > 0) createdCount++;
        else if (result.modifiedCount > 0) updatedCount++;
      }

      console.log(`✅ Seeding complete! Created: ${createdCount}, Updated: ${updatedCount}`);
    } catch (error) {
      console.error('❌ Error seeding offerings:', error.message);
      process.exit(1);
    }
  }

  if (require.main === module) {
    mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/acl_db')
      .then(async () => {
        await seedOfferings();
        await mongoose.disconnect();
        process.exit(0);
      })
      .catch(err => {
        console.error('MongoDB connection error:', err);
        process.exit(1);
      });
  }

  module.exports = seedOfferings;