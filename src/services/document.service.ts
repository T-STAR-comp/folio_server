import pdf from "pdf-parse";
import mammoth from "mammoth";
import path from "path";
import { readDocument } from "./file.service";

export type ParsedChapter = {
  title: string;
  paragraphs: string[];
};

const CHAPTER_RE = /^(chapter\s+\d+|part\s+\d+|prologue|epilogue)\b/i;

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
    .replace(/ +/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function splitIntoChapters(text: string): ParsedChapter[] {
  const lines = text.split("\n");
  const chapters: ParsedChapter[] = [];
  let current: ParsedChapter = { title: "Chapter 1", paragraphs: [] };
  let paragraphBuffer: string[] = [];

  const flushParagraph = () => {
    const joined = paragraphBuffer.join(" ").trim();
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
      .map((p) => p.replace(/\n/g, " ").trim())
      .filter(Boolean);
    return [{ title: "Full Text", paragraphs }];
  }

  return chapters;
}

function isChapterHeading(line: string): boolean {
  if (line.length > 80) return false;
  if (CHAPTER_RE.test(line)) return true;
  if (/^chapter\s/i.test(line)) return true;
  if (line === line.toUpperCase() && line.length < 60 && /[A-Z]/.test(line)) return true;
  return false;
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
