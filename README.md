# EcoSync Carbon Exchange – Comprehensive Guide

Welcome to the **EcoSync Carbon Exchange**! This platform is designed to be a robust, full-stack application demonstrating core **Database Management System (DBMS)** properties, including ACID transaction compliance, database-level constraints, custom triggers, and audit logging.

This `README.md` serves as the complete guide for Installation, Usage, and DBMS Concept Demonstration.

---

## 1. Installation & Setup Guide

### Prerequisites
- Node.js (v18 or higher recommended)
- PostgreSQL database 14+ (local pgAdmin, Supabase, Neon, etc.)

### Step-by-Step Installation

**1. Clone the repository and install dependencies**
Open two terminal windows (one for the backend, one for the frontend).

```bash
# Terminal 1: Backend
cd backend
npm install

# Terminal 2: Frontend
cd frontend
npm install
```

**2. Backend Setup & Database Initialization**
The backend includes a script to safely map your Prisma schema, apply the custom SQL functions and triggers, and seed the database with test data.

First, set up your `.env` file in the `backend/` directory:
```bash
# Edit .env with your DATABASE_URL and JWT_SECRET
cp backend/.env.example backend/.env
```

| Variable | Description | Example |
|----------|-------------|---------|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://user:pass@host:5432/ecosync` |
| `JWT_SECRET` | JWT signing secret | `your-secure-random-string` |
| `JWT_EXPIRES_IN` | Token expiry duration | `24h` |
| `PORT` | Server port | `5000` |
| `FRONTEND_URL` | CORS origin | `http://localhost:3000` |

Initialize the database:
```bash
# In the backend terminal:
node wipe-and-init.js     # Applies schema.sql safely
npx prisma generate       # Generates client typings
node prisma/seed.js       # Seeds demo users, organizations, credits
```

**3. Frontend Setup**
Set up the environment variables in the `frontend/` directory:
```bash
cp frontend/.env.local.example frontend/.env.local
# Set NEXT_PUBLIC_API_URL=http://localhost:5000/api
```

**4. Start the Servers**
```bash
# In the backend terminal (runs on port 5000):
npm run dev

# In the frontend terminal (runs on port 3000):
npm run dev
```

---

## 2. Usage Guide (Step-by-Step Flow)

Once both servers are running, open your browser to `http://localhost:3000`.

### A. Authentication Flow
1. **Register a New Organization:**
   - Go to `http://localhost:3000/auth/register`.
   - Enter your email, password, User Name, and Organization Name.
   - Choose the Organization Type (`BUYER`, `SELLER`, or `BOTH`).
   - Click "Register". You will receive a starting wallet balance of 10,000.
2. **Login with Seed Data (Admin/Demo accounts):**
   - Alternatively, use the seeded accounts to log in directly at `/auth/login`:
     - **Admin**: `admin@ecosync.com` / `password123`
     - **Seller**: `manager@greencorp.com` / `password123`
     - **Buyer**: `trader@ecoventures.com` / `password123`

### B. Marketplace & Trading
1. Navigate to the **Marketplace** via the sidebar.
2. As a `BUYER` or `BOTH` user, you will see a list of `AVAILABLE` carbon credits.
3. Click "Buy" on any credit. The system will securely process the transaction.
4. Go to the **Dashboard** to see your updated Wallet Balance and Recent Trades.

### C. Audit Logs
1. Navigate to the **Audit Hub** via the sidebar.
2. Here, you can see a read-only view of the `audit_log` table. Every time an Organization or Carbon Credit is modified, the database automatically records the `old_values` and `new_values`.

---

## 3. Highlighting DBMS Properties (Presentation Guide)

When presenting this project, you can walk through the following features to demonstrate deep DBMS knowledge. The logic for these features is purely enforced at the **Database schema level** rather than the application layer.

### A. ACID Properties & Transactions
- **Atomicity & Consistency:** During a trade, the system deducts funds from the buyer, credits the seller, and updates the carbon credit owner. If any step fails, the entire transaction rolls back.
- **Where to show:** In `backend/src/controllers/tradeController.js`, point out the `prisma.$transaction(...)` block.

### B. Database Triggers (Business Logic in DB)
The `schema.sql` file utilizes PostgreSQL triggers to enforce complex validation rules autonomously.
- **Prevent Double Spending:** Show the `fn_prevent_double_spend()` function in `sql/schema.sql`. It intercepts any `INSERT` to the trade ledger and rejects it if the credit status is not `AVAILABLE`.
- **Wallet Balance Validation:** Show `fn_validate_buyer_balance()`. The database itself checks if the buyer's balance is `< NEW.price` before officially recording the trade.
- **Automatic Cascading Updates:** Show `fn_update_wallets()`. When a trade is added to the ledger, the database *automatically* updates the respective balances in the `organization` table.

### C. Data Integrity & Constraints
- **Domain Constraints:** Show the `CHECK` constraints in `schema.sql`.
  - `CONSTRAINT chk_wallet_balance CHECK (wallet_balance >= 0)`
  - `CONSTRAINT chk_price CHECK (price > 0)`
- **Entity Integrity:** Point out the usage of `UUID` and `PRIMARY KEY` on all tables, and `UNIQUE` constraints on user emails and credit serial numbers.
- **Referential Integrity:** Point out the robust `FOREIGN KEY` mappings ensuring trades only happen between valid organizations with valid credits.

### D. Immutability & Soft Deletes
- **Immutability:** Show `fn_immutable_trade()`. The database actively throws an exception (`RAISE EXCEPTION`) if an `UPDATE` or `DELETE` is attempted on the `trade_ledger` table, ensuring strict financial compliance.
- **Soft Deletes:** Show `fn_prevent_hard_delete()`. A trigger prevents anyone from accidentally `DELETE`ing rows from core tables, enforcing the use of the `is_deleted = true` boolean instead.

### E. Audit Logging (Change Tracking)
- Provide a demo of creating an organization or executing a trade, then immediately navigate to the **Audit Hub** UI.
- Explain how the `trg_audit_organization` trigger seamlessly captures the JSON snapshot (`row_to_json`) of the modified row and inserts it into `audit_log` with an automatic timestamp, without any extra backend Express code acting as a middleman. 

### F. Indexing for Performance
- Highlight the `CREATE INDEX` lines at the bottom of `schema.sql`.
- Explain how `CREATE INDEX idx_trade_timestamp ON trade_ledger(timestamp DESC);` accelerates the Dashboard queries searching for recent activities, and how indexing `carbon_credit(status)` optimizes the marketplace queries filtering for `AVAILABLE` status.

---

## 4. Testing & Migrations

**Running Tests**
```bash
cd backend
npm test    # Runs Jest tests for trade engine
```
*Test coverage includes: Double-spend prevention, Concurrent transaction handling, Rollback on insufficient balance, Expired credit rejection, Audit trail verification, Immutable trade ledger enforcement.*

**Migrations**
> **Important**: The custom SQL triggers must be applied separately or injected into custom migrations. Run `schema.sql` against your database after Prisma migrations, or add the trigger SQL to a custom migration file.
```bash
# After basic schema changes:
npx prisma migrate dev --name description_of_change
```
