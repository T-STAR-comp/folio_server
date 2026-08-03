"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.issueLicense = issueLicense;
exports.getUserLicenses = getUserLicenses;
exports.hasLicenseForPayment = hasLicenseForPayment;
exports.verifyLicenseKey = verifyLicenseKey;
const crypto_1 = __importDefault(require("crypto"));
const uuid_1 = require("uuid");
const config_1 = require("../config");
const pool_1 = require("../db/pool");
function signLicense(userId, bookId, deviceId) {
    const base = `${userId}:${bookId}:${deviceId}`;
    const sig = crypto_1.default.createHmac("sha256", config_1.config.jwt.secret).update(base).digest("hex").slice(0, 40);
    return `FL-${sig}`;
}
async function issueLicense(userId, bookId, deviceId, paymentId) {
    const [existing] = await pool_1.pool.query(`SELECT license_key FROM book_licenses
     WHERE user_id = :userId AND book_id = :bookId AND device_id = :deviceId LIMIT 1`, { userId, bookId, deviceId });
    if (existing[0])
        return existing[0].license_key;
    const licenseKey = signLicense(userId, bookId, deviceId);
    await pool_1.pool.query(`INSERT INTO book_licenses (id, user_id, book_id, payment_id, device_id, license_key)
     VALUES (:id, :userId, :bookId, :paymentId, :deviceId, :licenseKey)`, { id: (0, uuid_1.v4)(), userId, bookId, paymentId: paymentId ?? null, deviceId, licenseKey });
    return licenseKey;
}
async function getUserLicenses(userId) {
    const [rows] = await pool_1.pool.query(`SELECT book_id, license_key, device_id FROM book_licenses WHERE user_id = :userId`, { userId });
    return rows.map((r) => ({
        bookId: r.book_id,
        licenseKey: r.license_key,
        deviceId: r.device_id,
    }));
}
async function hasLicenseForPayment(paymentId) {
    const [rows] = await pool_1.pool.query("SELECT id FROM book_licenses WHERE payment_id = :paymentId LIMIT 1", { paymentId });
    return Boolean(rows[0]);
}
function verifyLicenseKey(licenseKey, userId, bookId, deviceId) {
    return licenseKey === signLicense(userId, bookId, deviceId);
}
