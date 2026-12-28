import { v4 as uuid } from "uuid";
import { pool, Row } from "../db/pool";
import * as bookService from "./book.service";
import * as licenseService from "./license.service";
import {
  getMobileOperators,
  initializeMobilePayment,
  normalizeMalawiMobile,
  verifyMobilePayment,
} from "./paychangu.service";
import { getUserById } from "./auth.service";
import { AppError } from "../utils/appError";

export { getMobileOperators };

async function bumpBookRating(bookId: string) {
  const [rows] = await pool.query<Row[]>(
    "SELECT rating, ratings_count FROM books WHERE id = :id",
    { id: bookId },
  );
  if (!rows[0]) return;
  const oldCount = Number(rows[0].ratings_count);
  const oldRating = Number(rows[0].rating);
  const newCount = oldCount + 1;
  const newRating = (oldRating * oldCount + 5) / newCount;
  await pool.query(
    "UPDATE books SET rating = :rating, ratings_count = :count WHERE id = :id",
    { id: bookId, rating: newRating.toFixed(2), count: newCount },
  );
}

async function grantPurchase(userId: string, bookId: string, amount: number) {
  const [existing] = await pool.query<Row[]>(
    "SELECT id FROM purchases WHERE user_id = :userId AND book_id = :bookId",
    { userId, bookId },
  );
  if (!existing[0]) {
    await pool.query(
      "INSERT INTO purchases (id, user_id, book_id, amount) VALUES (:id, :userId, :bookId, :amount)",
      { id: uuid(), userId, bookId, amount },
    );
    await bumpBookRating(bookId);
  }
}

async function completeSuccessfulPayment(
  payment: Row,
  deviceId: string,
  refId?: string | null,
): Promise<{ bookId: string; licenseKey: string }> {
  await pool.query(
    `UPDATE payments SET status = 'success', completed_at = NOW(),
     paychangu_ref_id = COALESCE(:refId, paychangu_ref_id) WHERE id = :id`,
    { id: payment.id, refId: refId ?? null },
  );
  await grantPurchase(payment.user_id as string, payment.book_id as string, Number(payment.amount));
  const licenseKey = await licenseService.issueLicense(
    payment.user_id as string,
    payment.book_id as string,
    deviceId,
    payment.id as string,
  );
  return { bookId: payment.book_id as string, licenseKey };
}

export async function startMobilePayment(
  userId: string,
  bookId: string,
  operatorRefId: string,
  operatorName: string,
  mobileRaw: string,
  deviceId: string,
) {
  const book = await bookService.getBookById(bookId, true);
  if (!book) throw new AppError("Book not found.", 404, "not_found");
  if (book.isFree) throw new AppError("This book is free. Add it directly to your library.", 400, "free_book");

  const [owned] = await pool.query<Row[]>(
    "SELECT id FROM purchases WHERE user_id = :userId AND book_id = :bookId",
    { userId, bookId },
  );
  if (owned[0]) return { alreadyOwned: true as const };

  const user = await getUserById(userId);
  if (!user) throw new AppError("User not found.", 404, "not_found");

  const mobile = normalizeMalawiMobile(mobileRaw);
  if (!/^0[89]\d{8}$/.test(mobile)) {
    throw new AppError("Enter a valid Malawi mobile number (e.g. 0991234567).", 400, "validation");
  }

  if (!deviceId.trim()) {
    throw new AppError("Device ID is required for licensing.", 400, "validation");
  }

  const merchantRef = `folio-${uuid()}`;
  const paymentId = uuid();

  // 1. Record pending order in ledger before contacting PayChangu
  await pool.query(
    `INSERT INTO payments (
       id, user_id, book_id, charge_id, merchant_ref, paychangu_ref_id, amount,
       operator_ref_id, operator_name, mobile, device_id, status
     ) VALUES (
       :id, :userId, :bookId, :chargeId, :merchantRef, NULL, :amount,
       :opRef, :opName, :mobile, :deviceId, 'pending'
     )`,
    {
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
    },
  );

  const nameParts = user.name.trim().split(/\s+/);
  const firstName = nameParts[0] ?? "Folio";
  const lastName = nameParts.slice(1).join(" ") || "Reader";

  try {
    // 2. Send payment request to PayChangu (PIN prompt on customer's phone)
    const paychangu = await initializeMobilePayment({
      chargeId: merchantRef,
      operatorRefId,
      mobile,
      email: user.email,
      firstName,
      lastName,
      amountMwk: book.price,
    });

    const verifyChargeId = paychangu.verifyChargeId;

    await pool.query(
      `UPDATE payments SET charge_id = :chargeId, paychangu_ref_id = :refId WHERE id = :id`,
      { id: paymentId, chargeId: verifyChargeId, refId: paychangu.ref_id ?? null },
    );

    return {
      chargeId: verifyChargeId,
      paymentId,
      message: "Check your phone to approve the mobile money payment.",
    };
  } catch (err) {
    await pool.query(
      "UPDATE payments SET status = 'failed', completed_at = NOW() WHERE id = :id",
      { id: paymentId },
    );
    throw err;
  }
}

export async function verifyAndCompletePayment(
  userId: string,
  chargeId: string,
  deviceId?: string | null,
) {
  const [rows] = await pool.query<Row[]>(
    "SELECT * FROM payments WHERE charge_id = :chargeId AND user_id = :userId LIMIT 1",
    { chargeId, userId },
  );
  if (!rows[0]) throw new AppError("Payment not found.", 404, "not_found");
  const payment = rows[0];
  const resolvedDeviceId = (deviceId || (payment.device_id as string) || "").trim();

  if (payment.status === "success") {
    let licenseKey: string | undefined;
    if (resolvedDeviceId) {
      licenseKey = await licenseService.issueLicense(
        userId,
        payment.book_id as string,
        resolvedDeviceId,
        payment.id as string,
      );
    }
    return {
      status: "success" as const,
      bookId: payment.book_id as string,
      licenseKey,
    };
  }
  if (payment.status === "failed") {
    return { status: "failed" as const, message: "Payment failed or was cancelled." };
  }

  await pool.query(
    "UPDATE payments SET verify_attempts = verify_attempts + 1, last_verified_at = NOW() WHERE id = :id",
    { id: payment.id },
  );

  const result = await verifyMobilePayment(chargeId);

  if (result.networkError) {
    return {
      status: "pending" as const,
      message: result.message || "Still waiting for PayChangu confirmation…",
    };
  }

  const success =
    result.paymentStatus === "success" ||
    result.paychanguStatus === "successful" ||
    result.paychanguStatus === "success";

  if (success) {
    if (!resolvedDeviceId) {
      throw new AppError("Device ID is required to issue a license.", 400, "validation");
    }
    const completed = await completeSuccessfulPayment(payment, resolvedDeviceId, result.refId);
    return {
      status: "success" as const,
      bookId: completed.bookId,
      licenseKey: completed.licenseKey,
    };
  }

  const failed =
    result.paymentStatus === "failed" ||
    result.paymentStatus === "cancelled" ||
    result.paymentStatus === "canceled";
  if (failed) {
    await pool.query("UPDATE payments SET status = 'failed', completed_at = NOW() WHERE id = :id", {
      id: payment.id,
    });
    return { status: "failed" as const, message: result.message || "Payment was not completed." };
  }

  return { status: "pending" as const, message: "Waiting for payment approval on your phone." };
}
