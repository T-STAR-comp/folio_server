import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import * as paymentService from "../services/payment.service";
import * as licenseService from "../services/license.service";

const router = Router();

router.use(requireAuth);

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
  } catch (e) {
    next(e);
  }
});

router.get("/licenses", async (req, res, next) => {
  try {
    const licenses = await licenseService.getUserLicenses(req.user!.id);
    res.json({ licenses });
  } catch (e) {
    next(e);
  }
});

router.post("/initialize", async (req, res, next) => {
  try {
    const body = z
      .object({
        bookId: z.string().uuid(),
        operatorRefId: z.string().min(1),
        operatorName: z.string().min(1),
        mobile: z.string().min(9),
        deviceId: z.string().min(4),
      })
      .parse(req.body);

    const result = await paymentService.startMobilePayment(
      req.user!.id,
      body.bookId,
      body.operatorRefId,
      body.operatorName,
      body.mobile,
      body.deviceId,
    );

    if ("alreadyOwned" in result && result.alreadyOwned) {
      return res.json({ alreadyOwned: true });
    }

    res.json(result);
  } catch (e) {
    next(e);
  }
});

router.get("/verify/:chargeId", async (req, res, next) => {
  try {
    const chargeId = Array.isArray(req.params.chargeId)
      ? req.params.chargeId[0]
      : req.params.chargeId;
    const deviceId = typeof req.query.deviceId === "string" ? req.query.deviceId : undefined;
    const result = await paymentService.verifyAndCompletePayment(req.user!.id, chargeId, deviceId);
    res.json(result);
  } catch (e) {
    next(e);
  }
});

export default router;
