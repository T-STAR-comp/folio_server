-- Folio Cloud Server — MySQL Schema
-- Run via: npm run db:init (from folio_cloud_server)

CREATE DATABASE IF NOT EXISTS folio_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE folio_db;

-- ---------------------------------------------------------------------------
-- Users
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id              CHAR(36)      NOT NULL PRIMARY KEY,
  email           VARCHAR(255)  NOT NULL UNIQUE,
  name            VARCHAR(255)  NOT NULL,
  password_hash   VARCHAR(255)  NOT NULL,
  role            ENUM('user','admin') NOT NULL DEFAULT 'user',
  created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_email (email),
  INDEX idx_users_role (role)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- Password reset tokens
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id          CHAR(36)     NOT NULL PRIMARY KEY,
  user_id     CHAR(36)     NOT NULL,
  token_hash  VARCHAR(255) NOT NULL,
  expires_at  DATETIME     NOT NULL,
  used_at     DATETIME     NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_reset_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_reset_token (token_hash),
  INDEX idx_reset_user (user_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- Books (metadata + file paths stored in cloud_file_store)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS books (
  id              CHAR(36)       NOT NULL PRIMARY KEY,
  title           VARCHAR(500)   NOT NULL,
  author          VARCHAR(255)   NOT NULL,
  cover_path      VARCHAR(500)   NULL COMMENT 'Relative path under cloud_file_store',
  document_path   VARCHAR(500)   NULL COMMENT 'Original PDF/DOCX path under cloud_file_store',
  price           DECIMAL(10,2)  NOT NULL DEFAULT 0.00,
  is_free         TINYINT(1)     NOT NULL DEFAULT 0,
  genre           VARCHAR(100)   NOT NULL DEFAULT 'General',
  narrative       VARCHAR(100)   NOT NULL DEFAULT 'Fiction',
  rating          DECIMAL(3,2)   NOT NULL DEFAULT 0.00,
  ratings_count   INT            NOT NULL DEFAULT 0,
  length_label    VARCHAR(50)    NOT NULL DEFAULT '—',
  language        VARCHAR(50)    NOT NULL DEFAULT 'English',
  publisher       VARCHAR(255)   NOT NULL DEFAULT '—',
  published       VARCHAR(50)    NOT NULL DEFAULT '—',
  description     TEXT           NOT NULL,
  featured        TINYINT(1)     NOT NULL DEFAULT 0,
  status          ENUM('draft','published') NOT NULL DEFAULT 'draft',
  created_at      DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_books_status (status),
  INDEX idx_books_genre (genre),
  INDEX idx_books_featured (featured)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- Chapters (parsed from uploaded documents)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS chapters (
  id          CHAR(36)     NOT NULL PRIMARY KEY,
  book_id     CHAR(36)     NOT NULL,
  sort_order  INT          NOT NULL DEFAULT 0,
  title       VARCHAR(500) NOT NULL,
  CONSTRAINT fk_chapter_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
  INDEX idx_chapters_book (book_id, sort_order)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- Chapter paragraphs (reader page content)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS chapter_paragraphs (
  id          CHAR(36)  NOT NULL PRIMARY KEY,
  chapter_id  CHAR(36)  NOT NULL,
  sort_order  INT       NOT NULL DEFAULT 0,
  content     TEXT      NOT NULL,
  CONSTRAINT fk_para_chapter FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE,
  INDEX idx_paragraphs_chapter (chapter_id, sort_order)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- Collections (curated shelves)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS collections (
  id          CHAR(36)     NOT NULL PRIMARY KEY,
  title       VARCHAR(255) NOT NULL,
  sort_order  INT          NOT NULL DEFAULT 0,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS collection_books (
  collection_id CHAR(36) NOT NULL,
  book_id       CHAR(36) NOT NULL,
  sort_order    INT      NOT NULL DEFAULT 0,
  PRIMARY KEY (collection_id, book_id),
  CONSTRAINT fk_cb_collection FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE,
  CONSTRAINT fk_cb_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- Purchases (library entitlements)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS purchases (
  id           CHAR(36)       NOT NULL PRIMARY KEY,
  user_id      CHAR(36)       NOT NULL,
  book_id      CHAR(36)       NOT NULL,
  amount       DECIMAL(10,2)  NOT NULL,
  purchased_at DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_purchase_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_purchase_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
  UNIQUE KEY uq_user_book (user_id, book_id),
  INDEX idx_purchases_user (user_id)
) ENGINE=InnoDB;

-- Append via migration or re-run db:init on fresh DB
CREATE TABLE IF NOT EXISTS payments (
  id                 CHAR(36)       NOT NULL PRIMARY KEY,
  user_id            CHAR(36)       NOT NULL,
  book_id            CHAR(36)       NOT NULL,
  charge_id          VARCHAR(100)   NOT NULL UNIQUE,
  merchant_ref       VARCHAR(100)   NULL,
  paychangu_ref_id   VARCHAR(100)   NULL,
  amount             DECIMAL(12,2)  NOT NULL,
  currency           VARCHAR(10)    NOT NULL DEFAULT 'MWK',
  operator_ref_id    VARCHAR(100)   NOT NULL,
  operator_name      VARCHAR(100)   NOT NULL,
  mobile             VARCHAR(30)    NOT NULL,
  device_id          VARCHAR(128)   NULL,
  status             ENUM('pending','success','failed') NOT NULL DEFAULT 'pending',
  verify_attempts    INT            NOT NULL DEFAULT 0,
  last_verified_at   DATETIME       NULL,
  created_at         DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at       DATETIME       NULL,
  CONSTRAINT fk_payment_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_payment_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
  INDEX idx_payments_charge (charge_id),
  INDEX idx_payments_status (status),
  INDEX idx_payments_user (user_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS book_licenses (
  id           CHAR(36)      NOT NULL PRIMARY KEY,
  user_id      CHAR(36)      NOT NULL,
  book_id      CHAR(36)      NOT NULL,
  payment_id   CHAR(36)      NULL,
  device_id    VARCHAR(128)  NOT NULL,
  license_key  VARCHAR(128)  NOT NULL UNIQUE,
  issued_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_license_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_license_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
  CONSTRAINT fk_license_payment FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE SET NULL,
  UNIQUE KEY uq_license_user_book_device (user_id, book_id, device_id),
  INDEX idx_licenses_user (user_id),
  INDEX idx_licenses_payment (payment_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reading_progress (
  user_id     CHAR(36) NOT NULL,
  book_id     CHAR(36) NOT NULL,
  page_index  INT      NOT NULL DEFAULT 0,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, book_id),
  CONSTRAINT fk_progress_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_progress_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
) ENGINE=InnoDB;
