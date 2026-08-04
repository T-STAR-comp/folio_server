"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseDocument = parseDocument;
exports.estimateLength = estimateLength;
const pdf_parse_1 = __importDefault(require("pdf-parse"));
const mammoth_1 = __importDefault(require("mammoth"));
const path_1 = __importDefault(require("path"));
const file_service_1 = require("./file.service");
const CHAPTER_PATTERNS = [
    /^chapter\s+[\dIVXLCDM]+(?:\s*[:\.\–—-]\s*.*)?$/i,
    /^chapter\s+(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/i,
    /^part\s+[\dIVXLCDM]+(?:\s*[:\.\–—-]\s*.*)?$/i,
    /^book\s+[\dIVXLCDM]+(?:\s*[:\.\–—-]\s*.*)?$/i,
    /^section\s+[\dIVXLCDM]+(?:\s*[:\.\–—-]\s*.*)?$/i,
    /^(?:prologue|epilogue|preface|introduction|foreword|afterword)$/i,
    /^poem\s+[\dIVXLCDM]+(?:\s*[:\.\–—-]\s*.*)?$/i,
    /^(?:poem|verse)\s+[A-Za-z0-9][\w\s,'"-]{0,60}$/i,
    /^[\dIVXLCDM]+\.\s+[A-Z][\w\s,'"-]{2,80}$/,
    /^[\dIVXLCDM]+\s+[A-Z][A-Z\s,'"-]{2,60}$/,
];
async function parseDocument(relativePath) {
    const ext = path_1.default.extname(relativePath).toLowerCase();
    const buffer = (0, file_service_1.readDocument)(relativePath);
    const text = ext === ".pdf"
        ? await extractPdf(buffer)
        : ext === ".docx" || ext === ".doc"
            ? await extractDocx(buffer)
            : (() => {
                throw new Error("Unsupported document format.");
            })();
    return splitIntoChapters(text);
}
async function extractPdf(buffer) {
    const data = await (0, pdf_parse_1.default)(buffer);
    return normalizeText(data.text);
}
async function extractDocx(buffer) {
    const result = await mammoth_1.default.extractRawText({ buffer });
    return normalizeText(result.value);
}
function normalizeText(raw) {
    return raw
        .replace(/\r\n/g, "\n")
        .replace(/\r/g, "\n")
        .replace(/\t/g, " ")
        .replace(/[^\S\n]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}
function isChapterHeading(line) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.length > 120)
        return false;
    for (const pattern of CHAPTER_PATTERNS) {
        if (pattern.test(trimmed))
            return true;
    }
    if (/^chapter\b/i.test(trimmed) && trimmed.length <= 80)
        return true;
    if (/^part\b/i.test(trimmed) && trimmed.length <= 80)
        return true;
    const words = trimmed.split(/\s+/);
    if (trimmed === trimmed.toUpperCase() &&
        words.length <= 10 &&
        trimmed.length >= 3 &&
        trimmed.length <= 72 &&
        /[A-Z]/.test(trimmed)) {
        return true;
    }
    return false;
}
function splitIntoChapters(text) {
    const lines = text.split("\n");
    const chapters = [];
    let current = { title: "Chapter 1", paragraphs: [] };
    let paragraphBuffer = [];
    const flushParagraph = () => {
        const joined = paragraphBuffer.join(" ").replace(/\s+/g, " ").trim();
        if (joined)
            current.paragraphs.push(joined);
        paragraphBuffer = [];
    };
    const flushChapter = () => {
        flushParagraph();
        if (current.paragraphs.length > 0)
            chapters.push(current);
    };
    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) {
            flushParagraph();
            continue;
        }
        if (isChapterHeading(trimmed)) {
            flushChapter();
            current = { title: trimmed, paragraphs: [] };
            continue;
        }
        paragraphBuffer.push(trimmed);
    }
    flushChapter();
    if (chapters.length === 0 && text.length > 0) {
        const paragraphs = text
            .split(/\n\n+/)
            .map((p) => p.replace(/\n/g, " ").replace(/\s+/g, " ").trim())
            .filter(Boolean);
        return [{ title: "Full Text", paragraphs }];
    }
    return chapters.filter((ch) => ch.paragraphs.length > 0);
}
function estimateLength(chapters) {
    const words = chapters.reduce((sum, ch) => sum + ch.paragraphs.join(" ").split(/\s+/).filter(Boolean).length, 0);
    if (words < 1000)
        return "Short read";
    if (words < 50000)
        return `${Math.round(words / 250)} pages`;
    return `${Math.round(words / 1000)}k words`;
}
