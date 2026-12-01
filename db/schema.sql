-- =====================================================================
-- Skema Basis Data: Sistem Penjualan Terintegrasi Toko Telur Bu Cinta
-- DBMS   : PostgreSQL 14+ (Supabase / Neon)
-- Sumber : SRS v2.1 (bagian 4 & 8) dan SAD v1.1 (bagian 5)
-- Prioritas fitur ditandai di komentar: [W] Wajib MVP, [P] Sebaiknya ada,
-- [O] Kalau sempat (opsional). Tabel [O] (customers, customer_password_resets,
-- product_photos, audit_logs) boleh tidak dimigrasikan dulu.
--
-- Konvensi:
--   * ID pengguna & pelanggan = UUID; tabel lain = BIGINT identity (SAD 5.1)
--   * Kuantitas (kg) = NUMERIC(12,2); uang (Rupiah) = NUMERIC(14,0) (SAD 5.3)
--   * Waktu = TIMESTAMPTZ (tampilkan dengan zona waktu toko, Asia/Jakarta)
--   * Nilai enumerasi memakai TEXT + CHECK agar mudah dimigrasi (Prisma)
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 0. Fungsi bantu
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------
-- 1. PENGGUNA & PELANGGAN  (FR-AUT, FR-AKN)
-- ---------------------------------------------------------------------

