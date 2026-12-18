// ScalableBackend/routes/paymentRoutes.js
const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/authMiddleware");
const { initiateStkPush, checkPaymentStatus } = require("../utils/nestlinkPayment");

// POST /api/payments/stkpush
router.post("/stkpush", protect, async (req, res) => {
  try {
    const { phone, amount } = req.body;
    const numericAmount = Number(amount);

    if (!phone || !numericAmount || numericAmount <= 0) {
      return res.status(400).json({ message: "Please provide a valid phone number and amount." });
    }

    const userIdPart = (req.user?._id || req.user?.id || "CLIENT")
      .toString()
      .slice(-5);
    const timePart = Date.now().toString().slice(-5);

    const result = await initiateStkPush({
      phone,
      amount: numericAmount,
      reference: `DEP-${userIdPart}-${timePart}`,
      description: `Wallet deposit for ${req.user?.email || userIdPart}`,
    });

    if (!result.success) {
      return res.status(result.status || 400).json({
        message: result.message || "Failed to initiate M-Pesa prompt.",
      });
    }

    return res.json({
      message: "STK Push sent to your phone. Enter your M-Pesa PIN to complete.",
      transactionId: result.transactionId,
      reference: result.reference,
      amount: result.amount,
      phone: result.phone,
    });
  } catch (err) {
    console.error("STK Push error:", err);
    return res.status(500).json({ message: err.message || "Server error starting payment." });
  }
});
// GET /api/payments/status/:txId
router.get("/status/:txId", protect, async (req, res) => {
  try {
    const statusResult = await checkPaymentStatus(req.params.txId);
    // Once statusResult.status === "COMPLETED", credit the user's wallet balance in your User/Wallet model
    // (guard against crediting the same transactionId/mpesaReceipt twice).
    return res.json(statusResult);
  } catch (err) {
    console.error("Payment status error:", err);
    return res.status(500).json({ message: "Unable to verify payment status." });
  }
});

module.exports = router;