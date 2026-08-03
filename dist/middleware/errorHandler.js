"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.errorHandler = errorHandler;
const zod_1 = require("zod");
const appError_1 = require("../utils/appError");
function errorHandler(err, _req, res, _next) {
    if (err instanceof zod_1.ZodError) {
        return res.status(400).json({
            code: "validation",
            message: err.errors.map((e) => e.message).join(" "),
        });
    }
    if (isMulterError(err)) {
        return res.status(400).json({ code: "validation", message: err.message });
    }
    if ((0, appError_1.isAppError)(err)) {
        return res.status(err.statusCode).json({ code: err.code, message: err.message });
    }
    if (err instanceof Error) {
        console.error(err);
        const msg = err.message || "An unexpected error occurred.";
        const status = msg.includes("PayChangu") ? 502 : 400;
        return res.status(status).json({ code: "error", message: msg });
    }
    console.error(err);
    return res.status(500).json({ code: "server", message: "An unexpected error occurred." });
}
function isMulterError(err) {
    return (err !== null &&
        typeof err === "object" &&
        "name" in err &&
        err.name === "MulterError" &&
        "message" in err);
}
