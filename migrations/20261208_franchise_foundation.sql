BEGIN;

INSERT INTO roles (name, permissions, description)
SELECT 'Franchise', '[]'::jsonb, 'Franchise store account'
WHERE NOT EXISTS (
  SELECT 1 FROM roles WHERE LOWER(name) = LOWER('Franchise')
);

CREATE TABLE IF NOT EXISTS franchise_profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
  business_name VARCHAR(150) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS franchise_commission_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  commission_percent NUMERIC(7,4) NOT NULL DEFAULT 0
    CHECK (commission_percent >= 0 AND commission_percent <= 100),
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS franchise_commission_setting_history (
  id BIGSERIAL PRIMARY KEY,
  commission_percent NUMERIC(7,4) NOT NULL
    CHECK (commission_percent >= 0 AND commission_percent <= 100),
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO franchise_commission_settings (id, commission_percent)
VALUES (1, 0)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS franchise_id INTEGER
  REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_orders_franchise_created
  ON orders (franchise_id, created_at DESC)
  WHERE franchise_id IS NOT NULL;

COMMIT;
