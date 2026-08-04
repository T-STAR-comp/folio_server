/**
 * Starts the Folio cloud API server.
 *   npm run dev   → tsx watch (development)
 *   npm start     → dist/index.js in-process (production / cPanel)
 *
 * Production runs in the same Node process so cPanel Stop/Restart
 * actually frees the port (spawned children would orphan and cause EADDRINUSE).
 */
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const root = path.join(__dirname, "..");
const isDev = process.argv.includes("--dev");

if (isDev) {
  const tsxBin = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
  const child = spawn(process.execPath, [tsxBin, "watch", "src/index.ts"], {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  });

  const shutdown = (signal) => {
    if (!child.killed) child.kill(signal);
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  child.on("exit", (code) => process.exit(code ?? 0));
  child.on("error", (error) => {
    console.error(error);
    process.exit(1);
  });
} else {
  const entry = path.join(root, "dist", "index.js");
  if (!fs.existsSync(entry)) {
    console.error("Production build missing. Run: npm run build");
    process.exit(1);
  }
  // Same process — required for cPanel Node.js App restarts.
  require(entry);
}
