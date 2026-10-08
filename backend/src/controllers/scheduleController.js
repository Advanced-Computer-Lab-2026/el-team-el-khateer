const StudentSchedule = require('../models/StudentSchedule');

  // @desc    View the logged-in student's own schedule
  exports.viewMySchedule = async (req, res) => {
    try {
      const schedule = await StudentSchedule.findOne({ student: req.user._id }).populate('entries.course');
      if (!schedule) {
        return res.status(404).json({ message: 'No schedule found for this student' });
      }
      res.json(schedule);
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  };

  // @desc    Get courses registered in the current schedule
  exports.getRegisteredCourses = async (req, res) => {
    try {
      const schedule = await StudentSchedule.findOne({ student: req.user._id });
      if (!schedule) return res.status(404).json({ message: 'No schedule found' });
      res.json(schedule.entries);
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  };

  // @desc    View schedules that can be swapped (normal students only)
  exports.viewSwappableSchedules = async (req, res) => {
    try {
      const schedules = await StudentSchedule.find({
        studentType: 'normal',
        student: { $ne: req.user._id }
      });
      res.json(schedules);
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  };

  // @desc    View a specific student's schedule (Staff only)
  exports.viewSchedule = async (req, res) => {
    try {
      const schedule = await StudentSchedule.findOne({ student: req.params.studentId
  }).populate('entries.course');
      if (!schedule) return res.status(404).json({ message: 'Schedule not found' });
      res.json(schedule);
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  };

  // @desc    Download schedule as PDF
  exports.downloadSchedule = async (req, res) => {
    res.json({ message: 'PDF download started' });
  };

  // @desc    Print schedule
  exports.printSchedule = async (req, res) => {
    res.json({ message: 'Preparing print view' });
  };