-- Akun staf: kasir dan admin [W]
CREATE TABLE users (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name              TEXT        NOT NULL,
  username          TEXT        NOT NULL,
  password_hash     TEXT        NOT NULL,                -- argon2/bcrypt (FR-AUT-05)
  role              TEXT        NOT NULL CHECK (role IN ('cashier','admin')),
  is_active         BOOLEAN     NOT NULL DEFAULT TRUE,
  failed_login_count INT        NOT NULL DEFAULT 0,      -- FR-AUT-07 [O]
  locked_until      TIMESTAMPTZ,                         -- kunci 15 menit setelah 5 gagal
  last_login_at     TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT users_username_key UNIQUE (username)
);
CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Akun pembeli [O] (hanya bila fitur akun dikerjakan; checkout tamu tidak butuh ini)
CREATE TABLE customers (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                TEXT        NOT NULL,
  email               TEXT,
  phone               TEXT,
  password_hash       TEXT        NOT NULL,
  privacy_consent_at  TIMESTAMPTZ NOT NULL,              -- FR-AKN-07
  deleted_at          TIMESTAMPTZ,                       -- permintaan hapus akun (soft delete)
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT customers_contact_chk CHECK (email IS NOT NULL OR phone IS NOT NULL), -- FR-AKN-01
  CONSTRAINT customers_email_key UNIQUE (email),
  CONSTRAINT customers_phone_key UNIQUE (phone)
);
CREATE TRIGGER trg_customers_updated BEFORE UPDATE ON customers
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Token atur ulang kata sandi pelanggan [O] (FR-AKN-02); simpan hash token, bukan token
CREATE TABLE customer_password_resets (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id  UUID        NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  token_hash   TEXT        NOT NULL UNIQUE,
  expires_at   TIMESTAMPTZ NOT NULL,
  used_at      TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_pwreset_customer ON customer_password_resets(customer_id);

-- ---------------------------------------------------------------------
-- 2. PRODUK & STOK  (FR-PRD, FR-NTF-12)
-- ---------------------------------------------------------------------

-- Satu baris per jenis telur [W]
CREATE TABLE products (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          TEXT          NOT NULL,
  category      TEXT,                                    -- opsional (FR-PRD-03)
  description   TEXT,                                    -- opsional (FR-PRD-03)
  price_per_kg  NUMERIC(14,0) NOT NULL CHECK (price_per_kg >= 0),
  -- Harga pokok wajib (FR-PRD-09, AC-05); NOT NULL agar laba kotor tidak
  -- diam-diam hilang dari laporan.
  cost_per_kg   NUMERIC(14,0) NOT NULL CHECK (cost_per_kg >= 0),
  photo_url     TEXT,                                    -- foto utama, opsional (SAD 5.2); MVP cukup satu foto
  is_active    BOOLEAN       NOT NULL DEFAULT TRUE,     -- tampil di website (FR-PRD-10);
                                                         -- produk berriwayat dinonaktifkan, bukan dihapus (FR-PRD-05)
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT products_name_key UNIQUE (name)
);
CREATE INDEX idx_products_active_cat ON products(is_active, category);
CREATE TRIGGER trg_products_updated BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Foto tambahan [O]: pelengkap products.photo_url bila ingin sampai 5 foto per
-- produk (FR-PRD-13), ditegakkan oleh position 1..5. Boleh dilewati pada MVP.
CREATE TABLE product_photos (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id  BIGINT      NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url         TEXT        NOT NULL,
  position    SMALLINT    NOT NULL CHECK (position BETWEEN 1 AND 5),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT product_photos_pos_key UNIQUE (product_id, position)
);

-- Stok bersama kasir & website: satu baris per produk [W]
CREATE TABLE stocks (
  product_id    BIGINT        PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,  -- produk tanpa riwayat boleh dihapus
  qty_kg        NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (qty_kg >= 0),   -- tidak boleh negatif
  threshold_kg  NUMERIC(12,2) CHECK (threshold_kg >= 0),  -- NULL = pakai ambang global (store_settings)
  updated_at    TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE TRIGGER trg_stocks_updated BEFORE UPDATE ON stocks
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Riwayat pergerakan stok [W]. Wajib karena alasan restok/koreksi (FR-PRD-07, Wajib)
-- hanya tersimpan di sini; riwayat lengkapnya sendiri FR-PRD-08.
CREATE TABLE stock_movements (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id    BIGINT        NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  type          TEXT          NOT NULL CHECK (type IN
                  ('pos_sale','online_order','release','restock','adjustment','void')),
  delta_kg      NUMERIC(12,2) NOT NULL CHECK (delta_kg <> 0),  -- negatif = stok keluar
  qty_after_kg  NUMERIC(12,2) NOT NULL CHECK (qty_after_kg >= 0),
  ref_type      TEXT,                                     -- mis. 'transaction'
  ref_id        BIGINT,
  reason        TEXT,                                     -- alasan restok/koreksi (FR-PRD-07)
  actor_id      UUID          REFERENCES users(id) ON DELETE SET NULL,  -- NULL = sistem/tamu/cron
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT stock_mov_reason_chk CHECK (
    type NOT IN ('restock','adjustment') OR NULLIF(btrim(reason), '') IS NOT NULL
  )
);
CREATE INDEX idx_stock_mov_product ON stock_movements(product_id, created_at DESC);
CREATE INDEX idx_stock_mov_ref     ON stock_movements(ref_type, ref_id);

-- ---------------------------------------------------------------------
-- 3. TRANSAKSI PENJUALAN (kasir & online)  (FR-KSR, FR-OAD-05, FR-LAP-19)
-- ---------------------------------------------------------------------

-- Penghitung nomor harian untuk trx_no / order_no (mis. TLR-20261118-0001) [W]
CREATE TABLE daily_counters (
  scope     TEXT   NOT NULL,        -- 'trx' atau 'order'
  day       DATE   NOT NULL,
  last_no   INT    NOT NULL DEFAULT 0,
  PRIMARY KEY (scope, day)
);

CREATE TABLE transactions (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  trx_no        TEXT          NOT NULL,
  source        TEXT          NOT NULL CHECK (source IN ('pos','online')),
  status        TEXT          NOT NULL CHECK (status IN ('pending','completed','void')),
  -- Pengakuan penjualan (ADR-12): terisi HANYA saat transaksi kasir selesai atau
  -- pesanan online Selesai. NULL = bukan penjualan.
  sold_at       TIMESTAMPTZ,
  subtotal      NUMERIC(14,0) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  shipping_fee  NUMERIC(14,0) NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
  total         NUMERIC(14,0) NOT NULL CHECK (total >= 0),
  paid_amount   NUMERIC(14,0) CHECK (paid_amount >= 0),    -- nominal bayar kasir (FR-KSR-07)
  change_amount NUMERIC(14,0) CHECK (change_amount >= 0),  -- kembalian (FR-KSR-09)
  cashier_id    UUID REFERENCES users(id)     ON DELETE SET NULL,   -- NULL untuk online
  customer_id   UUID REFERENCES customers(id) ON DELETE SET NULL,   -- NULL untuk tamu/kasir
  -- Pembatalan transaksi selesai oleh admin (FR-KSR-17)
  void_reason   TEXT,
  voided_by     UUID REFERENCES users(id) ON DELETE SET NULL,
  voided_at     TIMESTAMPTZ,
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT transactions_trx_no_key UNIQUE (trx_no),
  -- sold_at terisi <=> status completed
  CONSTRAINT transactions_sold_at_chk CHECK (
    (status = 'completed' AND sold_at IS NOT NULL) OR
    (status <> 'completed' AND sold_at IS NULL)
  ),
  -- transaksi kasir tidak pernah 'pending' (draf tidak disimpan, FR-KSR-16)
  CONSTRAINT transactions_pos_status_chk CHECK (source = 'online' OR status <> 'pending'),
  -- void wajib beralasan
  CONSTRAINT transactions_void_chk CHECK (status <> 'void' OR (void_reason IS NOT NULL OR source = 'online')),
  -- transaksi kasir selesai wajib mencatat pembayaran tunai
  CONSTRAINT transactions_pos_paid_chk CHECK (
    source <> 'pos' OR status = 'void' OR (paid_amount IS NOT NULL AND paid_amount >= total)
  )
);
CREATE INDEX idx_trx_sold_source ON transactions(sold_at, source);
CREATE INDEX idx_trx_customer    ON transactions(customer_id);
CREATE INDEX idx_trx_cashier     ON transactions(cashier_id, created_at DESC);
CREATE TRIGGER trg_transactions_updated BEFORE UPDATE ON transactions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Item transaksi dengan snapshot harga (ADR-09) [W]
CREATE TABLE transaction_items (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transaction_id  BIGINT        NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  product_id      BIGINT        NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name    TEXT          NOT NULL,                -- snapshot nama untuk struk/laporan lama
  qty_kg          NUMERIC(12,2) NOT NULL CHECK (qty_kg > 0),
  unit_price      NUMERIC(14,0) NOT NULL CHECK (unit_price >= 0),  -- harga jual/kg saat transaksi
  unit_cost       NUMERIC(14,0) NOT NULL CHECK (unit_cost >= 0),   -- harga pokok/kg saat transaksi
  line_total      NUMERIC(14,0) NOT NULL CHECK (line_total >= 0)   -- qty_kg * unit_price (dibulatkan)
);
CREATE INDEX idx_trx_items_trx     ON transaction_items(transaction_id);
CREATE INDEX idx_trx_items_product ON transaction_items(product_id);

-- ---------------------------------------------------------------------
-- 4. PESANAN ONLINE & PEMBAYARAN  (FR-CKO, FR-BYR, FR-PSN, FR-OAD)
-- ---------------------------------------------------------------------

CREATE TABLE online_orders (
  id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transaction_id   BIGINT NOT NULL REFERENCES transactions(id) ON DELETE RESTRICT,
  order_no         TEXT   NOT NULL,                       -- mis. TLR-20261118-0001 (FR-CKO-10)
  status           TEXT   NOT NULL DEFAULT 'pending_payment' CHECK (status IN
                     ('pending_payment','paid','processing','ready','completed','cancelled','expired')),
  fulfillment      TEXT   NOT NULL CHECK (fulfillment IN ('pickup','delivery')),   -- FR-CKO-03
  customer_name    TEXT   NOT NULL,
  customer_phone   TEXT   NOT NULL,                       -- dipakai untuk pelacakan tamu (FR-PSN-02)
  customer_email   TEXT,                                  -- opsional (FR-CKO-02)
  ship_recipient   TEXT,                                  -- FR-CKO-04
  ship_address     TEXT,
  ship_note        TEXT,                                  -- patokan
  note             TEXT,                                  -- catatan untuk penjual (FR-CKO-11)
  pay_before       TIMESTAMPTZ NOT NULL,                  -- batas waktu bayar/proses (FR-BYR-06)
  cancel_reason    TEXT,                                  -- FR-OAD-04
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT online_orders_order_no_key UNIQUE (order_no),
  CONSTRAINT online_orders_trx_key      UNIQUE (transaction_id),
  CONSTRAINT online_orders_delivery_chk CHECK (
    fulfillment = 'pickup' OR (ship_recipient IS NOT NULL AND ship_address IS NOT NULL)
  )
);
CREATE INDEX idx_orders_status_paybefore ON online_orders(status, pay_before);
CREATE INDEX idx_orders_phone            ON online_orders(customer_phone);
CREATE INDEX idx_orders_created          ON online_orders(created_at DESC);
CREATE TRIGGER trg_online_orders_updated BEFORE UPDATE ON online_orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Linimasa status pesanan (FR-OAD-03, FR-PSN-03)
CREATE TABLE order_status_history (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id     BIGINT      NOT NULL REFERENCES online_orders(id) ON DELETE CASCADE,
  from_status  TEXT,                                      -- NULL saat pesanan dibuat
  to_status    TEXT        NOT NULL,
  actor_id     UUID        REFERENCES users(id) ON DELETE SET NULL,  -- NULL = pelanggan/sistem/cron
  actor_type   TEXT        NOT NULL DEFAULT 'admin' CHECK (actor_type IN ('admin','customer','system')),
  note         TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_order_hist_order ON order_status_history(order_id, created_at);

-- Pembayaran pesanan online (modul payment terpisah, ADR-05) [W]
CREATE TABLE payments (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transaction_id  BIGINT        NOT NULL REFERENCES transactions(id) ON DELETE RESTRICT,
  method          TEXT          NOT NULL CHECK (method IN ('pay_at_store','cod','bank_transfer')),
  amount          NUMERIC(14,0) NOT NULL CHECK (amount >= 0),
  status          TEXT          NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','paid','failed','refunded')),
  proof_url       TEXT,                                    -- bukti transfer, opsional (FR-BYR-03)
  confirmed_by    UUID          REFERENCES users(id) ON DELETE SET NULL,
  paid_at         TIMESTAMPTZ,
  -- Pengembalian dana [O] (FR-BYR-10)
  refunded_amount NUMERIC(14,0) CHECK (refunded_amount >= 0),
  refunded_at     TIMESTAMPTZ,
  refund_note     TEXT,
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT payments_paid_chk CHECK (status <> 'paid' OR paid_at IS NOT NULL)
  -- Tidak ada kolom data kartu (FR-BYR-08 / NFR-S-05)
);
CREATE INDEX idx_payments_trx ON payments(transaction_id);
CREATE TRIGGER trg_payments_updated BEFORE UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- 5. PENGATURAN & AUDIT
-- ---------------------------------------------------------------------

-- Pengaturan toko berbentuk key-value JSONB (NFR-M-03) [W]
CREATE TABLE store_settings (
  key         TEXT PRIMARY KEY,
  value       JSONB       NOT NULL,
  updated_by  UUID        REFERENCES users(id) ON DELETE SET NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Log aksi penting [O] (FR-AUT-06, FR-KSR-17)
CREATE TABLE audit_logs (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     UUID        REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT        NOT NULL,            -- mis. login, product.update, stock.adjust, order.cancel
  entity      TEXT,
  entity_id   TEXT,
  detail      JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_user_time   ON audit_logs(user_id, created_at DESC);
CREATE INDEX idx_audit_entity      ON audit_logs(entity, entity_id);

-- ---------------------------------------------------------------------
-- 6. VIEW  (peringatan stok sedikit & laporan penjualan)
-- ---------------------------------------------------------------------

-- Peringatan stok dihitung saat dibaca, tanpa antrean (ADR-04, FR-NTF-12)
CREATE VIEW v_low_stock AS
SELECT p.id AS product_id,
       p.name,
       s.qty_kg,
       COALESCE(s.threshold_kg,
                (SELECT (value->>'kg')::numeric FROM store_settings WHERE key = 'low_stock_threshold'),
                5) AS threshold_kg
FROM stocks s
JOIN products p ON p.id = s.product_id
WHERE p.is_active
  AND s.qty_kg <= COALESCE(s.threshold_kg,
                (SELECT (value->>'kg')::numeric FROM store_settings WHERE key = 'low_stock_threshold'),
                5);

-- Penjualan yang diakui: sold_at tidak null dan bukan void (ADR-12, FR-LAP-19)
CREATE VIEW v_sales_items AS
SELECT t.id AS transaction_id, t.trx_no, t.source, t.sold_at,
       i.product_id, i.product_name, i.qty_kg, i.unit_price, i.unit_cost,
       i.line_total                                     AS revenue,      -- sama dengan struk (sudah dibulatkan)
       i.line_total - ROUND(i.qty_kg * i.unit_cost, 0)  AS gross_profit  -- pendapatan - HPP, konsisten dengan revenue
FROM transactions t
JOIN transaction_items i ON i.transaction_id = t.id
WHERE t.sold_at IS NOT NULL AND t.status <> 'void';

-- ---------------------------------------------------------------------
-- 7. DATA AWAL (seed): pengaturan bawaan
-- ---------------------------------------------------------------------
INSERT INTO store_settings (key, value) VALUES
  ('low_stock_threshold', '{"kg": 5}'),
  ('shipping_fee',        '{"amount": 0}'),                     -- tarif tunggal (FR-CKO-05)
  ('payment_methods',     '{"pay_at_store": true, "cod": true, "bank_transfer": true}'),
  ('bank_account',        '{"bank": "", "account_no": "", "account_name": ""}'),
  ('pay_deadline_hours',  '{"hours": 24}'),                     -- FR-BYR-06
  ('store_profile',       '{"name": "Toko Telur Bu Cinta", "address": "", "phone": "", "whatsapp": "", "is_open": true}'),
  ('opening_hours',       '{}');

COMMIT;
