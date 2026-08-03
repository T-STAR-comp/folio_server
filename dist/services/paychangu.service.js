"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getMobileOperators = getMobileOperators;
exports.initializeMobilePayment = initializeMobilePayment;
exports.verifyMobilePayment = verifyMobilePayment;
exports.normalizeMalawiMobile = normalizeMalawiMobile;
const config_1 = require("../config");
const BASE = "https://api.paychangu.com";
function headers() {
    const h = {
        accept: "application/json",
        "content-type": "application/json",
    };
    if (config_1.config.paychangu.secretKey) {
        h.Authorization = `Bearer ${config_1.config.paychangu.secretKey}`;
    }
    return h;
}
function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}
async function fetchPaychangu(url, init, retries = 4) {
    let lastErr;
    for (let attempt = 0; attempt < retries; attempt++) {
        try {
            return await fetch(url, {
                ...init,
                headers: { ...headers(), ...init?.headers },
            });
        }
        catch (err) {
            lastErr = err;
            if (attempt < retries - 1) {
                await sleep(800 * (attempt + 1));
            }
        }
    }
    throw lastErr;
}
const FALLBACK_OPERATORS = [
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
async function getMobileOperators() {
    if (!config_1.config.paychangu.secretKey)
        return FALLBACK_OPERATORS;
    try {
        const res = await fetchPaychangu(`${BASE}/mobile-money`);
        const json = (await res.json());
        if (json.data?.length)
            return json.data;
    }
    catch {
        /* fallback */
    }
    return FALLBACK_OPERATORS;
}
async function initializeMobilePayment(input) {
    if (!config_1.config.paychangu.secretKey) {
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
    const json = (await res.json());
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
async function verifyMobilePayment(chargeId) {
    if (!config_1.config.paychangu.secretKey) {
        throw new Error("PayChangu is not configured.");
    }
    try {
        const res = await fetchPaychangu(`${BASE}/mobile-money/payments/${encodeURIComponent(chargeId)}/verify`, { method: "GET" }, 3);
        const json = (await res.json());
        return {
            ok: res.ok,
            paychanguStatus: json.status ?? "",
            paymentStatus: json.data?.status ?? "",
            refId: json.data?.ref_id ?? null,
            message: json.message ?? "",
        };
    }
    catch (err) {
        console.warn("[PayChangu] verify network error:", err.message);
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
function normalizeMalawiMobile(raw) {
    const trimmed = raw.trim().replace(/\s/g, "");
    const digits = trimmed.replace(/\D/g, "");
    if (digits.startsWith("265") && digits.length >= 12)
        return `0${digits.slice(3)}`;
    if (digits.startsWith("0") && digits.length >= 10)
        return digits.slice(0, 10);
    if (digits.length === 9)
        return `0${digits}`;
    return trimmed;
}
