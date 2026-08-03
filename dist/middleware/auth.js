"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.signToken = signToken;
exports.requireAuth = requireAuth;
exports.requireAdmin = requireAdmin;
exports.optionalAuth = optionalAuth;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const config_1 = require("../config");
const pool_1 = require("../db/pool");
function signToken(user) {
    return jsonwebtoken_1.default.sign({ sub: user.id, email: user.email, name: user.name, role: user.role }, config_1.config.jwt.secret, { expiresIn: config_1.config.jwt.expiresIn });
}
async function requireAuth(req, res, next) {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
        return res.status(401).json({ code: "unauthorized", message: "Authentication required." });
    }
    try {
        const payload = jsonwebtoken_1.default.verify(header.slice(7), config_1.config.jwt.secret);
        const [rows] = await pool_1.pool.query("SELECT id, email, name, role FROM users WHERE id = :id", {
            id: payload.sub,
        });
        if (!rows[0]) {
            return res.status(401).json({ code: "unauthorized", message: "Invalid session." });
        }
        req.user = rows[0];
        next();
    }
    catch {
        return res.status(401).json({ code: "unauthorized", message: "Invalid or expired token." });
    }
}
function requireAdmin(req, res, next) {
    if (!req.user || req.user.role !== "admin") {
        return res.status(403).json({ code: "forbidden", message: "Admin access required." });
    }
    next();
}
function optionalAuth(req, _res, next) {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer "))
        return next();
    jsonwebtoken_1.default.verify(header.slice(7), config_1.config.jwt.secret, async (err, payload) => {
        if (err || !payload || typeof payload === "string")
            return next();
        try {
            const [rows] = await pool_1.pool.query("SELECT id, email, name, role FROM users WHERE id = :id", {
                id: payload.sub,
            });
            if (rows[0])
                req.user = rows[0];
        }
        catch {
            /* ignore */
        }
        next();
    });
}
