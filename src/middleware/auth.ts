import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config";
import { pool, Row } from "../db/pool";

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  role: "user" | "admin";
};

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signToken(user: AuthUser): string {
  return jwt.sign(
    { sub: user.id, email: user.email, name: user.name, role: user.role },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn as jwt.SignOptions["expiresIn"] },
  );
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({ code: "unauthorized", message: "Authentication required." });
  }
  try {
    const payload = jwt.verify(header.slice(7), config.jwt.secret) as jwt.JwtPayload;
    const [rows] = await pool.query<Row[]>("SELECT id, email, name, role FROM users WHERE id = :id", {
      id: payload.sub,
    });
    if (!rows[0]) {
      return res.status(401).json({ code: "unauthorized", message: "Invalid session." });
    }
    req.user = rows[0] as AuthUser;
    next();
  } catch {
    return res.status(401).json({ code: "unauthorized", message: "Invalid or expired token." });
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ code: "forbidden", message: "Admin access required." });
  }
  next();
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return next();
  jwt.verify(header.slice(7), config.jwt.secret, async (err, payload) => {
    if (err || !payload || typeof payload === "string") return next();
    try {
      const [rows] = await pool.query<Row[]>("SELECT id, email, name, role FROM users WHERE id = :id", {
        id: (payload as jwt.JwtPayload).sub,
      });
      if (rows[0]) req.user = rows[0] as AuthUser;
    } catch {
      /* ignore */
    }
    next();
  });
}
