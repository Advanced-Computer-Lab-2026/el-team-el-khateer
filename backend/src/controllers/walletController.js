const WalletTransaction = require('../models/WalletTransaction');

exports.getMyWallet = async (req, res) => {
  try {
    const user = req.user;

    // Only advising students have a wallet (req 89).
    if (!user || user.role !== 'student' || user.studentType !== 'advising') {
      return res.status(403).json({ message: 'Only advising students can view the wallet' });
    }

    const studentId = user._id || user.id;

    const transactions = await WalletTransaction.find({ student: studentId })
      .sort({ date: -1, _id: -1 });

    const balance = transactions.length ? transactions[0].balanceAfter : 0;

    res.json({ balance, transactions });
  } catch (err) {
    res.status(500).json({ message: 'Could not load wallet' });
  }
};