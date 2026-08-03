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
const CHAPTER_RE = /^(chapter\s+\d+|part\s+\d+|prologue|epilogue)\b/i;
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
        .replace(/ +/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}
function splitIntoChapters(text) {
    const lines = text.split("\n");
    const chapters = [];
    let current = { title: "Chapter 1", paragraphs: [] };
    let paragraphBuffer = [];
    const flushParagraph = () => {
        const joined = paragraphBuffer.join(" ").trim();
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
            .map((p) => p.replace(/\n/g, " ").trim())
            .filter(Boolean);
        return [{ title: "Full Text", paragraphs }];
    }
    return chapters;
}
function isChapterHeading(line) {
    if (line.length > 80)
        return false;
    if (CHAPTER_RE.test(line))
        return true;
    if (/^chapter\s/i.test(line))
        return true;
    if (line === line.toUpperCase() && line.length < 60 && /[A-Z]/.test(line))
        return true;
    return false;
}
function estimateLength(chapters) {
    const words = chapters.reduce((sum, ch) => sum + ch.paragraphs.join(" ").split(/\s+/).filter(Boolean).length, 0);
    if (words < 1000)
        return "Short read";
    if (words < 50000)
        return `${Math.round(words / 250)} pages`;
    return `${Math.round(words / 1000)}k words`;
}
