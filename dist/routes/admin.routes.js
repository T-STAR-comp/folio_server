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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const multer_1 = __importDefault(require("multer"));
const zod_1 = require("zod");
const auth_1 = require("../middleware/auth");
const authService = __importStar(require("../services/auth.service"));
const bookService = __importStar(require("../services/book.service"));
const auth_2 = require("../middleware/auth");
const upload = (0, multer_1.default)({
    storage: multer_1.default.memoryStorage(),
    limits: { fileSize: 50 * 1024 * 1024 },
});
const router = (0, express_1.Router)();
function paramId(req, key) {
    const val = req.params[key];
    return Array.isArray(val) ? val[0] : val;
}
router.post("/auth/login", async (req, res, next) => {
    try {
        const body = zod_1.z.object({ email: zod_1.z.string().email(), password: zod_1.z.string().min(1) }).parse(req.body);
        const user = await authService.verifyPassword(body.email, body.password);
        if (!user) {
            return res.status(401).json({ code: "invalid_credentials", message: "Invalid credentials." });
        }
        const dbUser = await authService.findUserByEmail(body.email);
        if (dbUser?.role !== "admin") {
            return res.status(403).json({ code: "forbidden", message: "Admin access required." });
        }
        const token = (0, auth_2.signToken)({ ...user, role: "admin" });
        res.json({ user, token });
    }
    catch (e) {
        next(e);
    }
});
router.use(auth_1.requireAuth, auth_1.requireAdmin);
router.get("/users", async (_req, res, next) => {
    try {
        const users = await authService.listUsers();
        res.json({ users });
    }
    catch (e) {
        next(e);
    }
});
router.get("/books", async (_req, res, next) => {
    try {
        const books = await bookService.listAllBooks();
        res.json({ books });
    }
    catch (e) {
        next(e);
    }
});
router.get("/books/:id", async (req, res, next) => {
    try {
        const book = await bookService.getBookById(paramId(req, "id"), false);
        if (!book)
            return res.status(404).json({ code: "not_found", message: "Book not found." });
        res.json({ book });
    }
    catch (e) {
        next(e);
    }
});
const bookFields = zod_1.z.object({
    title: zod_1.z.string().min(1),
    author: zod_1.z.string().min(1),
    price: zod_1.z.coerce.number().min(0),
    isFree: zod_1.z
        .union([zod_1.z.boolean(), zod_1.z.string()])
        .optional()
        .transform((v) => v === true || v === "true" || v === "1"),
    genre: zod_1.z.string().min(1),
    narrative: zod_1.z.string().min(1),
    language: zod_1.z.string().default("English"),
    publisher: zod_1.z.string().default("—"),
    published: zod_1.z.string().default("—"),
    description: zod_1.z.string().min(1),
    featured: zod_1.z
        .union([zod_1.z.boolean(), zod_1.z.string()])
        .optional()
        .transform((v) => v === true || v === "true" || v === "1"),
    status: zod_1.z.enum(["draft", "published"]).default("draft"),
});
router.post("/books", upload.fields([
    { name: "cover", maxCount: 1 },
    { name: "document", maxCount: 1 },
]), async (req, res, next) => {
    try {
        const input = bookFields.parse(req.body);
        const files = req.files;
        const cover = files.cover?.[0];
        const document = files.document?.[0];
        if (!document) {
            return res.status(400).json({ code: "validation", message: "Book document (PDF or Word) is required." });
        }
        const book = await bookService.createBook(input, cover ? { originalname: cover.originalname, buffer: cover.buffer } : undefined, { originalname: document.originalname, buffer: document.buffer });
        res.status(201).json({ book });
    }
    catch (e) {
        next(e);
    }
});
router.put("/books/:id", upload.fields([
    { name: "cover", maxCount: 1 },
    { name: "document", maxCount: 1 },
]), async (req, res, next) => {
    try {
        const partial = bookFields.partial().parse(req.body);
        const files = req.files;
        const cover = files.cover?.[0];
        const document = files.document?.[0];
        const book = await bookService.updateBook(paramId(req, "id"), partial, cover ? { originalname: cover.originalname, buffer: cover.buffer } : undefined, document ? { originalname: document.originalname, buffer: document.buffer } : undefined);
        if (!book)
            return res.status(404).json({ code: "not_found", message: "Book not found." });
        res.json({ book });
    }
    catch (e) {
        next(e);
    }
});
router.patch("/books/:id/free", async (req, res, next) => {
    try {
        const body = zod_1.z.object({
            isFree: zod_1.z.union([zod_1.z.boolean(), zod_1.z.string()]).transform((v) => v === true || v === "true" || v === "1"),
        }).parse(req.body);
        const book = await bookService.setBookFree(paramId(req, "id"), body.isFree);
        if (!book)
            return res.status(404).json({ code: "not_found", message: "Book not found." });
        res.json({ book });
    }
    catch (e) {
        next(e);
    }
});
router.delete("/books/:id", async (req, res, next) => {
    try {
        const ok = await bookService.deleteBook(paramId(req, "id"));
        if (!ok)
            return res.status(404).json({ code: "not_found", message: "Book not found." });
        res.json({ ok: true });
    }
    catch (e) {
        next(e);
    }
});
exports.default = router;
