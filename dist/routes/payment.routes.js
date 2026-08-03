"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const auth_1 = require("../middleware/auth");
const paymentService = __importStar(require("../services/payment.service"));
const licenseService = __importStar(require("../services/license.service"));
const router = (0, express_1.Router)();
router.use(auth_1.requireAuth);
router.get("/operators", async (_req, res, next) => {
    try {
        const operators = await paymentService.getMobileOperators();
        res.json({
            operators: operators.map((o) => ({
                id: o.ref_id,
                name: o.name,
                shortCode: o.short_code,
            })),
        });
    }
    catch (e) {
        next(e);
    }
});
router.get("/licenses", async (req, res, next) => {
    try {
        const licenses = await licenseService.getUserLicenses(req.user.id);
        res.json({ licenses });
    }
    catch (e) {
        next(e);
    }
});
router.post("/initialize", async (req, res, next) => {
    try {
        const body = zod_1.z
            .object({
            bookId: zod_1.z.string().uuid(),
            operatorRefId: zod_1.z.string().min(1),
            operatorName: zod_1.z.string().min(1),
            mobile: zod_1.z.string().min(9),
            deviceId: zod_1.z.string().min(4),
        })
            .parse(req.body);
        const result = await paymentService.startMobilePayment(req.user.id, body.bookId, body.operatorRefId, body.operatorName, body.mobile, body.deviceId);
        if ("alreadyOwned" in result && result.alreadyOwned) {
            return res.json({ alreadyOwned: true });
        }
        res.json(result);
    }
    catch (e) {
        next(e);
    }
});
router.get("/verify/:chargeId", async (req, res, next) => {
    try {
        const chargeId = Array.isArray(req.params.chargeId)
            ? req.params.chargeId[0]
            : req.params.chargeId;
        const deviceId = typeof req.query.deviceId === "string" ? req.query.deviceId : undefined;
        const result = await paymentService.verifyAndCompletePayment(req.user.id, chargeId, deviceId);
        res.json(result);
    }
    catch (e) {
        next(e);
    }
});
exports.default = router;
