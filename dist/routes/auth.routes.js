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
const authService = __importStar(require("../services/auth.service"));
const router = (0, express_1.Router)();
const emailSchema = zod_1.z.string().email();
const passwordSchema = zod_1.z.string().min(6);
router.post("/signup", async (req, res, next) => {
    try {
        const body = zod_1.z
            .object({
            name: zod_1.z.string().min(1),
            email: emailSchema,
            password: zod_1.z.string().min(8),
        })
            .parse(req.body);
        const existing = await authService.findUserByEmail(body.email);
        if (existing) {
            return res.status(409).json({ code: "conflict", message: "An account with this email already exists." });
        }
        const user = await authService.createUser(body.name, body.email, body.password);
        const token = (0, auth_1.signToken)({ ...user, role: "user" });
        res.status(201).json({ user, token });
    }
    catch (e) {
        next(e);
    }
});
router.post("/login", async (req, res, next) => {
    try {
        const body = zod_1.z.object({ email: emailSchema, password: passwordSchema }).parse(req.body);
        const user = await authService.verifyPassword(body.email, body.password);
        if (!user) {
            return res.status(401).json({ code: "invalid_credentials", message: "Invalid email or password." });
        }
        const dbUser = await authService.findUserByEmail(body.email);
        const token = (0, auth_1.signToken)({ ...user, role: dbUser.role });
        res.json({ user, token });
    }
    catch (e) {
        next(e);
    }
});
router.post("/logout", auth_1.requireAuth, (_req, res) => {
    res.json({ ok: true });
});
router.get("/me", auth_1.requireAuth, async (req, res) => {
    const user = await authService.getUserById(req.user.id);
    res.json({ user });
});
router.patch("/profile", auth_1.requireAuth, async (req, res, next) => {
    try {
        const body = zod_1.z
            .object({ name: zod_1.z.string().min(1).optional(), email: emailSchema.optional() })
            .parse(req.body);
        const user = await authService.updateUserProfile(req.user.id, body);
        res.json({ user });
    }
    catch (e) {
        next(e);
    }
});
router.post("/forgot-password", async (req, res, next) => {
    try {
        const { email } = zod_1.z.object({ email: emailSchema }).parse(req.body);
        const token = await authService.createPasswordResetToken(email);
        if (token && process.env.NODE_ENV !== "production") {
            console.log(`[dev] Password reset token for ${email}: ${token}`);
            console.log(`[dev] Reset via POST /api/auth/reset-password { token, password }`);
        }
        res.json({ ok: true, message: "If that email exists, a reset link has been sent." });
    }
    catch (e) {
        next(e);
    }
});
router.post("/reset-password", async (req, res, next) => {
    try {
        const body = zod_1.z
            .object({ token: zod_1.z.string().min(1), password: zod_1.z.string().min(8) })
            .parse(req.body);
        const ok = await authService.resetPasswordWithToken(body.token, body.password);
        if (!ok) {
            return res.status(400).json({ code: "invalid_token", message: "Invalid or expired reset token." });
        }
        res.json({ ok: true });
    }
    catch (e) {
        next(e);
    }
});
exports.default = router;
