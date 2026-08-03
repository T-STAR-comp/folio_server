import crypto from "crypto";
import { v4 as uuid } from "uuid";
import { config } from "../config";
import { pool, Row } from "../db/pool";

function signLicense(userId: string, bookId: string, deviceId: string): string {
  const base = `${userId}:${bookId}:${deviceId}`;
  const sig = crypto.createHmac("sha256", config.jwt.secret).update(base).digest("hex").slice(0, 40);
  return `FL-${sig}`;
}

export async function issueLicense(
  userId: string,
  bookId: string,
  deviceId: string,
  paymentId?: string | null,
): Promise<string> {
  const [existing] = await pool.query<Row[]>(
    `SELECT license_key FROM book_licenses
     WHERE user_id = :userId AND book_id = :bookId AND device_id = :deviceId LIMIT 1`,
    { userId, bookId, deviceId },
  );
  if (existing[0]) return existing[0].license_key as string;

  const licenseKey = signLicense(userId, bookId, deviceId);
  await pool.query(
    `INSERT INTO book_licenses (id, user_id, book_id, payment_id, device_id, license_key)
     VALUES (:id, :userId, :bookId, :paymentId, :deviceId, :licenseKey)`,
    { id: uuid(), userId, bookId, paymentId: paymentId ?? null, deviceId, licenseKey },
  );
  return licenseKey;
}

export async function getUserLicenses(userId: string): Promise<{ bookId: string; licenseKey: string; deviceId: string }[]> {
  const [rows] = await pool.query<Row[]>(
    `SELECT book_id, license_key, device_id FROM book_licenses WHERE user_id = :userId`,
    { userId },
  );
  return rows.map((r) => ({
    bookId: r.book_id as string,
    licenseKey: r.license_key as string,
    deviceId: r.device_id as string,
  }));
}

export async function hasLicenseForPayment(paymentId: string): Promise<boolean> {
  const [rows] = await pool.query<Row[]>(
    "SELECT id FROM book_licenses WHERE payment_id = :paymentId LIMIT 1",
    { paymentId },
  );
  return Boolean(rows[0]);
}

export function verifyLicenseKey(licenseKey: string, userId: string, bookId: string, deviceId: string): boolean {
  return licenseKey === signLicense(userId, bookId, deviceId);
}
