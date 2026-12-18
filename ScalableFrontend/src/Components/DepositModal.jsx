import React, { useState } from "react";
import axios from "axios";

const API_URL =
  import.meta.env.VITE_API_URL || "https://scalable-backend-h5su.onrender.com";

export default function DepositModal({ isOpen, onClose, onDepositSuccess }) {
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  if (!isOpen) return null;

  const pollPaymentCompletion = async (txId, token) => {
    for (let attempt = 0; attempt < 15; attempt += 1) {
      await new Promise((r) => setTimeout(r, 3000));
      try {
        const res = await axios.get(`${API_URL}/api/payments/status/${txId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (res.data?.status === "COMPLETED") {
          setStatusMessage(
            `Payment confirmed! Receipt: ${res.data.mpesaReceipt || txId}. Updating balance...`
          );
          if (onDepositSuccess) onDepositSuccess(res.data);
          return;
        }

        if (res.data?.status === "FAILED") {
          setErrorMessage("Payment was cancelled or failed. Please try again.");
          setStatusMessage("");
          return;
        }
      } catch {
        // Continue polling briefly while prompt is on user's phone
      }
    }
    setStatusMessage("Prompt sent. If you already entered your PIN, refresh or check your ledger shortly.");
  };

  const handleDepositSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage("");
    setStatusMessage("");

    const numericAmount = Number(amount);
    if (!phone.trim() || !numericAmount || numericAmount <= 0) {
      setErrorMessage("Enter a valid M-Pesa phone number and amount.");
      return;
    }

    try {
      setSubmitting(true);
      const token = localStorage.getItem("token");

      const response = await axios.post(
        `${API_URL}/api/payments/stkpush`,
        { phone: phone.trim(), amount: numericAmount },
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );

      setStatusMessage(
        response.data?.message || "M-Pesa prompt sent to your phone. Enter your PIN."
      );

      if (response.data?.transactionId) {
        await pollPaymentCompletion(response.data.transactionId, token);
      }
    } catch (err) {
      setErrorMessage(
        err.response?.data?.message || "Could not start deposit. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card deposit-modal" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
          ✕
        </button>

        <div className="modal-heading">
          <span className="modal-eyebrow green">M-PESA STK PUSH</span>
          <h3>Deposit Funds</h3>
          <p>Enter your phone number and amount to receive an M-Pesa prompt.</p>
        </div>

        {errorMessage && <div className="auth-error">{errorMessage}</div>}
        {statusMessage && <div className="auth-success">{statusMessage}</div>}

        <form onSubmit={handleDepositSubmit} className="modal-form">
          <div className="form-group">
            <label htmlFor="deposit-phone">M-Pesa Phone Number</label>
            <input
              id="deposit-phone"
              type="tel"
              placeholder="e.g. 0712345678 or 254712345678"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
            />
            <small>Supports 07..., 01..., or 254... formats</small>
          </div>

          <div className="form-group">
            <label htmlFor="deposit-amount">Amount</label>
            <input
              id="deposit-amount"
              type="number"
              min="1"
              step="any"
              placeholder="Enter amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="submit-green" disabled={submitting}>
            {submitting ? "Sending Prompt..." : "Send M-Pesa Prompt"}
          </button>
        </form>
      </div>
    </div>
  );
}