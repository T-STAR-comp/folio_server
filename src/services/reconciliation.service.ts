import { pool, Row } from "../db/pool";
import * as licenseService from "./license.service";
import { verifyAndCompletePayment } from "./payment.service";

const STALE_MINUTES = 3;
const RECONCILE_INTERVAL_MS = 2 * 60 * 1000;

/** Re-verify pending ledger entries and backfill missing licenses on successful orders. */
export async function reconcilePayments(): Promise<{ checked: number; completed: number; licensed: number }> {
  let checked = 0;
  let completed = 0;
  let licensed = 0;

  const [pending] = await pool.query<Row[]>(
    `SELECT id, user_id, charge_id, book_id, device_id, status, created_at
     FROM payments
     WHERE status = 'pending'
       AND created_at < DATE_SUB(NOW(), INTERVAL :mins MINUTE)
     ORDER BY created_at ASC
     LIMIT 50`,
    { mins: STALE_MINUTES },
  );

  for (const row of pending) {
    checked++;
    const result = await verifyAndCompletePayment(
      row.user_id as string,
      row.charge_id as string,
      row.device_id as string | null,
    );
    if (result.status === "success") completed++;
  }

  const [successNoLicense] = await pool.query<Row[]>(
    `SELECT p.id, p.user_id, p.book_id, p.device_id
     FROM payments p
     LEFT JOIN book_licenses bl ON bl.payment_id = p.id
     WHERE p.status = 'success' AND bl.id IS NULL
     LIMIT 50`,
  );

  for (const row of successNoLicense) {
    checked++;
    const deviceId = (row.device_id as string) || "unknown-device";
    await licenseService.issueLicense(
      row.user_id as string,
      row.book_id as string,
      deviceId,
      row.id as string,
    );
    licensed++;
  }

  if (checked > 0) {
    console.log(`[reconcile] checked=${checked} completed=${completed} licensed=${licensed}`);
  }
  return { checked, completed, licensed };
}

export function startReconciliationLoop() {
  reconcilePayments().catch((err) => console.error("[reconcile]", err));
  setInterval(() => {
    reconcilePayments().catch((err) => console.error("[reconcile]", err));
  }, RECONCILE_INTERVAL_MS);
}
