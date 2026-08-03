"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ALLOWED_DOC = exports.ALLOWED_COVER = void 0;
exports.ensureStoreDirs = ensureStoreDirs;
exports.saveCover = saveCover;
exports.saveDocument = saveDocument;
exports.deleteFile = deleteFile;
exports.readDocument = readDocument;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const config_1 = require("../config");
const ALLOWED_COVER = new Set([".jpg", ".jpeg", ".png", ".webp"]);
exports.ALLOWED_COVER = ALLOWED_COVER;
const ALLOWED_DOC = new Set([".pdf", ".docx", ".doc"]);
exports.ALLOWED_DOC = ALLOWED_DOC;
function ensureStoreDirs() {
    for (const sub of ["covers", "documents"]) {
        fs_1.default.mkdirSync(path_1.default.join(config_1.config.fileStorePath, sub), { recursive: true });
    }
}
function saveCover(bookId, originalName, buffer) {
    const ext = path_1.default.extname(originalName).toLowerCase() || ".jpg";
    if (!ALLOWED_COVER.has(ext))
        throw new Error("Cover must be JPG, PNG, or WebP.");
    const rel = path_1.default.join("covers", `${bookId}${ext}`);
    const abs = path_1.default.join(config_1.config.fileStorePath, rel);
    fs_1.default.writeFileSync(abs, buffer);
    return rel.replace(/\\/g, "/");
}
function saveDocument(bookId, originalName, buffer) {
    const ext = path_1.default.extname(originalName).toLowerCase();
    if (!ALLOWED_DOC.has(ext))
        throw new Error("Document must be PDF or Word (.docx).");
    const rel = path_1.default.join("documents", `${bookId}${ext}`);
    const abs = path_1.default.join(config_1.config.fileStorePath, rel);
    fs_1.default.writeFileSync(abs, buffer);
    return rel.replace(/\\/g, "/");
}
function deleteFile(relativePath) {
    if (!relativePath)
        return;
    const abs = path_1.default.join(config_1.config.fileStorePath, relativePath);
    if (fs_1.default.existsSync(abs))
        fs_1.default.unlinkSync(abs);
}
function readDocument(relativePath) {
    const abs = path_1.default.join(config_1.config.fileStorePath, relativePath);
    if (!fs_1.default.existsSync(abs))
        throw new Error("Document file not found.");
    return fs_1.default.readFileSync(abs);
}
