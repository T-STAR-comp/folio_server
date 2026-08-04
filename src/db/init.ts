import fs from "fs";
import path from "path";
import mysql from "mysql2/promise";
import { config } from "../config";
import { ensureAdminAccount } from "../services/auth.service";
import { runMigrations } from "./migrate";

async function runSchema(conn: mysql.Connection) {
  const schemaPath = path.resolve(__dirname, "../../schema.sql");
  let sql = fs.readFileSync(schemaPath, "utf8");
  const dbName = config.db.database;

  // cPanel: database already exists — skip CREATE DATABASE / USE folio_db from schema.sql
  sql = sql.replace(
    /CREATE DATABASE IF NOT EXISTS folio_db[\s\S]*?USE folio_db;/,
    `USE \`${dbName.replace(/`/g, "")}\`;`,
  );

  await conn.query(sql);
}

async function ensureFileStore() {
  for (const sub of ["covers", "documents"]) {
    const dir = path.join(config.fileStorePath, sub);
    fs.mkdirSync(dir, { recursive: true });
  }
}

async function main() {
  const conn = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    multipleStatements: true,
  });

  try {
    await runSchema(conn);
    await runMigrations(conn);
    await ensureFileStore();
    await ensureAdminAccount();
    console.log("Database initialized successfully.");
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error("Database init failed:", err.message);
  process.exit(1);
});
