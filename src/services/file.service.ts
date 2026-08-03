import fs from "fs";
import path from "path";
import { config } from "../config";

const ALLOWED_COVER = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const ALLOWED_DOC = new Set([".pdf", ".docx", ".doc"]);

export function ensureStoreDirs() {
  for (const sub of ["covers", "documents"]) {
    fs.mkdirSync(path.join(config.fileStorePath, sub), { recursive: true });
  }
}

export function saveCover(bookId: string, originalName: string, buffer: Buffer): string {
  const ext = path.extname(originalName).toLowerCase() || ".jpg";
  if (!ALLOWED_COVER.has(ext)) throw new Error("Cover must be JPG, PNG, or WebP.");
  const rel = path.join("covers", `${bookId}${ext}`);
  const abs = path.join(config.fileStorePath, rel);
  fs.writeFileSync(abs, buffer);
  return rel.replace(/\\/g, "/");
}

export function saveDocument(bookId: string, originalName: string, buffer: Buffer): string {
  const ext = path.extname(originalName).toLowerCase();
  if (!ALLOWED_DOC.has(ext)) throw new Error("Document must be PDF or Word (.docx).");
  const rel = path.join("documents", `${bookId}${ext}`);
  const abs = path.join(config.fileStorePath, rel);
  fs.writeFileSync(abs, buffer);
  return rel.replace(/\\/g, "/");
}

export function deleteFile(relativePath: string | null) {
  if (!relativePath) return;
  const abs = path.join(config.fileStorePath, relativePath);
  if (fs.existsSync(abs)) fs.unlinkSync(abs);
}

export function readDocument(relativePath: string): Buffer {
  const abs = path.join(config.fileStorePath, relativePath);
  if (!fs.existsSync(abs)) throw new Error("Document file not found.");
  return fs.readFileSync(abs);
}

export { ALLOWED_COVER, ALLOWED_DOC };
