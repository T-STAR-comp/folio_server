/**
 * Starts the Folio cloud API server.
 *   npm run dev   → tsx watch (development)
 *   npm start     → node dist/index.js (production)
 */
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const isDev = process.argv.includes("--dev");

function run(command, args) {
  const child = spawn(command, args, {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  });

  child.on("exit", (code) => {
    process.exit(code ?? 0);
  });

  child.on("error", (error) => {
    console.error(error);
    process.exit(1);
  });
}

if (isDev) {
  const tsxBin = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
  run(process.execPath, [tsxBin, "watch", "src/index.ts"]);
} else {
  const entry = path.join(root, "dist", "index.js");
  if (!fs.existsSync(entry)) {
    console.error("Production build missing. Run: npm run build");
    process.exit(1);
  }
  run(process.execPath, [entry]);
}
