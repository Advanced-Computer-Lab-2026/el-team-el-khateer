const WalletTransaction = require('../models/WalletTransaction');
const walletService = require('../services/walletService');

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

    const balance = await walletService.getBalance(studentId); // the atomic balance, not the newest ledger row

    res.json({ balance, transactions });
  } catch (err) {
    res.status(500).json({ message: 'Could not load wallet' });
  }
};