-- ============================================================
-- EcoSync – Carbon Credit Exchange and Audit Ledger
-- PostgreSQL Schema with Constraints, Triggers, and Indexes
-- ============================================================

-- Enable UUID generation
-- CREATE EXTENSION...

-- ============================================================
-- ENUM TYPES
-- ============================================================
CREATE TYPE "CreditStatus" AS ENUM ('AVAILABLE', 'SOLD', 'RETIRED');
CREATE TYPE "OrgType" AS ENUM ('BUYER', 'SELLER', 'BOTH');
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'ORG_MANAGER', 'TRADER');

-- ============================================================
-- TABLES
-- ============================================================

-- 1. Organization
CREATE TABLE organization (
    org_id        UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name          VARCHAR(255) NOT NULL UNIQUE,
    type          "OrgType" NOT NULL DEFAULT 'BOTH',
    wallet_balance DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
    is_deleted    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_wallet_balance CHECK (wallet_balance >= 0)
);

-- 2. User (for authentication)
CREATE TABLE app_user (
    user_id       UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email         VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    name          VARCHAR(255) NOT NULL,
    role          "UserRole" NOT NULL DEFAULT 'TRADER',
    org_id        UUID NOT NULL REFERENCES organization(org_id),
    is_deleted    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Offset Project
CREATE TABLE offset_project (
    project_id    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id        UUID NOT NULL REFERENCES organization(org_id),
    name          VARCHAR(255) NOT NULL,
    location      VARCHAR(255) NOT NULL,
    method        VARCHAR(255) NOT NULL,
    capacity      INTEGER NOT NULL,
    is_deleted    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_capacity CHECK (capacity > 0)
);

-- 4. Carbon Credit
CREATE TABLE carbon_credit (
    credit_id     UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id    UUID NOT NULL REFERENCES offset_project(project_id),
    serial_number VARCHAR(50) NOT NULL UNIQUE,
    issue_date    DATE NOT NULL DEFAULT CURRENT_DATE,
    expiry_date   DATE NOT NULL,
    status        "CreditStatus" NOT NULL DEFAULT 'AVAILABLE',
    price         DECIMAL(18, 2) NOT NULL,
    owner_org_id  UUID NOT NULL REFERENCES organization(org_id),
    is_deleted    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_expiry CHECK (expiry_date > issue_date),
    CONSTRAINT chk_price CHECK (price > 0)
);

-- 5. Trade Ledger (immutable)
CREATE TABLE trade_ledger (
    trade_id      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    seller_id     UUID NOT NULL REFERENCES organization(org_id),
    buyer_id      UUID NOT NULL REFERENCES organization(org_id),
    credit_id     UUID NOT NULL REFERENCES carbon_credit(credit_id),
    price         DECIMAL(18, 2) NOT NULL,
    timestamp     TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_self_trade CHECK (seller_id != buyer_id),
    CONSTRAINT chk_trade_price CHECK (price > 0)
);

-- 6. Verification Log (immutable)
CREATE TABLE verification_log (
    log_id        UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id    UUID NOT NULL REFERENCES offset_project(project_id),
    verified_by   VARCHAR(255) NOT NULL,
    status        VARCHAR(50) NOT NULL DEFAULT 'VERIFIED',
    notes         TEXT,
    date          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Audit Log (generic change tracker)
CREATE TABLE audit_log (
    audit_id      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    table_name    VARCHAR(100) NOT NULL,
    record_id     UUID NOT NULL,
    action        VARCHAR(20) NOT NULL,
    old_values    JSONB,
    new_values    JSONB,
    performed_by  VARCHAR(255),
    timestamp     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- INDEXES
-- ============================================================
CREATE INDEX idx_credit_status ON carbon_credit(status);
CREATE INDEX idx_credit_project ON carbon_credit(project_id);
CREATE INDEX idx_credit_owner ON carbon_credit(owner_org_id);
CREATE INDEX idx_credit_expiry ON carbon_credit(expiry_date);
CREATE INDEX idx_trade_seller ON trade_ledger(seller_id);
CREATE INDEX idx_trade_buyer ON trade_ledger(buyer_id);
CREATE INDEX idx_trade_credit ON trade_ledger(credit_id);
CREATE INDEX idx_trade_timestamp ON trade_ledger(timestamp DESC);
CREATE INDEX idx_org_name ON organization(name);
CREATE INDEX idx_user_email ON app_user(email);
CREATE INDEX idx_user_org ON app_user(org_id);
CREATE INDEX idx_project_org ON offset_project(org_id);
CREATE INDEX idx_verification_project ON verification_log(project_id);
CREATE INDEX idx_audit_table_record ON audit_log(table_name, record_id);
CREATE INDEX idx_audit_timestamp ON audit_log(timestamp DESC);

-- ============================================================
-- TRIGGER FUNCTIONS
-- ============================================================

-- 1. Prevent double spending of carbon credits
CREATE OR REPLACE FUNCTION fn_prevent_double_spend()
RETURNS TRIGGER AS $$
BEGIN
    IF (SELECT status FROM carbon_credit WHERE credit_id = NEW.credit_id) != 'AVAILABLE' THEN
        RAISE EXCEPTION 'Carbon credit % is not available for trading. Double spending prevented.', NEW.credit_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 2. Prevent trading expired credits
CREATE OR REPLACE FUNCTION fn_prevent_expired_trade()
RETURNS TRIGGER AS $$
BEGIN
    IF (SELECT expiry_date FROM carbon_credit WHERE credit_id = NEW.credit_id) < CURRENT_DATE THEN
        RAISE EXCEPTION 'Carbon credit % has expired and cannot be traded.', NEW.credit_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 3. Validate seller owns the credit
CREATE OR REPLACE FUNCTION fn_validate_seller_ownership()
RETURNS TRIGGER AS $$
BEGIN
    IF (SELECT owner_org_id FROM carbon_credit WHERE credit_id = NEW.credit_id) != NEW.seller_id THEN
        RAISE EXCEPTION 'Seller % does not own carbon credit %.', NEW.seller_id, NEW.credit_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 4. Validate buyer has sufficient balance
CREATE OR REPLACE FUNCTION fn_validate_buyer_balance()
RETURNS TRIGGER AS $$
BEGIN
    IF (SELECT wallet_balance FROM organization WHERE org_id = NEW.buyer_id) < NEW.price THEN
        RAISE EXCEPTION 'Buyer % has insufficient wallet balance for this trade.', NEW.buyer_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 5. Update credit status to SOLD after trade
CREATE OR REPLACE FUNCTION fn_update_credit_status()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE carbon_credit
    SET status = 'SOLD',
        owner_org_id = NEW.buyer_id,
        updated_at = NOW()
    WHERE credit_id = NEW.credit_id;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 6. Update wallet balances after trade
CREATE OR REPLACE FUNCTION fn_update_wallets()
RETURNS TRIGGER AS $$
BEGIN
    -- Debit buyer
    UPDATE organization
    SET wallet_balance = wallet_balance - NEW.price,
        updated_at = NOW()
    WHERE org_id = NEW.buyer_id;

    -- Credit seller
    UPDATE organization
    SET wallet_balance = wallet_balance + NEW.price,
        updated_at = NOW()
    WHERE org_id = NEW.seller_id;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 7. Make trade_ledger immutable (no updates or deletes)
CREATE OR REPLACE FUNCTION fn_immutable_trade()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Trade ledger records are immutable. Updates and deletes are not allowed.';
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- 8. Make verification_log immutable
CREATE OR REPLACE FUNCTION fn_immutable_verification()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Verification log records are immutable. Updates and deletes are not allowed.';
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- 9. Audit log for organization changes
CREATE OR REPLACE FUNCTION fn_audit_organization()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO audit_log (table_name, record_id, action, new_values)
        VALUES ('organization', NEW.org_id, 'INSERT', row_to_json(NEW)::jsonb);
    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO audit_log (table_name, record_id, action, old_values, new_values)
        VALUES ('organization', NEW.org_id, 'UPDATE', row_to_json(OLD)::jsonb, row_to_json(NEW)::jsonb);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 10. Audit log for carbon credit changes
CREATE OR REPLACE FUNCTION fn_audit_carbon_credit()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO audit_log (table_name, record_id, action, new_values)
        VALUES ('carbon_credit', NEW.credit_id, 'INSERT', row_to_json(NEW)::jsonb);
    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO audit_log (table_name, record_id, action, old_values, new_values)
        VALUES ('carbon_credit', NEW.credit_id, 'UPDATE', row_to_json(OLD)::jsonb, row_to_json(NEW)::jsonb);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 11. Prevent hard deletes (enforce soft delete)
CREATE OR REPLACE FUNCTION fn_prevent_hard_delete()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Hard deletes are not allowed on table %. Use soft delete (is_deleted = true) instead.', TG_TABLE_NAME;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- ============================================================
-- TRIGGERS
-- ============================================================

-- Trade validation triggers (BEFORE INSERT, order matters)
CREATE TRIGGER trg_prevent_double_spend
    BEFORE INSERT ON trade_ledger
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_double_spend();

CREATE TRIGGER trg_prevent_expired_trade
    BEFORE INSERT ON trade_ledger
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_expired_trade();

CREATE TRIGGER trg_validate_seller_ownership
    BEFORE INSERT ON trade_ledger
    FOR EACH ROW EXECUTE FUNCTION fn_validate_seller_ownership();

CREATE TRIGGER trg_validate_buyer_balance
    BEFORE INSERT ON trade_ledger
    FOR EACH ROW EXECUTE FUNCTION fn_validate_buyer_balance();

-- Trade side-effect triggers (AFTER INSERT)
CREATE TRIGGER trg_update_credit_status
    AFTER INSERT ON trade_ledger
    FOR EACH ROW EXECUTE FUNCTION fn_update_credit_status();

CREATE TRIGGER trg_update_wallets
    AFTER INSERT ON trade_ledger
    FOR EACH ROW EXECUTE FUNCTION fn_update_wallets();

-- Immutability triggers
CREATE TRIGGER trg_immutable_trade
    BEFORE UPDATE OR DELETE ON trade_ledger
    FOR EACH ROW EXECUTE FUNCTION fn_immutable_trade();

CREATE TRIGGER trg_immutable_verification
    BEFORE UPDATE OR DELETE ON verification_log
    FOR EACH ROW EXECUTE FUNCTION fn_immutable_verification();

-- Audit triggers
CREATE TRIGGER trg_audit_organization
    AFTER INSERT OR UPDATE ON organization
    FOR EACH ROW EXECUTE FUNCTION fn_audit_organization();

CREATE TRIGGER trg_audit_carbon_credit
    AFTER INSERT OR UPDATE ON carbon_credit
    FOR EACH ROW EXECUTE FUNCTION fn_audit_carbon_credit();

-- Prevent hard deletes
CREATE TRIGGER trg_no_delete_organization
    BEFORE DELETE ON organization
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_no_delete_carbon_credit
    BEFORE DELETE ON carbon_credit
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_no_delete_offset_project
    BEFORE DELETE ON offset_project
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_no_delete_app_user
    BEFORE DELETE ON app_user
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();
