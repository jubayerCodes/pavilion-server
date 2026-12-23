import { env } from "./env";
import { AppError } from "../utils/AppError";

const getConfig = () => {
  if (!env.SSL_STORE_ID || !env.SSL_STORE_PASS || !env.SSL_PAYMENT_API || !env.SSL_VALIDATION_API) {
    throw new AppError(
      503,
      "SSLCommerz is not configured. Set SSL_STORE_ID, SSL_STORE_PASS, SSL_PAYMENT_API, and SSL_VALIDATION_API in .env.",
    );
  }

  const refundApi =
    env.SSL_REFUND_API || new URL("/validator/api/merchantTransIDvalidationAPI.php", env.SSL_VALIDATION_API).toString();

  return {
    store_id: env.SSL_STORE_ID,
    store_passwd: env.SSL_STORE_PASS,
    paymentApi: env.SSL_PAYMENT_API,
    validationApi: env.SSL_VALIDATION_API,
    refundApi,
    ipnUrl: env.SSL_IPN_URL || `${env.SERVER_URL}/api/payments/ipn`,
  };
};

export interface SslcInitParams {
  tranId: string;
  amount: number;
  productName: string;
  customerName: string;
  customerEmail: string;
  customerCity: string;
}

export interface SslcValidationResponse {
  status?: string;
  tran_id?: string;
  val_id?: string;
  bank_tran_id?: string;
  amount?: string;
  currency?: string;
  card_type?: string;
  card_issuer?: string;
  [key: string]: unknown;
}

export interface SslcRefundResponse {
  status?: string;
  refund_ref_id?: string;
  errorReason?: string;
  APIConnect?: string;
  [key: string]: unknown;
}

/** Initiates an SSLCommerz hosted checkout session using env-configured endpoints. */
const initSession = async (params: SslcInitParams): Promise<{ gatewayUrl: string; sessionKey?: string }> => {
  const cfg = getConfig();
  const body = new URLSearchParams({
    store_id: cfg.store_id,
    store_passwd: cfg.store_passwd,
    total_amount: String(params.amount),
    currency: "BDT",
    tran_id: params.tranId,
    success_url: `${env.SERVER_URL}${env.SSL_SUCCESS_PATH}`,
    fail_url: `${env.SERVER_URL}${env.SSL_FAIL_PATH}`,
    cancel_url: `${env.SERVER_URL}${env.SSL_CANCEL_PATH}`,
    ipn_url: cfg.ipnUrl,
    shipping_method: "NO",
    product_name: params.productName,
    product_category: "Sports Turf Booking",
    product_profile: "non-physical-goods",
    cus_name: params.customerName,
    cus_email: params.customerEmail,
    cus_add1: params.customerCity || "Dhaka",
    cus_city: params.customerCity || "Dhaka",
    cus_country: "Bangladesh",
    cus_phone: "01700000000",
  });

  let res: Response;
  try {
    res = await fetch(cfg.paymentApi, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
  } catch {
    throw new AppError(502, "Could not reach SSLCommerz payment gateway. Please try again.");
  }

  const data = (await res.json().catch(() => null)) as {
    status?: string;
    GatewayPageURL?: string;
    sessionkey?: string;
    failedreason?: string;
  } | null;

  if (!res.ok || !data || data.status !== "SUCCESS" || !data.GatewayPageURL) {
    throw new AppError(502, data?.failedreason || "SSLCommerz failed to create a payment session.");
  }

  return { gatewayUrl: data.GatewayPageURL, sessionKey: data.sessionkey };
};

/** Server-to-server transaction verification via env.SSL_VALIDATION_API (never trust browser redirects). */
const validateTransaction = async (valId: string): Promise<SslcValidationResponse> => {
  const cfg = getConfig();
  const qs = new URLSearchParams({
    val_id: valId,
    store_id: cfg.store_id,
    store_passwd: cfg.store_passwd,
    format: "json",
  });

  let res: Response;
  try {
    res = await fetch(`${cfg.validationApi}?${qs.toString()}`);
  } catch {
    throw new AppError(502, "Could not verify transaction with SSLCommerz.");
  }

  const data = (await res.json().catch(() => null)) as SslcValidationResponse | null;
  if (!res.ok || !data) {
    throw new AppError(502, "Invalid response from SSLCommerz validation API.");
  }
  return data;
};

/** Initiates an automated refund via SSLCommerz Refund API using saved bank_tran_id. */
const initiateRefund = async (params: {
  bankTranId: string;
  refundAmount: number;
  refundRemarks: string;
  refeId: string;
}): Promise<SslcRefundResponse> => {
  const cfg = getConfig();
  const qs = new URLSearchParams({
    bank_tran_id: params.bankTranId,
    refund_amount: String(params.refundAmount),
    refund_remarks: params.refundRemarks,
    refe_id: params.refeId,
    store_id: cfg.store_id,
    store_passwd: cfg.store_passwd,
    format: "json",
  });

  const res = await fetch(`${cfg.refundApi}?${qs.toString()}`);
  const data = (await res.json().catch(() => null)) as SslcRefundResponse | null;
  if (!res.ok || !data) {
    throw new Error("SSLCommerz refund API returned an invalid response.");
  }
  return data;
};

/** Queries current status of a previously initiated refund (on-demand, no cron job). */
const queryRefundStatus = async (refundRefId: string): Promise<SslcRefundResponse | null> => {
  if (!env.SSL_STORE_ID || !env.SSL_STORE_PASS || !env.SSL_VALIDATION_API) return null;
  const cfg = getConfig();
  const qs = new URLSearchParams({
    refund_ref_id: refundRefId,
    store_id: cfg.store_id,
    store_passwd: cfg.store_passwd,
    format: "json",
  });

  try {
    const res = await fetch(`${cfg.refundApi}?${qs.toString()}`);
    if (!res.ok) return null;
    return (await res.json().catch(() => null)) as SslcRefundResponse | null;
  } catch {
    return null;
  }
};

export const sslcommerzClient = {
  initSession,
  validateTransaction,
  initiateRefund,
  queryRefundStatus,
};
