"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runMigrations = runMigrations;
const config_1 = require("../config");
const MIGRATIONS = [
    `ALTER TABLE books ADD COLUMN is_free TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE payments ADD COLUMN merchant_ref VARCHAR(100) NULL`,
    `ALTER TABLE payments ADD COLUMN device_id VARCHAR(128) NULL`,
    `ALTER TABLE payments ADD COLUMN verify_attempts INT NOT NULL DEFAULT 0`,
    `ALTER TABLE payments ADD COLUMN last_verified_at DATETIME NULL`,
];
/** Idempotent patches for databases created before newer columns/tables. */
async function runMigrations(conn) {
    await conn.query(`USE \`${config_1.config.db.database}\``);
    for (const sql of MIGRATIONS) {
        try {
            await conn.query(sql);
        }
        catch (err) {
            const msg = err.message ?? "";
            if (!msg.includes("Duplicate column"))
                throw err;
        }
    }
    await conn.query(`
    CREATE TABLE IF NOT EXISTS book_licenses (
      id           CHAR(36)      NOT NULL PRIMARY KEY,
      user_id      CHAR(36)      NOT NULL,
      book_id      CHAR(36)      NOT NULL,
      payment_id   CHAR(36)      NULL,
      device_id    VARCHAR(128)  NOT NULL,
      license_key  VARCHAR(128)  NOT NULL UNIQUE,
      issued_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_license_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_license_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
      CONSTRAINT fk_license_payment FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE SET NULL,
      UNIQUE KEY uq_license_user_book_device (user_id, book_id, device_id),
      INDEX idx_licenses_user (user_id),
      INDEX idx_licenses_payment (payment_id)
    ) ENGINE=InnoDB
  `);
}
