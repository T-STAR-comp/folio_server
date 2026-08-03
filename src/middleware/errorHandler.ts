import { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";
import { isAppError } from "../utils/appError";

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      code: "validation",
      message: err.errors.map((e) => e.message).join(" "),
    });
  }
  if (isMulterError(err)) {
    return res.status(400).json({ code: "validation", message: err.message });
  }
  if (isAppError(err)) {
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

function isMulterError(err: unknown): err is Error {
  return (
    err !== null &&
    typeof err === "object" &&
    "name" in err &&
    (err as { name: string }).name === "MulterError" &&
    "message" in err
  );
}
