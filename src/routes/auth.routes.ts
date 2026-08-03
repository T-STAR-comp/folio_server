import { Router } from "express";
import { z } from "zod";
import { signToken, requireAuth } from "../middleware/auth";
import * as authService from "../services/auth.service";

const router = Router();

const emailSchema = z.string().email();
const passwordSchema = z.string().min(6);

router.post("/signup", async (req, res, next) => {
  try {
    const body = z
      .object({
        name: z.string().min(1),
        email: emailSchema,
        password: z.string().min(8),
      })
      .parse(req.body);

    const existing = await authService.findUserByEmail(body.email);
    if (existing) {
      return res.status(409).json({ code: "conflict", message: "An account with this email already exists." });
    }

    const user = await authService.createUser(body.name, body.email, body.password);
    const token = signToken({ ...user, role: "user" });
    res.status(201).json({ user, token });
  } catch (e) {
    next(e);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const body = z.object({ email: emailSchema, password: passwordSchema }).parse(req.body);
    const user = await authService.verifyPassword(body.email, body.password);
    if (!user) {
      return res.status(401).json({ code: "invalid_credentials", message: "Invalid email or password." });
    }
    const dbUser = await authService.findUserByEmail(body.email);
    const token = signToken({ ...user, role: dbUser!.role });
    res.json({ user, token });
  } catch (e) {
    next(e);
  }
});

router.post("/logout", requireAuth, (_req, res) => {
  res.json({ ok: true });
});

router.get("/me", requireAuth, async (req, res) => {
  const user = await authService.getUserById(req.user!.id);
  res.json({ user });
});

router.patch("/profile", requireAuth, async (req, res, next) => {
  try {
    const body = z
      .object({ name: z.string().min(1).optional(), email: emailSchema.optional() })
      .parse(req.body);
    const user = await authService.updateUserProfile(req.user!.id, body);
    res.json({ user });
  } catch (e) {
    next(e);
  }
});

router.post("/forgot-password", async (req, res, next) => {
  try {
    const { email } = z.object({ email: emailSchema }).parse(req.body);
    const token = await authService.createPasswordResetToken(email);
    if (token && process.env.NODE_ENV !== "production") {
      console.log(`[dev] Password reset token for ${email}: ${token}`);
      console.log(`[dev] Reset via POST /api/auth/reset-password { token, password }`);
    }
    res.json({ ok: true, message: "If that email exists, a reset link has been sent." });
  } catch (e) {
    next(e);
  }
});

router.post("/reset-password", async (req, res, next) => {
  try {
    const body = z
      .object({ token: z.string().min(1), password: z.string().min(8) })
      .parse(req.body);
    const ok = await authService.resetPasswordWithToken(body.token, body.password);
    if (!ok) {
      return res.status(400).json({ code: "invalid_token", message: "Invalid or expired reset token." });
    }
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

export default router;
