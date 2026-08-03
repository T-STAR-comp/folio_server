"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.reconcilePayments = reconcilePayments;
exports.startReconciliationLoop = startReconciliationLoop;
const pool_1 = require("../db/pool");
const licenseService = __importStar(require("./license.service"));
const payment_service_1 = require("./payment.service");
const STALE_MINUTES = 3;
const RECONCILE_INTERVAL_MS = 2 * 60 * 1000;
/** Re-verify pending ledger entries and backfill missing licenses on successful orders. */
async function reconcilePayments() {
    let checked = 0;
    let completed = 0;
    let licensed = 0;
    const [pending] = await pool_1.pool.query(`SELECT id, user_id, charge_id, book_id, device_id, status, created_at
     FROM payments
     WHERE status = 'pending'
       AND created_at < DATE_SUB(NOW(), INTERVAL :mins MINUTE)
     ORDER BY created_at ASC
     LIMIT 50`, { mins: STALE_MINUTES });
    for (const row of pending) {
        checked++;
        const result = await (0, payment_service_1.verifyAndCompletePayment)(row.user_id, row.charge_id, row.device_id);
        if (result.status === "success")
            completed++;
    }
    const [successNoLicense] = await pool_1.pool.query(`SELECT p.id, p.user_id, p.book_id, p.device_id
     FROM payments p
     LEFT JOIN book_licenses bl ON bl.payment_id = p.id
     WHERE p.status = 'success' AND bl.id IS NULL
     LIMIT 50`);
    for (const row of successNoLicense) {
        checked++;
        const deviceId = row.device_id || "unknown-device";
        await licenseService.issueLicense(row.user_id, row.book_id, deviceId, row.id);
        licensed++;
    }
    if (checked > 0) {
        console.log(`[reconcile] checked=${checked} completed=${completed} licensed=${licensed}`);
    }
    return { checked, completed, licensed };
}
function startReconciliationLoop() {
    reconcilePayments().catch((err) => console.error("[reconcile]", err));
    setInterval(() => {
        reconcilePayments().catch((err) => console.error("[reconcile]", err));
    }, RECONCILE_INTERVAL_MS);
}
