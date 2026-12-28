import { v4 as uuid } from "uuid";
import { config, fileUrl } from "../config";
import { pool, Row } from "../db/pool";
import { parseDocument, estimateLength } from "./document.service";
import { deleteFile, saveCover, saveDocument } from "./file.service";
import * as licenseService from "./license.service";
import { AppError } from "../utils/appError";

export type BookInput = {
  title: string;
  author: string;
  price: number;
  genre: string;
  narrative: string;
  language: string;
  publisher: string;
  published: string;
  description: string;
  isFree?: boolean;
  featured?: boolean;
  status?: "draft" | "published";
};

function mapSummary(row: Row) {
  return {
    id: row.id as string,
    title: row.title as string,
    author: row.author as string,
    cover: fileUrl(row.cover_path as string | null),
    price: Number(row.price),
    isFree: row.is_free === 1,
    genre: row.genre as string,
    narrative: row.narrative as string,
    description: row.description as string,
    rating: Number(row.rating ?? 0),
    ratings: Number(row.ratings_count ?? 0),
  };
}

export async function getCatalog() {
  const [books] = await pool.query<Row[]>(
    `SELECT id, title, author, cover_path, price, is_free, genre, narrative, description, featured, rating, ratings_count
     FROM books WHERE status = 'published' ORDER BY created_at DESC`,
  );
  const [collections] = await pool.query<Row[]>(
    "SELECT id, title FROM collections ORDER BY sort_order ASC",
  );
  const [cb] = await pool.query<Row[]>(
    "SELECT collection_id, book_id, sort_order FROM collection_books ORDER BY sort_order ASC",
  );

  const featured = (books as Row[]).find((b) => b.featured === 1);

  return {
    books: (books as Row[]).map(mapSummary),
    collections: (collections as Row[]).map((c) => ({
      id: c.id as string,
      title: c.title as string,
      bookIds: (cb as Row[])
        .filter((x) => x.collection_id === c.id)
        .sort((a, b) => (a.sort_order as number) - (b.sort_order as number))
        .map((x) => x.book_id as string),
    })),
    featuredBookId: featured ? (featured.id as string) : null,
  };
}

export async function searchBooks(query: string, genre: string) {
  let sql = `SELECT id, title, author, cover_path, price, is_free, genre, narrative, description, rating, ratings_count
             FROM books WHERE status = 'published'`;
  const params: Record<string, string> = {};

  if (query.trim()) {
    sql += " AND (title LIKE :q OR author LIKE :q OR description LIKE :q)";
    params.q = `%${query.trim()}%`;
  }
  if (genre && genre !== "All") {
    sql += " AND genre = :genre";
    params.genre = genre;
  }
  sql += " ORDER BY title ASC LIMIT 50";

  const [rows] = await pool.query<Row[]>(sql, params);
  return (rows as Row[]).map(mapSummary);
}

export async function getBookById(id: string, requirePublished = true) {
  let sql = "SELECT * FROM books WHERE id = :id";
  if (requirePublished) sql += " AND status = 'published'";
  const [rows] = await pool.query<Row[]>(sql, { id });
  if (!rows[0]) return null;

  const book = rows[0];
  const [chapters] = await pool.query<Row[]>(
    "SELECT id, title, sort_order FROM chapters WHERE book_id = :id ORDER BY sort_order ASC",
    { id },
  );
  const chapterData = [];
  for (const ch of chapters as Row[]) {
    const [paras] = await pool.query<Row[]>(
      "SELECT content FROM chapter_paragraphs WHERE chapter_id = :cid ORDER BY sort_order ASC",
      { cid: ch.id },
    );
    chapterData.push({
      title: ch.title as string,
      paragraphs: (paras as Row[]).map((p) => p.content as string),
    });
  }

  return {
    id: book.id as string,
    title: book.title as string,
    author: book.author as string,
    cover: fileUrl(book.cover_path as string | null),
    price: Number(book.price),
    isFree: book.is_free === 1,
    genre: book.genre as string,
    narrative: book.narrative as string,
    rating: Number(book.rating),
    ratings: Number(book.ratings_count),
    length: book.length_label as string,
    language: book.language as string,
    publisher: book.publisher as string,
    published: book.published as string,
    description: book.description as string,
    chapters: chapterData,
  };
}

