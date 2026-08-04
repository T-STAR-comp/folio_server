import pdf from "pdf-parse";
import mammoth from "mammoth";
import path from "path";
import { readDocument } from "./file.service";

export type ParsedChapter = {
  title: string;
  paragraphs: string[];
};

const CHAPTER_PATTERNS: RegExp[] = [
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

export async function parseDocument(relativePath: string): Promise<ParsedChapter[]> {
  const ext = path.extname(relativePath).toLowerCase();
  const buffer = readDocument(relativePath);
  const text =
    ext === ".pdf"
      ? await extractPdf(buffer)
      : ext === ".docx" || ext === ".doc"
        ? await extractDocx(buffer)
        : (() => {
            throw new Error("Unsupported document format.");
          })();

  return splitIntoChapters(text);
}

async function extractPdf(buffer: Buffer): Promise<string> {
  const data = await pdf(buffer);
  return normalizeText(data.text);
}

async function extractDocx(buffer: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer });
  return normalizeText(result.value);
}

function normalizeText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\t/g, " ")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isChapterHeading(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 120) return false;

  for (const pattern of CHAPTER_PATTERNS) {
    if (pattern.test(trimmed)) return true;
  }

  if (/^chapter\b/i.test(trimmed) && trimmed.length <= 80) return true;
  if (/^part\b/i.test(trimmed) && trimmed.length <= 80) return true;

  const words = trimmed.split(/\s+/);
  if (
    trimmed === trimmed.toUpperCase() &&
    words.length <= 10 &&
    trimmed.length >= 3 &&
    trimmed.length <= 72 &&
    /[A-Z]/.test(trimmed)
  ) {
    return true;
  }

  return false;
}

function splitIntoChapters(text: string): ParsedChapter[] {
  const lines = text.split("\n");
  const chapters: ParsedChapter[] = [];
  let current: ParsedChapter = { title: "Chapter 1", paragraphs: [] };
  let paragraphBuffer: string[] = [];

  const flushParagraph = () => {
    const joined = paragraphBuffer.join(" ").replace(/\s+/g, " ").trim();
    if (joined) current.paragraphs.push(joined);
    paragraphBuffer = [];
  };

  const flushChapter = () => {
    flushParagraph();
    if (current.paragraphs.length > 0) chapters.push(current);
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

export function estimateLength(chapters: ParsedChapter[]): string {
  const words = chapters.reduce(
    (sum, ch) => sum + ch.paragraphs.join(" ").split(/\s+/).filter(Boolean).length,
    0,
  );
  if (words < 1000) return "Short read";
  if (words < 50000) return `${Math.round(words / 250)} pages`;
  return `${Math.round(words / 1000)}k words`;
}
