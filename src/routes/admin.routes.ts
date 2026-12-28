import { Router, Request } from "express";
import multer from "multer";
import { z } from "zod";
import { requireAuth, requireAdmin } from "../middleware/auth";
import * as authService from "../services/auth.service";
import * as bookService from "../services/book.service";
import { signToken } from "../middleware/auth";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

const router = Router();

function paramId(req: Request, key: string): string {
  const val = req.params[key];
  return Array.isArray(val) ? val[0] : val;
}
 
router.post("/auth/login", async (req, res, next) => {
  try {
    const body = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
    const user = await authService.verifyPassword(body.email, body.password);
    if (!user) {
      return res.status(401).json({ code: "invalid_credentials", message: "Invalid credentials." });
    }
    const dbUser = await authService.findUserByEmail(body.email);
    if (dbUser?.role !== "admin") {
      return res.status(403).json({ code: "forbidden", message: "Admin access required." });
    }
    const token = signToken({ ...user, role: "admin" });
    res.json({ user, token });
  } catch (e) {
    next(e);
  }
});

router.use(requireAuth, requireAdmin);

router.get("/users", async (_req, res, next) => {
  try {
    const users = await authService.listUsers();
    res.json({ users });
  } catch (e) {
    next(e);
  }
});

router.get("/books", async (_req, res, next) => {
  try {
    const books = await bookService.listAllBooks();
    res.json({ books });
  } catch (e) {
    next(e);
  }
});

router.get("/books/:id", async (req, res, next) => {
  try {
    const book = await bookService.getBookById(paramId(req, "id"), false);
    if (!book) return res.status(404).json({ code: "not_found", message: "Book not found." });
    res.json({ book });
  } catch (e) {
    next(e);
  }
});

const bookFields = z.object({
  title: z.string().min(1),
  author: z.string().min(1),
  price: z.coerce.number().min(0),
  isFree: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => v === true || v === "true" || v === "1"),
  genre: z.string().min(1),
  narrative: z.string().min(1),
  language: z.string().default("English"),
  publisher: z.string().default("—"),
  published: z.string().default("—"),
  description: z.string().min(1),
  featured: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => v === true || v === "true" || v === "1"),
  status: z.enum(["draft", "published"]).default("draft"),
});

router.post(
  "/books",
  upload.fields([
    { name: "cover", maxCount: 1 },
    { name: "document", maxCount: 1 },
  ]),
  async (req, res, next) => {
    try {
      const input = bookFields.parse(req.body);
      const files = req.files as { cover?: Express.Multer.File[]; document?: Express.Multer.File[] };
      const cover = files.cover?.[0];
      const document = files.document?.[0];

      if (!document) {
        return res.status(400).json({ code: "validation", message: "Book document (PDF or Word) is required." });
      }

      const book = await bookService.createBook(
        input,
        cover ? { originalname: cover.originalname, buffer: cover.buffer } : undefined,
        { originalname: document.originalname, buffer: document.buffer },
      );
      res.status(201).json({ book });
    } catch (e) {
      next(e);
    }
  },
);

router.put(
  "/books/:id",
  upload.fields([
    { name: "cover", maxCount: 1 },
    { name: "document", maxCount: 1 },
  ]),
  async (req, res, next) => {
    try {
      const partial = bookFields.partial().parse(req.body);
      const files = req.files as { cover?: Express.Multer.File[]; document?: Express.Multer.File[] };
      const cover = files.cover?.[0];
      const document = files.document?.[0];

      const book = await bookService.updateBook(
        paramId(req, "id"),
        partial,
        cover ? { originalname: cover.originalname, buffer: cover.buffer } : undefined,
        document ? { originalname: document.originalname, buffer: document.buffer } : undefined,
      );
      if (!book) return res.status(404).json({ code: "not_found", message: "Book not found." });
      res.json({ book });
    } catch (e) {
      next(e);
    }
  },
);

router.patch("/books/:id/free", async (req, res, next) => {
  try {
    const body = z.object({
      isFree: z.union([z.boolean(), z.string()]).transform((v) => v === true || v === "true" || v === "1"),
    }).parse(req.body);
    const book = await bookService.setBookFree(paramId(req, "id"), body.isFree);
    if (!book) return res.status(404).json({ code: "not_found", message: "Book not found." });
    res.json({ book });
  } catch (e) {
    next(e);
  }
});

router.delete("/books/:id", async (req, res, next) => {
  try {
    const ok = await bookService.deleteBook(paramId(req, "id"));
    if (!ok) return res.status(404).json({ code: "not_found", message: "Book not found." });
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

export default router;
