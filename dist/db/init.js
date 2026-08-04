"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const promise_1 = __importDefault(require("mysql2/promise"));
const config_1 = require("../config");
const auth_service_1 = require("../services/auth.service");
const migrate_1 = require("./migrate");
async function runSchema(conn) {
    const schemaPath = path_1.default.resolve(__dirname, "../../schema.sql");
    let sql = fs_1.default.readFileSync(schemaPath, "utf8");
    const dbName = config_1.config.db.database;
    // cPanel: database already exists — skip CREATE DATABASE / USE folio_db from schema.sql
    sql = sql.replace(/CREATE DATABASE IF NOT EXISTS folio_db[\s\S]*?USE folio_db;/, `USE \`${dbName.replace(/`/g, "")}\`;`);
    await conn.query(sql);
}
async function ensureFileStore() {
    for (const sub of ["covers", "documents"]) {
        const dir = path_1.default.join(config_1.config.fileStorePath, sub);
        fs_1.default.mkdirSync(dir, { recursive: true });
    }
}
async function main() {
    const conn = await promise_1.default.createConnection({
        host: config_1.config.db.host,
        port: config_1.config.db.port,
        user: config_1.config.db.user,
        password: config_1.config.db.password,
        multipleStatements: true,
    });
    try {
        await runSchema(conn);
        await (0, migrate_1.runMigrations)(conn);
        await ensureFileStore();
        await (0, auth_service_1.ensureAdminAccount)();
        console.log("Database initialized successfully.");
    }
    finally {
        await conn.end();
    }
}
main().catch((err) => {
    console.error("Database init failed:", err.message);
    process.exit(1);
});
