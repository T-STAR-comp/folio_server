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
const auth_1 = require("../middleware/auth");
const bookService = __importStar(require("../services/book.service"));
const zod_1 = require("zod");
const router = (0, express_1.Router)();
function paramId(req, key) {
    const val = req.params[key];
    return Array.isArray(val) ? val[0] : val;
}
router.get("/catalog", async (_req, res, next) => {
    try {
        const data = await bookService.getCatalog();
        res.json(data);
    }
    catch (e) {
        next(e);
    }
});
router.get("/books/search", async (req, res, next) => {
    try {
        const q = req.query.q ?? "";
        const genre = req.query.genre ?? "All";
        const books = await bookService.searchBooks(q, genre);
        res.json({ books });
    }
    catch (e) {
        next(e);
    }
});
router.get("/books/:id", async (req, res, next) => {
    try {
        const book = await bookService.getBookById(paramId(req, "id"));
        if (!book)
            return res.status(404).json({ code: "not_found", message: "Book not found." });
        res.json({ book });
    }
    catch (e) {
        next(e);
    }
});
router.post("/books/:id/purchase", auth_1.requireAuth, async (req, res, next) => {
    try {
        const result = await bookService.purchaseBook(req.user.id, paramId(req, "id"));
        if ("error" in result) {
            return res.status(404).json({ code: "not_found", message: result.error });
        }
        res.json({ ok: true, alreadyOwned: result.alreadyOwned ?? false });
    }
    catch (e) {
        next(e);
    }
});
router.post("/books/:id/claim", auth_1.requireAuth, async (req, res, next) => {
    try {
        const { deviceId } = zod_1.z.object({ deviceId: zod_1.z.string().trim().min(1) }).parse(req.body);
        const result = await bookService.claimFreeBook(req.user.id, paramId(req, "id"), deviceId);
        res.json(result);
    }
    catch (e) {
        next(e);
    }
});
router.get("/library", auth_1.requireAuth, async (req, res, next) => {
    try {
        const bookIds = await bookService.getUserLibrary(req.user.id);
        res.json({ bookIds });
    }
    catch (e) {
        next(e);
    }
});
router.put("/library/:bookId/progress", auth_1.requireAuth, async (req, res, next) => {
    try {
        const pageIndex = Number(req.body.pageIndex ?? 0);
        await bookService.syncProgress(req.user.id, paramId(req, "bookId"), pageIndex);
        res.json({ ok: true });
    }
    catch (e) {
        next(e);
    }
});
exports.default = router;
