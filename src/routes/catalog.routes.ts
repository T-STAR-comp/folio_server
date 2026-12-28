import { Router, Request } from "express";
import { requireAuth } from "../middleware/auth";
import * as bookService from "../services/book.service";
import { z } from "zod";

const router = Router();

function paramId(req: Request, key: string): string {
  const val = req.params[key];
  return Array.isArray(val) ? val[0] : val;
}

router.get("/catalog", async (_req, res, next) => {
  try {
    const data = await bookService.getCatalog();
    res.json(data);
  } catch (e) {
    next(e);
  }
});

router.get("/books/search", async (req, res, next) => {
  try {
    const q = (req.query.q as string) ?? "";
    const genre = (req.query.genre as string) ?? "All";
    const books = await bookService.searchBooks(q, genre);
    res.json({ books });
  } catch (e) {
    next(e);
  }
});

router.get("/books/:id", async (req, res, next) => {
  try {
    const book = await bookService.getBookById(paramId(req, "id"));
    if (!book) return res.status(404).json({ code: "not_found", message: "Book not found." });
    res.json({ book });
  } catch (e) {
    next(e);
  }
});

router.post("/books/:id/purchase", requireAuth, async (req, res, next) => {
  try {
    const result = await bookService.purchaseBook(req.user!.id, paramId(req, "id"));
    if ("error" in result) {
      return res.status(404).json({ code: "not_found", message: result.error });
    }
    res.json({ ok: true, alreadyOwned: result.alreadyOwned ?? false });
  } catch (e) {
    next(e);
  }
});

router.post("/books/:id/claim", requireAuth, async (req, res, next) => {
  try {
    const { deviceId } = z.object({ deviceId: z.string().trim().min(1) }).parse(req.body);
    const result = await bookService.claimFreeBook(req.user!.id, paramId(req, "id"), deviceId);
    res.json(result);
  } catch (e) {
    next(e);
  }
});

router.get("/library", requireAuth, async (req, res, next) => {
  try {
    const bookIds = await bookService.getUserLibrary(req.user!.id);
    res.json({ bookIds });
  } catch (e) {
    next(e);
  }
});

router.put("/library/:bookId/progress", requireAuth, async (req, res, next) => {
  try {
    const pageIndex = Number(req.body.pageIndex ?? 0);
    await bookService.syncProgress(req.user!.id, paramId(req, "bookId"), pageIndex);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

export default router;
