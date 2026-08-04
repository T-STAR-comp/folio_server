import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import path from "path";
import { config } from "./config";
import { ensureStoreDirs } from "./services/file.service";
import { ensureAdminAccount } from "./services/auth.service";
import { errorHandler } from "./middleware/errorHandler";
import authRoutes from "./routes/auth.routes";
import catalogRoutes from "./routes/catalog.routes";
import adminRoutes from "./routes/admin.routes";
import paymentRoutes from "./routes/payment.routes";
import { startReconciliationLoop } from "./services/reconciliation.service";

ensureStoreDirs();

const app = express();

app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || config.corsOrigins.includes(origin) || origin.startsWith("exp://")) {
        cb(null, true);
      } else {
        cb(null, config.nodeEnv === "development");
      }
    },
    credentials: true,
  }),
);
app.use(express.json({ limit: "1mb" }));

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 50, standardHeaders: true });
app.use("/api/auth", authLimiter);

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "folio-cloud-server" });
});

app.use("/files", express.static(config.fileStorePath, { maxAge: "7d" }));

app.use("/api/auth", authRoutes);
app.use("/api", catalogRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/admin", adminRoutes);

app.use(errorHandler);

async function start() {
  if (config.nodeEnv === "development") {
    try {
      await ensureAdminAccount();
    } catch (err) {
      console.warn("Could not sync admin account:", (err as Error).message);
    }
  }

  const server = app.listen(config.port, "0.0.0.0", () => {
    console.log(`Folio cloud server running on ${config.publicBaseUrl}`);
    console.log(`Listening on 0.0.0.0:${config.port}`);
    console.log(`File store: ${path.resolve(config.fileStorePath)}`);
    startReconciliationLoop();
    if (config.nodeEnv === "development") {
      console.log(`Admin login: ${config.admin.email}`);
      console.log(`Phone test: open http://<your-pc-ip>:${config.port}/health in Safari`);
      console.log(`If unreachable, run: npm run open-firewall (as Administrator)`);
    }
  });

  server.on("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "EADDRINUSE") {
      console.error(
        `Port ${config.port} is already in use. In cPanel: Stop the Node app, wait 5s, then Start once. ` +
          `Remove PORT=3001 from .env on cPanel — let cPanel assign the port.`,
      );
      process.exit(1);
    }
    throw err;
  });
}

start();
