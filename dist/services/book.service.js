"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getCatalog = getCatalog;
exports.searchBooks = searchBooks;
exports.getBookById = getBookById;
exports.listAllBooks = listAllBooks;
exports.createBook = createBook;
exports.updateBook = updateBook;
exports.deleteBook = deleteBook;
exports.purchaseBook = purchaseBook;
exports.getUserLibrary = getUserLibrary;
exports.syncProgress = syncProgress;
exports.getProgress = getProgress;
const uuid_1 = require("uuid");
const config_1 = require("../config");
const pool_1 = require("../db/pool");
const document_service_1 = require("./document.service");
const file_service_1 = require("./file.service");
function mapSummary(row) {
    return {
        id: row.id,
        title: row.title,
        author: row.author,
        cover: (0, config_1.fileUrl)(row.cover_path),
        price: Number(row.price),
        genre: row.genre,
        narrative: row.narrative,
        description: row.description,
        rating: Number(row.rating ?? 0),
        ratings: Number(row.ratings_count ?? 0),
    };
}
async function getCatalog() {
    const [books] = await pool_1.pool.query(`SELECT id, title, author, cover_path, price, genre, narrative, description, featured, rating, ratings_count
     FROM books WHERE status = 'published' ORDER BY created_at DESC`);
    const [collections] = await pool_1.pool.query("SELECT id, title FROM collections ORDER BY sort_order ASC");
    const [cb] = await pool_1.pool.query("SELECT collection_id, book_id, sort_order FROM collection_books ORDER BY sort_order ASC");
    const featured = books.find((b) => b.featured === 1);
    return {
        books: books.map(mapSummary),
        collections: collections.map((c) => ({
            id: c.id,
            title: c.title,
            bookIds: cb
                .filter((x) => x.collection_id === c.id)
                .sort((a, b) => a.sort_order - b.sort_order)
                .map((x) => x.book_id),
        })),
        featuredBookId: featured ? featured.id : null,
    };
}
async function searchBooks(query, genre) {
    let sql = `SELECT id, title, author, cover_path, price, genre, narrative, description, rating, ratings_count
             FROM books WHERE status = 'published'`;
    const params = {};
    if (query.trim()) {
        sql += " AND (title LIKE :q OR author LIKE :q OR description LIKE :q)";
        params.q = `%${query.trim()}%`;
    }
    if (genre && genre !== "All") {
        sql += " AND genre = :genre";
        params.genre = genre;
    }
    sql += " ORDER BY title ASC LIMIT 50";
    const [rows] = await pool_1.pool.query(sql, params);
    return rows.map(mapSummary);
}
async function getBookById(id, requirePublished = true) {
    let sql = "SELECT * FROM books WHERE id = :id";
    if (requirePublished)
        sql += " AND status = 'published'";
    const [rows] = await pool_1.pool.query(sql, { id });
    if (!rows[0])
        return null;
    const book = rows[0];
    const [chapters] = await pool_1.pool.query("SELECT id, title, sort_order FROM chapters WHERE book_id = :id ORDER BY sort_order ASC", { id });
    const chapterData = [];
    for (const ch of chapters) {
        const [paras] = await pool_1.pool.query("SELECT content FROM chapter_paragraphs WHERE chapter_id = :cid ORDER BY sort_order ASC", { cid: ch.id });
        chapterData.push({
            title: ch.title,
            paragraphs: paras.map((p) => p.content),
        });
    }
    return {
        id: book.id,
        title: book.title,
        author: book.author,
        cover: (0, config_1.fileUrl)(book.cover_path),
        price: Number(book.price),
        genre: book.genre,
        narrative: book.narrative,
        rating: Number(book.rating),
        ratings: Number(book.ratings_count),
        length: book.length_label,
        language: book.language,
        publisher: book.publisher,
        published: book.published,
        description: book.description,
        chapters: chapterData,
    };
}
async function listAllBooks() {
    const [rows] = await pool_1.pool.query("SELECT * FROM books ORDER BY created_at DESC");
    const [revRows] = await pool_1.pool.query(`SELECT book_id, COALESCE(SUM(amount), 0) AS revenue, COUNT(*) AS sales_count
     FROM payments WHERE status = 'success' GROUP BY book_id`);
    const revenueByBook = new Map(revRows.map((r) => [
        r.book_id,
        { revenueMwk: Number(r.revenue), salesCount: Number(r.sales_count) },
    ]));
    return rows.map((b) => {
        const stats = revenueByBook.get(b.id);
        return {
            ...mapSummary(b),
            status: b.status,
            featured: b.featured === 1,
            length: b.length_label,
            language: b.language,
            publisher: b.publisher,
            published: b.published,
            documentPath: b.document_path,
            revenueMwk: stats?.revenueMwk ?? 0,
            salesCount: stats?.salesCount ?? 0,
        };
    });
}
async function saveChapters(bookId, chapters) {
    await pool_1.pool.query("DELETE FROM chapters WHERE book_id = :bookId", { bookId });
    for (let i = 0; i < chapters.length; i++) {
        const chId = (0, uuid_1.v4)();
        const ch = chapters[i];
        await pool_1.pool.query("INSERT INTO chapters (id, book_id, sort_order, title) VALUES (:id, :bookId, :order, :title)", { id: chId, bookId, order: i, title: ch.title });
        for (let j = 0; j < ch.paragraphs.length; j++) {
            await pool_1.pool.query("INSERT INTO chapter_paragraphs (id, chapter_id, sort_order, content) VALUES (:id, :chId, :order, :content)", { id: (0, uuid_1.v4)(), chId, order: j, content: ch.paragraphs[j] });
        }
    }
}
async function createBook(input, cover, document) {
    const id = (0, uuid_1.v4)();
    let coverPath = null;
    let documentPath = null;
    let lengthLabel = "—";
    let chapters = null;
    try {
        if (cover)
            coverPath = (0, file_service_1.saveCover)(id, cover.originalname, cover.buffer);
        if (document) {
            documentPath = (0, file_service_1.saveDocument)(id, document.originalname, document.buffer);
            chapters = await (0, document_service_1.parseDocument)(documentPath);
            lengthLabel = (0, document_service_1.estimateLength)(chapters);
        }
        await pool_1.pool.query(`INSERT INTO books (id, title, author, cover_path, document_path, price, genre, narrative,
        length_label, language, publisher, published, description, featured, status)
       VALUES (:id, :title, :author, :cover, :doc, :price, :genre, :narrative,
        :length, :language, :publisher, :published, :description, :featured, :status)`, {
            id,
            title: input.title,
            author: input.author,
            cover: coverPath,
            doc: documentPath,
            price: input.price,
            genre: input.genre,
            narrative: input.narrative,
            length: lengthLabel,
            language: input.language,
            publisher: input.publisher,
            published: input.published,
            description: input.description,
            featured: input.featured ? 1 : 0,
            status: input.status ?? "draft",
        });
        if (chapters) {
            await saveChapters(id, chapters);
        }
        if (input.featured) {
            await pool_1.pool.query("UPDATE books SET featured = 0 WHERE id != :id", { id });
        }
        return getBookById(id, false);
    }
    catch (err) {
        await pool_1.pool.query("DELETE FROM books WHERE id = :id", { id }).catch(() => { });
        (0, file_service_1.deleteFile)(coverPath);
        (0, file_service_1.deleteFile)(documentPath);
        throw err;
    }
}
async function updateBook(id, input, cover, document) {
    const [existing] = await pool_1.pool.query("SELECT * FROM books WHERE id = :id", { id });
    if (!existing[0])
        return null;
    const row = existing[0];
    let coverPath = row.cover_path;
    let documentPath = row.document_path;
    let lengthLabel = row.length_label;
    if (cover) {
        (0, file_service_1.deleteFile)(coverPath);
        coverPath = (0, file_service_1.saveCover)(id, cover.originalname, cover.buffer);
    }
    if (document) {
        (0, file_service_1.deleteFile)(documentPath);
        documentPath = (0, file_service_1.saveDocument)(id, document.originalname, document.buffer);
        const chapters = await (0, document_service_1.parseDocument)(documentPath);
        lengthLabel = (0, document_service_1.estimateLength)(chapters);
        await saveChapters(id, chapters);
    }
    await pool_1.pool.query(`UPDATE books SET
      title = :title, author = :author, cover_path = :cover, document_path = :doc,
      price = :price, genre = :genre, narrative = :narrative, length_label = :length,
      language = :language, publisher = :publisher, published = :published,
      description = :description, featured = :featured, status = :status
     WHERE id = :id`, {
        id,
        title: input.title ?? row.title,
        author: input.author ?? row.author,
        cover: coverPath,
        doc: documentPath,
        price: input.price ?? row.price,
        genre: input.genre ?? row.genre,
        narrative: input.narrative ?? row.narrative,
        length: lengthLabel,
        language: input.language ?? row.language,
        publisher: input.publisher ?? row.publisher,
        published: input.published ?? row.published,
        description: input.description ?? row.description,
        featured: (input.featured ?? row.featured === 1) ? 1 : 0,
        status: input.status ?? row.status,
    });
    if (input.featured) {
        await pool_1.pool.query("UPDATE books SET featured = 0 WHERE id != :id", { id });
    }
    return getBookById(id, false);
}
async function deleteBook(id) {
    const [rows] = await pool_1.pool.query("SELECT cover_path, document_path FROM books WHERE id = :id", { id });
    if (!rows[0])
        return false;
    (0, file_service_1.deleteFile)(rows[0].cover_path);
    (0, file_service_1.deleteFile)(rows[0].document_path);
    await pool_1.pool.query("DELETE FROM books WHERE id = :id", { id });
    return true;
}
async function purchaseBook(userId, bookId) {
    const book = await getBookById(bookId, true);
    if (!book)
        return { error: "Book not found." };
    const [existing] = await pool_1.pool.query("SELECT id FROM purchases WHERE user_id = :userId AND book_id = :bookId", { userId, bookId });
    if (existing[0])
        return { alreadyOwned: true };
    await pool_1.pool.query("INSERT INTO purchases (id, user_id, book_id, amount) VALUES (:id, :userId, :bookId, :amount)", { id: (0, uuid_1.v4)(), userId, bookId, amount: book.price });
    return { success: true };
}
async function getUserLibrary(userId) {
    const [rows] = await pool_1.pool.query("SELECT book_id FROM purchases WHERE user_id = :userId ORDER BY purchased_at DESC", { userId });
    return rows.map((r) => r.book_id);
}
async function syncProgress(userId, bookId, pageIndex) {
    await pool_1.pool.query(`INSERT INTO reading_progress (user_id, book_id, page_index) VALUES (:userId, :bookId, :page)
     ON DUPLICATE KEY UPDATE page_index = :page, updated_at = NOW()`, { userId, bookId, page: pageIndex });
}
async function getProgress(userId, bookId) {
    const [rows] = await pool_1.pool.query("SELECT page_index FROM reading_progress WHERE user_id = :userId AND book_id = :bookId", { userId, bookId });
    return rows[0] ? rows[0].page_index : 0;
}