export async function listAllBooks() {
  const [rows] = await pool.query<Row[]>("SELECT * FROM books ORDER BY created_at DESC");
  const [revRows] = await pool.query<Row[]>(
    `SELECT book_id, COALESCE(SUM(amount), 0) AS revenue, COUNT(*) AS sales_count
     FROM payments WHERE status = 'success' GROUP BY book_id`,
  );
  const revenueByBook = new Map(
    revRows.map((r) => [
      r.book_id as string,
      { revenueMwk: Number(r.revenue), salesCount: Number(r.sales_count) },
    ]),
  );

  return (rows as Row[]).map((b) => {
    const stats = revenueByBook.get(b.id as string);
    return {
      ...mapSummary(b),
      status: b.status as string,
      featured: b.featured === 1,
      length: b.length_label as string,
      language: b.language as string,
      publisher: b.publisher as string,
      published: b.published as string,
      documentPath: b.document_path as string | null,
      revenueMwk: stats?.revenueMwk ?? 0,
      salesCount: stats?.salesCount ?? 0,
    };
  });
}

async function saveChapters(bookId: string, chapters: { title: string; paragraphs: string[] }[]) {
  await pool.query("DELETE FROM chapters WHERE book_id = :bookId", { bookId });
  for (let i = 0; i < chapters.length; i++) {
    const chId = uuid();
    const ch = chapters[i];
    await pool.query(
      "INSERT INTO chapters (id, book_id, sort_order, title) VALUES (:id, :bookId, :order, :title)",
      { id: chId, bookId, order: i, title: ch.title },
    );
    for (let j = 0; j < ch.paragraphs.length; j++) {
      await pool.query(
        "INSERT INTO chapter_paragraphs (id, chapter_id, sort_order, content) VALUES (:id, :chId, :order, :content)",
        { id: uuid(), chId, order: j, content: ch.paragraphs[j] },
      );
    }
  }
}

export async function createBook(
  input: BookInput,
  cover?: { originalname: string; buffer: Buffer },
  document?: { originalname: string; buffer: Buffer },
) {
  const id = uuid();
  let coverPath: string | null = null;
  let documentPath: string | null = null;
  let lengthLabel = "—";
  let chapters: Awaited<ReturnType<typeof parseDocument>> | null = null;

  try {
    if (cover) coverPath = saveCover(id, cover.originalname, cover.buffer);
    if (document) {
      documentPath = saveDocument(id, document.originalname, document.buffer);
      chapters = await parseDocument(documentPath);
      lengthLabel = estimateLength(chapters);
    }

    await pool.query(
      `INSERT INTO books (id, title, author, cover_path, document_path, price, is_free, genre, narrative,
        length_label, language, publisher, published, description, featured, status)
       VALUES (:id, :title, :author, :cover, :doc, :price, :isFree, :genre, :narrative,
        :length, :language, :publisher, :published, :description, :featured, :status)`,
      {
        id,
        title: input.title,
        author: input.author,
        cover: coverPath,
        doc: documentPath,
        price: input.price,
        isFree: input.isFree ? 1 : 0,
        genre: input.genre,
        narrative: input.narrative,
        length: lengthLabel,
        language: input.language,
        publisher: input.publisher,
        published: input.published,
        description: input.description,
        featured: input.featured ? 1 : 0,
        status: input.status ?? "draft",
      },
    );

    if (chapters) {
      await saveChapters(id, chapters);
    }

    if (input.featured) {
      await pool.query("UPDATE books SET featured = 0 WHERE id != :id", { id });
    }

    return getBookById(id, false);
  } catch (err) {
    await pool.query("DELETE FROM books WHERE id = :id", { id }).catch(() => {});
    deleteFile(coverPath);
    deleteFile(documentPath);
    throw err;
  }
}

