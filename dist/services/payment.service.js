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
exports.getMobileOperators = void 0;
exports.startMobilePayment = startMobilePayment;
exports.verifyAndCompletePayment = verifyAndCompletePayment;
const uuid_1 = require("uuid");
const pool_1 = require("../db/pool");
const bookService = __importStar(require("./book.service"));
const licenseService = __importStar(require("./license.service"));
const paychangu_service_1 = require("./paychangu.service");
Object.defineProperty(exports, "getMobileOperators", { enumerable: true, get: function () { return paychangu_service_1.getMobileOperators; } });
const auth_service_1 = require("./auth.service");
const appError_1 = require("../utils/appError");
async function bumpBookRating(bookId) {
    const [rows] = await pool_1.pool.query("SELECT rating, ratings_count FROM books WHERE id = :id", { id: bookId });
    if (!rows[0])
        return;
    const oldCount = Number(rows[0].ratings_count);
    const oldRating = Number(rows[0].rating);
    const newCount = oldCount + 1;
    const newRating = (oldRating * oldCount + 5) / newCount;
    await pool_1.pool.query("UPDATE books SET rating = :rating, ratings_count = :count WHERE id = :id", { id: bookId, rating: newRating.toFixed(2), count: newCount });
}
async function grantPurchase(userId, bookId, amount) {
    const [existing] = await pool_1.pool.query("SELECT id FROM purchases WHERE user_id = :userId AND book_id = :bookId", { userId, bookId });
    if (!existing[0]) {
        await pool_1.pool.query("INSERT INTO purchases (id, user_id, book_id, amount) VALUES (:id, :userId, :bookId, :amount)", { id: (0, uuid_1.v4)(), userId, bookId, amount });
        await bumpBookRating(bookId);
    }
}
async function completeSuccessfulPayment(payment, deviceId, refId) {
    await pool_1.pool.query(`UPDATE payments SET status = 'success', completed_at = NOW(),
     paychangu_ref_id = COALESCE(:refId, paychangu_ref_id) WHERE id = :id`, { id: payment.id, refId: refId ?? null });
    await grantPurchase(payment.user_id, payment.book_id, Number(payment.amount));
    const licenseKey = await licenseService.issueLicense(payment.user_id, payment.book_id, deviceId, payment.id);
    return { bookId: payment.book_id, licenseKey };
}
async function startMobilePayment(userId, bookId, operatorRefId, operatorName, mobileRaw, deviceId) {
    const book = await bookService.getBookById(bookId, true);
    if (!book)
        throw new appError_1.AppError("Book not found.", 404, "not_found");
    if (book.isFree)
        throw new appError_1.AppError("This book is free. Add it directly to your library.", 400, "free_book");
    const [owned] = await pool_1.pool.query("SELECT id FROM purchases WHERE user_id = :userId AND book_id = :bookId", { userId, bookId });
    if (owned[0])
        return { alreadyOwned: true };
    const user = await (0, auth_service_1.getUserById)(userId);
    if (!user)
        throw new appError_1.AppError("User not found.", 404, "not_found");
    const mobile = (0, paychangu_service_1.normalizeMalawiMobile)(mobileRaw);
    if (!/^0[89]\d{8}$/.test(mobile)) {
        throw new appError_1.AppError("Enter a valid Malawi mobile number (e.g. 0991234567).", 400, "validation");
    }
    if (!deviceId.trim()) {
        throw new appError_1.AppError("Device ID is required for licensing.", 400, "validation");
    }
    const merchantRef = `folio-${(0, uuid_1.v4)()}`;
    const paymentId = (0, uuid_1.v4)();
    // 1. Record pending order in ledger before contacting PayChangu
    await pool_1.pool.query(`INSERT INTO payments (
       id, user_id, book_id, charge_id, merchant_ref, paychangu_ref_id, amount,
       operator_ref_id, operator_name, mobile, device_id, status
     ) VALUES (
       :id, :userId, :bookId, :chargeId, :merchantRef, NULL, :amount,
       :opRef, :opName, :mobile, :deviceId, 'pending'
     )`, {
        id: paymentId,
        userId,
        bookId,
        chargeId: merchantRef,
        merchantRef,
        amount: book.price,
        opRef: operatorRefId,
        opName: operatorName,
        mobile,
        deviceId,
    });
    const nameParts = user.name.trim().split(/\s+/);
    const firstName = nameParts[0] ?? "Folio";
    const lastName = nameParts.slice(1).join(" ") || "Reader";
    try {
        // 2. Send payment request to PayChangu (PIN prompt on customer's phone)
        const paychangu = await (0, paychangu_service_1.initializeMobilePayment)({
            chargeId: merchantRef,
            operatorRefId,
            mobile,
            email: user.email,
            firstName,
            lastName,
            amountMwk: book.price,
        });
        const verifyChargeId = paychangu.verifyChargeId;
        await pool_1.pool.query(`UPDATE payments SET charge_id = :chargeId, paychangu_ref_id = :refId WHERE id = :id`, { id: paymentId, chargeId: verifyChargeId, refId: paychangu.ref_id ?? null });
        return {
            chargeId: verifyChargeId,
            paymentId,
            message: "Check your phone to approve the mobile money payment.",
        };
    }
    catch (err) {
        await pool_1.pool.query("UPDATE payments SET status = 'failed', completed_at = NOW() WHERE id = :id", { id: paymentId });
        throw err;
    }
}
async function verifyAndCompletePayment(userId, chargeId, deviceId) {
    const [rows] = await pool_1.pool.query("SELECT * FROM payments WHERE charge_id = :chargeId AND user_id = :userId LIMIT 1", { chargeId, userId });
    if (!rows[0])
        throw new appError_1.AppError("Payment not found.", 404, "not_found");
    const payment = rows[0];
    const resolvedDeviceId = (deviceId || payment.device_id || "").trim();
    if (payment.status === "success") {
        let licenseKey;
        if (resolvedDeviceId) {
            licenseKey = await licenseService.issueLicense(userId, payment.book_id, resolvedDeviceId, payment.id);
        }
        return {
            status: "success",
            bookId: payment.book_id,
            licenseKey,
        };
    }
    if (payment.status === "failed") {
        return { status: "failed", message: "Payment failed or was cancelled." };
    }
    await pool_1.pool.query("UPDATE payments SET verify_attempts = verify_attempts + 1, last_verified_at = NOW() WHERE id = :id", { id: payment.id });
    const result = await (0, paychangu_service_1.verifyMobilePayment)(chargeId);
    if (result.networkError) {
        return {
            status: "pending",
            message: result.message || "Still waiting for PayChangu confirmation…",
        };
    }
    const success = result.paymentStatus === "success" ||
        result.paychanguStatus === "successful" ||
        result.paychanguStatus === "success";
    if (success) {
        if (!resolvedDeviceId) {
            throw new appError_1.AppError("Device ID is required to issue a license.", 400, "validation");
        }
        const completed = await completeSuccessfulPayment(payment, resolvedDeviceId, result.refId);
        return {
            status: "success",
            bookId: completed.bookId,
            licenseKey: completed.licenseKey,
        };
    }
    const failed = result.paymentStatus === "failed" ||
        result.paymentStatus === "cancelled" ||
        result.paymentStatus === "canceled";
    if (failed) {
        await pool_1.pool.query("UPDATE payments SET status = 'failed', completed_at = NOW() WHERE id = :id", {
            id: payment.id,
        });
        return { status: "failed", message: result.message || "Payment was not completed." };
    }
    return { status: "pending", message: "Waiting for payment approval on your phone." };
}
