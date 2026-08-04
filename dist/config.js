"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.config = void 0;
exports.fileUrl = fileUrl;
const dotenv_1 = __importDefault(require("dotenv"));
const path_1 = __importDefault(require("path"));
dotenv_1.default.config();
const nodeEnv = process.env.NODE_ENV ?? "development";
const isDev = nodeEnv !== "production";
/** Allows empty string when set explicitly (e.g. local MySQL with no password). */
function optional(key, fallback = "") {
    if (process.env[key] !== undefined)
        return process.env[key].trim();
    return fallback;
}
function env(key, fallback) {
    const val = process.env[key] ?? fallback;
    return val === undefined ? "" : val.trim();
}
function required(key, fallback) {
    const val = process.env[key] ?? fallback;
    if (val === undefined || val.trim() === "")
        throw new Error(`Missing env var: ${key}`);
    return val.trim();
}
const fileStorePath = path_1.default.resolve(__dirname, "..", process.env.FILE_STORE_PATH ?? "../cloud_file_store");
exports.config = {
    port: parseInt(process.env.PORT ?? "3001", 10),
    nodeEnv,
    db: {
        host: env("DB_HOST", "127.0.0.1"),
        port: parseInt(env("DB_PORT", "3306"), 10),
        user: env("DB_USER", "folio"),
        password: isDev ? optional("DB_PASSWORD", "") : required("DB_PASSWORD"),
        database: env("DB_NAME", "folio_db"),
    },
    jwt: {
        secret: isDev
            ? (process.env.JWT_SECRET ?? "dev-secret-change-me")
            : required("JWT_SECRET"),
        expiresIn: process.env.JWT_EXPIRES_IN ?? "7d",
    },
    corsOrigins: (process.env.CORS_ORIGINS ?? "http://localhost:5173,http://localhost:8081")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    fileStorePath,
    publicBaseUrl: process.env.PUBLIC_BASE_URL ?? "http://localhost:3001",
    admin: {
        email: process.env.ADMIN_EMAIL ?? "admin@folio.app",
        password: process.env.ADMIN_PASSWORD ?? "Admin123!",
        name: process.env.ADMIN_NAME ?? "Folio Admin",
    },
    paychangu: {
        secretKey: optional("PAYCHANGU_SECRET_KEY", ""),
    },
};
function fileUrl(relativePath) {
    if (!relativePath)
        return "";
    return `${exports.config.publicBaseUrl}/files/${relativePath.replace(/\\/g, "/")}`;
}