export async function updateBook(
  id: string,
  input: Partial<BookInput>,
  cover?: { originalname: string; buffer: Buffer },
  document?: { originalname: string; buffer: Buffer },
) {
  const [existing] = await pool.query<Row[]>("SELECT * FROM books WHERE id = :id", { id });
  if (!existing[0]) return null;

  const row = existing[0];
  let coverPath = row.cover_path as string | null;
  let documentPath = row.document_path as string | null;
  let lengthLabel = row.length_label as string;

  if (cover) {
    deleteFile(coverPath);
    coverPath = saveCover(id, cover.originalname, cover.buffer);
  }
  if (document) {
    deleteFile(documentPath);
    documentPath = saveDocument(id, document.originalname, document.buffer);
    const chapters = await parseDocument(documentPath);
    lengthLabel = estimateLength(chapters);
    await saveChapters(id, chapters);
  }

  await pool.query(
    `UPDATE books SET
      title = :title, author = :author, cover_path = :cover, document_path = :doc,
      price = :price, is_free = :isFree, genre = :genre, narrative = :narrative, length_label = :length,
      language = :language, publisher = :publisher, published = :published,
      description = :description, featured = :featured, status = :status
     WHERE id = :id`,
    {
      id,
      title: input.title ?? row.title,
      author: input.author ?? row.author,
      cover: coverPath,
      doc: documentPath,
      price: input.price ?? row.price,
      isFree: (input.isFree ?? row.is_free === 1) ? 1 : 0,
      genre: input.genre ?? row.genre,
      narrative: input.narrative ?? row.narrative,
      length: lengthLabel,
      language: input.language ?? row.language,
      publisher: input.publisher ?? row.publisher,
      published: input.published ?? row.published,
      description: input.description ?? row.description,
      featured: (input.featured ?? row.featured === 1) ? 1 : 0,
      status: input.status ?? row.status,
    },
  );

  if (input.featured) {
    await pool.query("UPDATE books SET featured = 0 WHERE id != :id", { id });
  }

  return getBookById(id, false);
}

export async function deleteBook(id: string) {
  const [rows] = await pool.query<Row[]>("SELECT cover_path, document_path FROM books WHERE id = :id", { id });
  if (!rows[0]) return false;
  deleteFile(rows[0].cover_path as string | null);
  deleteFile(rows[0].document_path as string | null);
  await pool.query("DELETE FROM books WHERE id = :id", { id });
  return true;
}

export async function setBookFree(id: string, isFree: boolean) {
  const [rows] = await pool.query<Row[]>("SELECT id FROM books WHERE id = :id", { id });
  if (!rows[0]) return null;
  await pool.query("UPDATE books SET is_free = :isFree WHERE id = :id", { id, isFree: isFree ? 1 : 0 });
  return getBookById(id, false);
}

export async function claimFreeBook(userId: string, bookId: string, deviceId: string) {
  const book = await getBookById(bookId, true);
  if (!book) throw new AppError("Book not found.", 404, "not_found");
  if (!book.isFree) throw new AppError("This book is not free.", 403, "not_free");

  const [existing] = await pool.query<Row[]>(
    "SELECT id FROM purchases WHERE user_id = :userId AND book_id = :bookId",
    { userId, bookId },
  );
  if (!existing[0]) {
    await pool.query(
      "INSERT INTO purchases (id, user_id, book_id, amount) VALUES (:id, :userId, :bookId, 0)",
      { id: uuid(), userId, bookId },
    );
  }

  const licenseKey = await licenseService.issueLicense(userId, bookId, deviceId);
  return { alreadyOwned: Boolean(existing[0]), licenseKey } as const;
}

export async function purchaseBook(userId: string, bookId: string) {
  const book = await getBookById(bookId, true);
  if (!book) return { error: "Book not found." };
  if (!book.isFree) throw new AppError("Paid books must be unlocked through checkout.", 403, "not_free");

  const [existing] = await pool.query<Row[]>(
    "SELECT id FROM purchases WHERE user_id = :userId AND book_id = :bookId",
    { userId, bookId },
  );
  if (existing[0]) return { alreadyOwned: true };

  await pool.query(
    "INSERT INTO purchases (id, user_id, book_id, amount) VALUES (:id, :userId, :bookId, :amount)",
    { id: uuid(), userId, bookId, amount: book.price },
  );
  return { success: true };
}

export async function getUserLibrary(userId: string) {
  const [rows] = await pool.query<Row[]>(
    "SELECT book_id FROM purchases WHERE user_id = :userId ORDER BY purchased_at DESC",
    { userId },
  );
  return (rows as Row[]).map((r) => r.book_id as string);
}

export async function syncProgress(userId: string, bookId: string, pageIndex: number) {
  await pool.query(
    `INSERT INTO reading_progress (user_id, book_id, page_index) VALUES (:userId, :bookId, :page)
     ON DUPLICATE KEY UPDATE page_index = :page, updated_at = NOW()`,
    { userId, bookId, page: pageIndex },
  );
}

export async function getProgress(userId: string, bookId: string) {
  const [rows] = await pool.query<Row[]>(
    "SELECT page_index FROM reading_progress WHERE user_id = :userId AND book_id = :bookId",
    { userId, bookId },
  );
  return rows[0] ? (rows[0].page_index as number) : 0;
}
