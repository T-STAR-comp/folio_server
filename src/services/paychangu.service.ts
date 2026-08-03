import { config } from "../config";

const BASE = "https://api.paychangu.com";

function headers() {
  const h: Record<string, string> = {
    accept: "application/json",
    "content-type": "application/json",
  };
  if (config.paychangu.secretKey) {
    h.Authorization = `Bearer ${config.paychangu.secretKey}`;
  }
  return h;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchPaychangu(url: string, init?: RequestInit, retries = 4): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      return await fetch(url, {
        ...init,
        headers: { ...headers(), ...(init?.headers as Record<string, string>) },
      });
    } catch (err) {
      lastErr = err;
      if (attempt < retries - 1) {
        await sleep(800 * (attempt + 1));
      }
    }
  }
  throw lastErr;
}

export type MobileOperator = {
  id: number;
  name: string;
  ref_id: string;
  short_code: string;
};

const FALLBACK_OPERATORS: MobileOperator[] = [
  {
    id: 1,
    name: "TNM Mpamba",
    ref_id: "27494cb5-ba9e-437f-a114-4e7a7686bcca",
    short_code: "tnm",
  },
  {
    id: 2,
    name: "Airtel Money",
    ref_id: "20be6c20-adeb-4b5b-a7ba-0769820df4fb",
    short_code: "airtel",
  },
];

export async function getMobileOperators(): Promise<MobileOperator[]> {
  if (!config.paychangu.secretKey) return FALLBACK_OPERATORS;

  try {
    const res = await fetchPaychangu(`${BASE}/mobile-money`);
    const json = (await res.json()) as { data?: MobileOperator[] };
    if (json.data?.length) return json.data;
  } catch {
    /* fallback */
  }
  return FALLBACK_OPERATORS;
}

export type InitializePaymentInput = {
  chargeId: string;
  operatorRefId: string;
  mobile: string;
  email: string;
  firstName: string;
  lastName: string;
  amountMwk: number;
};

export async function initializeMobilePayment(input: InitializePaymentInput) {
  if (!config.paychangu.secretKey) {
    throw new Error("PayChangu is not configured. Set PAYCHANGU_SECRET_KEY in server .env");
  }

  const res = await fetchPaychangu(`${BASE}/mobile-money/payments/initialize`, {
    method: "POST",
    body: JSON.stringify({
      mobile_money_operator_ref_id: input.operatorRefId,
      mobile: input.mobile,
      email: input.email,
      first_name: input.firstName,
      last_name: input.lastName,
      amount: String(Math.round(input.amountMwk)),
      charge_id: input.chargeId,
    }),
  });

  const json = (await res.json()) as {
    status?: string;
    message?: string;
    data?: { ref_id?: string; status?: string; charge_id?: string };
  };

  if (!res.ok || json.status !== "success") {
    const detail = json.message ?? `PayChangu error (${res.status})`;
    throw new Error(`PayChangu: ${detail}`);
  }

  if (!json.data) {
    throw new Error("PayChangu returned success but no payment data.");
  }

  const data = json.data;
  return {
    ...data,
    verifyChargeId: String(data.charge_id ?? input.chargeId),
  };
}

export type VerifyPaymentResult = {
  ok: boolean;
  networkError?: boolean;
  paychanguStatus: string;
  paymentStatus: string;
  refId: string | null;
  message: string;
};

export async function verifyMobilePayment(chargeId: string): Promise<VerifyPaymentResult> {
  if (!config.paychangu.secretKey) {
    throw new Error("PayChangu is not configured.");
  }

  try {
    const res = await fetchPaychangu(
      `${BASE}/mobile-money/payments/${encodeURIComponent(chargeId)}/verify`,
      { method: "GET" },
      3,
    );

    const json = (await res.json()) as {
      status?: string;
      message?: string;
      data?: { status?: string; ref_id?: string };
    };

    return {
      ok: res.ok,
      paychanguStatus: json.status ?? "",
      paymentStatus: json.data?.status ?? "",
      refId: json.data?.ref_id ?? null,
      message: json.message ?? "",
    };
  } catch (err) {
    console.warn("[PayChangu] verify network error:", (err as Error).message);
    return {
      ok: false,
      networkError: true,
      paychanguStatus: "",
      paymentStatus: "",
      refId: null,
      message: "PayChangu is temporarily unreachable. Still checking your payment…",
    };
  }
}

export function normalizeMalawiMobile(raw: string): string {
  const trimmed = raw.trim().replace(/\s/g, "");
  const digits = trimmed.replace(/\D/g, "");
  if (digits.startsWith("265") && digits.length >= 12) return `0${digits.slice(3)}`;
  if (digits.startsWith("0") && digits.length >= 10) return digits.slice(0, 10);
  if (digits.length === 9) return `0${digits}`;
  return trimmed;
}
