import bcrypt from "bcryptjs";
import crypto from "crypto";
import { v4 as uuid } from "uuid";
import { config } from "../config";
import { pool, Row } from "../db/pool";

export type DbUser = {
  id: string;
  email: string;
  name: string;
  role: "user" | "admin";
  created_at: Date;
};

function toClientUser(row: DbUser) {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function findUserByEmail(email: string): Promise<(DbUser & { password_hash: string }) | null> {
  const [rows] = await pool.query<Row[]>(
    "SELECT id, email, name, role, password_hash, created_at FROM users WHERE email = :email",
    { email: email.toLowerCase() },
  );
  return (rows[0] as DbUser & { password_hash: string }) ?? null;
}

export async function createUser(name: string, email: string, password: string, role: "user" | "admin" = "user") {
  const id = uuid();
  const hash = await bcrypt.hash(password, 12);
  await pool.query(
    `INSERT INTO users (id, email, name, password_hash, role) VALUES (:id, :email, :name, :hash, :role)`,
    { id, email: email.toLowerCase(), name, hash, role },
  );
  const [rows] = await pool.query<Row[]>(
    "SELECT id, email, name, role, created_at FROM users WHERE id = :id",
    { id },
  );
  return toClientUser(rows[0] as DbUser);
}

export async function verifyPassword(email: string, password: string) {
  const user = await findUserByEmail(email);
  if (!user) return null;
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) return null;
  return toClientUser(user);
}

export async function getUserById(id: string) {
  const [rows] = await pool.query<Row[]>(
    "SELECT id, email, name, role, created_at FROM users WHERE id = :id",
    { id },
  );
  if (!rows[0]) return null;
  return toClientUser(rows[0] as DbUser);
}

export async function updateUserProfile(id: string, patch: { name?: string; email?: string }) {
  const fields: string[] = [];
  const params: Record<string, string> = { id };
  if (patch.name) {
    fields.push("name = :name");
    params.name = patch.name;
  }
  if (patch.email) {
    fields.push("email = :email");
    params.email = patch.email.toLowerCase();
  }
  if (fields.length === 0) return getUserById(id);
  await pool.query(`UPDATE users SET ${fields.join(", ")} WHERE id = :id`, params);
  return getUserById(id);
}

export async function createPasswordResetToken(email: string): Promise<string | null> {
  const user = await findUserByEmail(email);
  if (!user) return null;

  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const id = uuid();
  const expires = new Date(Date.now() + 60 * 60 * 1000);

  await pool.query("DELETE FROM password_reset_tokens WHERE user_id = :userId", { userId: user.id });
  await pool.query(
    `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at) VALUES (:id, :userId, :hash, :expires)`,
    { id, userId: user.id, hash: tokenHash, expires },
  );

  return token;
}

export async function resetPasswordWithToken(token: string, newPassword: string): Promise<boolean> {
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const [rows] = await pool.query<Row[]>(
    `SELECT id, user_id FROM password_reset_tokens
     WHERE token_hash = :hash AND expires_at > NOW() AND used_at IS NULL LIMIT 1`,
    { hash: tokenHash },
  );
  if (!rows[0]) return false;

  const hash = await bcrypt.hash(newPassword, 12);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query("UPDATE users SET password_hash = :hash WHERE id = :userId", {
      hash,
      userId: rows[0].user_id,
    });
    await conn.query("UPDATE password_reset_tokens SET used_at = NOW() WHERE id = :id", { id: rows[0].id });
    await conn.commit();
    return true;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

export async function listUsers() {
  const [rows] = await pool.query<Row[]>(
    "SELECT id, email, name, role, created_at FROM users ORDER BY created_at DESC",
  );
  return rows.map((r) => ({
    ...toClientUser(r as DbUser),
    role: (r as DbUser).role,
  }));
}

/** Ensures the admin from .env exists; in dev, keeps password in sync with ADMIN_PASSWORD. */
export async function ensureAdminAccount() {
  const email = config.admin.email.toLowerCase();
  const existing = await findUserByEmail(email);

  if (existing) {
    const hash = await bcrypt.hash(config.admin.password, 12);
    if (config.nodeEnv === "development") {
      await pool.query(
        `UPDATE users SET role = 'admin', name = :name, password_hash = :hash WHERE id = :id`,
        { id: existing.id, name: config.admin.name, hash },
      );
    } else if (existing.role !== "admin") {
      await pool.query(`UPDATE users SET role = 'admin', name = :name WHERE id = :id`, {
        id: existing.id,
        name: config.admin.name,
      });
    }
    console.log(`Admin account ready: ${email}`);
    return;
  }

  await createUser(config.admin.name, email, config.admin.password, "admin");
  console.log(`Admin account created: ${email}`);
}
