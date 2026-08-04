"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const path_1 = __importDefault(require("path"));
const config_1 = require("./config");
const file_service_1 = require("./services/file.service");
const auth_service_1 = require("./services/auth.service");
const errorHandler_1 = require("./middleware/errorHandler");
const auth_routes_1 = __importDefault(require("./routes/auth.routes"));
const catalog_routes_1 = __importDefault(require("./routes/catalog.routes"));
const admin_routes_1 = __importDefault(require("./routes/admin.routes"));
const payment_routes_1 = __importDefault(require("./routes/payment.routes"));
const reconciliation_service_1 = require("./services/reconciliation.service");
(0, file_service_1.ensureStoreDirs)();
const app = (0, express_1.default)();
app.use((0, helmet_1.default)({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use((0, cors_1.default)({
    origin: (origin, cb) => {
        if (!origin || config_1.config.corsOrigins.includes(origin) || origin.startsWith("exp://")) {
            cb(null, true);
        }
        else {
            cb(null, config_1.config.nodeEnv === "development");
        }
    },
    credentials: true,
}));
app.use(express_1.default.json({ limit: "1mb" }));
const authLimiter = (0, express_rate_limit_1.default)({ windowMs: 15 * 60 * 1000, max: 50, standardHeaders: true });
app.use("/api/auth", authLimiter);
app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "folio-cloud-server" });
});
app.use("/files", express_1.default.static(config_1.config.fileStorePath, { maxAge: "7d" }));
app.use("/api/auth", auth_routes_1.default);
app.use("/api", catalog_routes_1.default);
app.use("/api/payments", payment_routes_1.default);
app.use("/api/admin", admin_routes_1.default);
app.use(errorHandler_1.errorHandler);
async function start() {
    if (config_1.config.nodeEnv === "development") {
        try {
            await (0, auth_service_1.ensureAdminAccount)();
        }
        catch (err) {
            console.warn("Could not sync admin account:", err.message);
        }
    }
    const server = app.listen(config_1.config.port, "0.0.0.0", () => {
        console.log(`Folio cloud server running on ${config_1.config.publicBaseUrl}`);
        console.log(`Listening on 0.0.0.0:${config_1.config.port}`);
        console.log(`File store: ${path_1.default.resolve(config_1.config.fileStorePath)}`);
        (0, reconciliation_service_1.startReconciliationLoop)();
        if (config_1.config.nodeEnv === "development") {
            console.log(`Admin login: ${config_1.config.admin.email}`);
            console.log(`Phone test: open http://<your-pc-ip>:${config_1.config.port}/health in Safari`);
            console.log(`If unreachable, run: npm run open-firewall (as Administrator)`);
        }
    });
    server.on("error", (err) => {
        if (err.code === "EADDRINUSE") {
            console.error(`Port ${config_1.config.port} is already in use. In cPanel: Stop the Node app, wait 5s, then Start once. ` +
                `Remove PORT=3001 from .env on cPanel — let cPanel assign the port.`);
            process.exit(1);
        }
        throw err;
    });
}
start();
