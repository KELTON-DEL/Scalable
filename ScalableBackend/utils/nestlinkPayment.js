// ScalableBackend/utils/nestlinkPayment.js
const crypto = require("crypto");

const CLIENT_ID = process.env.NESTLINK_CLIENT_ID;
const CLIENT_SECRET = process.env.NESTLINK_CLIENT_SECRET;
const API_BASE = process.env.NESTLINK_API_BASE || "https://automate.nestlink.co.ke/api";
const DEFAULT_ACCOUNT = process.env.NESTLINK_ACCOUNT_NUMBER || "25045";

function signNestLink(method, signPath, body = {}) {
  if (!CLIENT_ID || !CLIENT_SECRET) {
    throw new Error("Missing NESTLINK_CLIENT_ID or NESTLINK_CLIENT_SECRET environment variables.");
  }

  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = crypto.randomUUID();
  const idem = crypto.randomUUID();
  const bodyStr = method === "GET" ? "" : JSON.stringify(body);
  const bodyHash = crypto.createHash("sha256").update(bodyStr).digest("hex");
  const canonical = [method, signPath, timestamp, nonce, idem, bodyHash].join("\n");
  const signature = crypto.createHmac("sha256", CLIENT_SECRET).update(canonical).digest("hex");

  return {
    "X-API-Key": CLIENT_ID,
    "X-Timestamp": timestamp,
    "X-Nonce": nonce,
    "X-Idempotency-Key": idem,
    "X-Signature": signature,
  };
}

function normalizeKenyanPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith("0") && digits.length === 10) return "254" + digits.slice(1);
  if ((digits.startsWith("7") || digits.startsWith("1")) && digits.length === 9) return "254" + digits;
  return digits;
}

async function initiateStkPush({
  phone,
  amount,
  accountNumber = DEFAULT_ACCOUNT,
  reference = `DEP-${Date.now().toString().slice(-6)}`,
  description = "AssetWise Wallet Deposit",
}) {
  const formattedPhone = normalizeKenyanPhone(phone);
  const numericAmount = Math.round(Number(amount));

  if (!formattedPhone || !numericAmount || numericAmount <= 0) {
    throw new Error("A valid phone number and positive amount are required.");
  }

  const payload = {
    account_number: accountNumber,
    amount: numericAmount,
    phone_number: formattedPhone,
    phone: formattedPhone,
    reference,
    description,
  };

  const signPath = "api/v1/stkpush/initiate";
  const response = await fetch(`${API_BASE}/v1/stkpush/initiate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...signNestLink("POST", signPath, payload),
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json();

  if (!response.ok) {
    return {
      success: false,
      status: response.status,
      message: data?.message || data?.error || "NestLink STK Push request failed.",
      raw: data,
    };
  }

  const transactionId =
    data?.data?.id ||
    data?.data?.transaction_id ||
    data?.data?.checkout_request_id ||
    data?.data?.reference ||
    data?.reference ||
    reference;

  return {
    success: true,
    transactionId,
    reference,
    phone: formattedPhone,
    amount: numericAmount,
    raw: data,
  };
}

async function checkPaymentStatus(txId) {
  const signPath = "api/v1/deposits";
  const response = await fetch(`${API_BASE}/v1/deposits`, {
    method: "GET",
    headers: {
      ...signNestLink("GET", signPath),
    },
  });

  if (!response.ok) {
    return { found: false, status: "UNKNOWN", raw: await response.json() };
  }

  const list = await response.json();
  const items = Array.isArray(list?.data) ? list.data : Array.isArray(list) ? list : [];
  const matched = items.find((t) => t.id === txId || t.reference === txId);

  if (!matched) {
    return { found: false, status: "PENDING", raw: null };
  }

  const rawStatus = String(matched.status || "").toUpperCase();
  const status = ["COMPLETED", "SUCCESS", "PAID"].includes(rawStatus)
    ? "COMPLETED"
    : ["FAILED", "CANCELLED"].includes(rawStatus)
    ? "FAILED"
    : "PENDING";

  return {
    found: true,
    status,
    mpesaReceipt: matched.mpesa_receipt || matched.receipt_number || matched.external_ref || txId,
    raw: matched,
  };
}

module.exports = {
  normalizeKenyanPhone,
  initiateStkPush,
  checkPaymentStatus,
};