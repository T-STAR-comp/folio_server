/**
 * Initializes the database from compiled output (no tsx required — for cPanel).
 * Run locally first: npm run build, then upload dist/ to the server.
 */
const fs = require("fs");
const path = require("path");

const entry = path.join(__dirname, "..", "dist", "db", "init.js");

if (!fs.existsSync(entry)) {
  console.error("Missing dist/db/init.js — run `npm run build` locally, upload dist/, then retry.");
  process.exit(1);
}

require(entry);
