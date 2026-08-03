"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.findUserByEmail = findUserByEmail;
exports.createUser = createUser;
exports.verifyPassword = verifyPassword;
exports.getUserById = getUserById;
exports.updateUserProfile = updateUserProfile;
exports.createPasswordResetToken = createPasswordResetToken;
exports.resetPasswordWithToken = resetPasswordWithToken;
exports.listUsers = listUsers;
exports.ensureAdminAccount = ensureAdminAccount;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const crypto_1 = __importDefault(require("crypto"));
const uuid_1 = require("uuid");
const config_1 = require("../config");
const pool_1 = require("../db/pool");
function toClientUser(row) {
    return {
        id: row.id,
        email: row.email,
        name: row.name,
        createdAt: new Date(row.created_at).toISOString(),
    };
}
async function findUserByEmail(email) {
    const [rows] = await pool_1.pool.query("SELECT id, email, name, role, password_hash, created_at FROM users WHERE email = :email", { email: email.toLowerCase() });
    return rows[0] ?? null;
}
async function createUser(name, email, password, role = "user") {
    const id = (0, uuid_1.v4)();
    const hash = await bcryptjs_1.default.hash(password, 12);
    await pool_1.pool.query(`INSERT INTO users (id, email, name, password_hash, role) VALUES (:id, :email, :name, :hash, :role)`, { id, email: email.toLowerCase(), name, hash, role });
    const [rows] = await pool_1.pool.query("SELECT id, email, name, role, created_at FROM users WHERE id = :id", { id });
    return toClientUser(rows[0]);
}
async function verifyPassword(email, password) {
    const user = await findUserByEmail(email);
    if (!user)
        return null;
    const ok = await bcryptjs_1.default.compare(password, user.password_hash);
    if (!ok)
        return null;
    return toClientUser(user);
}
async function getUserById(id) {
    const [rows] = await pool_1.pool.query("SELECT id, email, name, role, created_at FROM users WHERE id = :id", { id });
    if (!rows[0])
        return null;
    return toClientUser(rows[0]);
}
async function updateUserProfile(id, patch) {
    const fields = [];
    const params = { id };
    if (patch.name) {
        fields.push("name = :name");
        params.name = patch.name;
    }
    if (patch.email) {
        fields.push("email = :email");
        params.email = patch.email.toLowerCase();
    }
    if (fields.length === 0)
        return getUserById(id);
    await pool_1.pool.query(`UPDATE users SET ${fields.join(", ")} WHERE id = :id`, params);
    return getUserById(id);
}
async function createPasswordResetToken(email) {
    const user = await findUserByEmail(email);
    if (!user)
        return null;
    const token = crypto_1.default.randomBytes(32).toString("hex");
    const tokenHash = crypto_1.default.createHash("sha256").update(token).digest("hex");
    const id = (0, uuid_1.v4)();
    const expires = new Date(Date.now() + 60 * 60 * 1000);
    await pool_1.pool.query("DELETE FROM password_reset_tokens WHERE user_id = :userId", { userId: user.id });
    await pool_1.pool.query(`INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at) VALUES (:id, :userId, :hash, :expires)`, { id, userId: user.id, hash: tokenHash, expires });
    return token;
}
async function resetPasswordWithToken(token, newPassword) {
    const tokenHash = crypto_1.default.createHash("sha256").update(token).digest("hex");
    const [rows] = await pool_1.pool.query(`SELECT id, user_id FROM password_reset_tokens
     WHERE token_hash = :hash AND expires_at > NOW() AND used_at IS NULL LIMIT 1`, { hash: tokenHash });
    if (!rows[0])
        return false;
    const hash = await bcryptjs_1.default.hash(newPassword, 12);
    const conn = await pool_1.pool.getConnection();
    try {
        await conn.beginTransaction();
        await conn.query("UPDATE users SET password_hash = :hash WHERE id = :userId", {
            hash,
            userId: rows[0].user_id,
        });
        await conn.query("UPDATE password_reset_tokens SET used_at = NOW() WHERE id = :id", { id: rows[0].id });
        await conn.commit();
        return true;
    }
    catch (e) {
        await conn.rollback();
        throw e;
    }
    finally {
        conn.release();
    }
}
async function listUsers() {
    const [rows] = await pool_1.pool.query("SELECT id, email, name, role, created_at FROM users ORDER BY created_at DESC");
    return rows.map((r) => ({
        ...toClientUser(r),
        role: r.role,
    }));
}
/** Ensures the admin from .env exists; in dev, keeps password in sync with ADMIN_PASSWORD. */
async function ensureAdminAccount() {
    const email = config_1.config.admin.email.toLowerCase();
    const existing = await findUserByEmail(email);
    if (existing) {
        const hash = await bcryptjs_1.default.hash(config_1.config.admin.password, 12);
        if (config_1.config.nodeEnv === "development") {
            await pool_1.pool.query(`UPDATE users SET role = 'admin', name = :name, password_hash = :hash WHERE id = :id`, { id: existing.id, name: config_1.config.admin.name, hash });
        }
        else if (existing.role !== "admin") {
            await pool_1.pool.query(`UPDATE users SET role = 'admin', name = :name WHERE id = :id`, {
                id: existing.id,
                name: config_1.config.admin.name,
            });
        }
        console.log(`Admin account ready: ${email}`);
        return;
    }
    await createUser(config_1.config.admin.name, email, config_1.config.admin.password, "admin");
    console.log(`Admin account created: ${email}`);
}
