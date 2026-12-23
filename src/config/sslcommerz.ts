import { env } from "./env";
import { AppError } from "../utils/AppError";

const isLive = () => env.SSLCOMMERZ_IS_LIVE.toLowerCase() === "true";

const baseUrl = () => (isLive() ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com");

const getCredentials = () => {
  if (!env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWORD) {
    throw new AppError(503, "SSLCommerz sandbox credentials are not configured on the server yet.");
  }
  return {
    store_id: env.SSLCOMMERZ_STORE_ID,
    store_passwd: env.SSLCOMMERZ_STORE_PASSWORD,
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

/** Initiates an SSLCommerz hosted checkout session and returns GatewayPageURL. */
const initSession = async (params: SslcInitParams): Promise<{ gatewayUrl: string; sessionKey?: string }> => {
  const creds = getCredentials();
  const body = new URLSearchParams({
    ...creds,
    total_amount: String(params.amount),
    currency: "BDT",
    tran_id: params.tranId,
    success_url: `${env.SERVER_URL}/api/payments/success`,
    fail_url: `${env.SERVER_URL}/api/payments/fail`,
    cancel_url: `${env.SERVER_URL}/api/payments/cancel`,
    ipn_url: `${env.SERVER_URL}/api/payments/ipn`,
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
    res = await fetch(`${baseUrl()}/gwprocess/v4/api.php`, {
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

/** Server-to-server transaction verification via SSLCommerz Validation API (never trust browser redirects). */
const validateTransaction = async (valId: string): Promise<SslcValidationResponse> => {
  const creds = getCredentials();
  const qs = new URLSearchParams({
    val_id: valId,
    store_id: creds.store_id,
    store_passwd: creds.store_passwd,
    format: "json",
  });

  let res: Response;
  try {
    res = await fetch(`${baseUrl()}/validator/api/validationserverAPI.php?${qs.toString()}`);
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
  const creds = getCredentials();
  const qs = new URLSearchParams({
    bank_tran_id: params.bankTranId,
    refund_amount: String(params.refundAmount),
    refund_remarks: params.refundRemarks,
    refe_id: params.refeId,
    store_id: creds.store_id,
    store_passwd: creds.store_passwd,
    format: "json",
  });

  const res = await fetch(`${baseUrl()}/validator/api/merchantTransIDvalidationAPI.php?${qs.toString()}`);
  const data = (await res.json().catch(() => null)) as SslcRefundResponse | null;
  if (!res.ok || !data) {
    throw new Error("SSLCommerz refund API returned an invalid response.");
  }
  return data;
};

/** Queries current status of a previously initiated refund (on-demand, no cron job). */
const queryRefundStatus = async (refundRefId: string): Promise<SslcRefundResponse | null> => {
  if (!env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWORD) return null;
  const creds = getCredentials();
  const qs = new URLSearchParams({
    refund_ref_id: refundRefId,
    store_id: creds.store_id,
    store_passwd: creds.store_passwd,
    format: "json",
  });

  try {
    const res = await fetch(`${baseUrl()}/validator/api/merchantTransIDvalidationAPI.php?${qs.toString()}`);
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
