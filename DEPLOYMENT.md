# EcoSync – Deployment Guide

## Prerequisites
- Node.js 18+
- PostgreSQL 14+ (local or cloud)

---

## 1. Database Setup

### Option A: Local PostgreSQL
```bash
createdb ecosync
cd backend
psql -d ecosync -f sql/schema.sql    # Creates tables, triggers, indexes
```

### Option B: Supabase / Neon
1. Create a new project on [Supabase](https://supabase.com) or [Neon](https://neon.tech)
2. Copy the connection string
3. Run `schema.sql` in the SQL editor

---

## 2. Backend Setup

```bash
cd backend
cp .env.example .env
# Edit .env with your DATABASE_URL, JWT_SECRET
npm install
npx prisma generate
npx prisma db push          # Sync Prisma schema → DB
node prisma/seed.js          # Seed demo data
npm run dev                  # Start dev server on :5000
```

### Environment Variables
| Variable | Description | Example |
|----------|-------------|---------|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://user:pass@host:5432/ecosync` |
| `JWT_SECRET` | JWT signing secret | `your-secure-random-string` |
| `JWT_EXPIRES_IN` | Token expiry duration | `24h` |
| `PORT` | Server port | `5000` |
| `FRONTEND_URL` | CORS origin | `http://localhost:3000` |

### Deploy Backend (Render / Railway)
1. Push code to GitHub
2. Connect repo to [Render](https://render.com) or [Railway](https://railway.app)
3. Set **Build Command**: `npm install && npx prisma generate`
4. Set **Start Command**: `npm start`
5. Add environment variables

---

## 3. Frontend Setup

```bash
cd frontend
cp .env.local.example .env.local  # Or create manually
# Set NEXT_PUBLIC_API_URL=http://localhost:5000/api
npm install
npm run dev                       # Start dev server on :3000
```

### Deploy Frontend (Vercel)
1. Push code to GitHub
2. Import repo on [Vercel](https://vercel.com)
3. Set **Root Directory**: `frontend`
4. Add env var: `NEXT_PUBLIC_API_URL=https://your-backend-url.com/api`

---

## 4. Test Credentials (after seeding)

| Role | Email | Password |
|------|-------|----------|
| Admin | `admin@ecosync.com` | `password123` |
| Org Manager | `manager@greencorp.com` | `password123` |
| Trader | `trader@ecoventures.com` | `password123` |

---

## 5. Running Tests

```bash
cd backend
npm test    # Runs Jest tests for trade engine
```

Test coverage:
- ✅ Double-spend prevention
- ✅ Concurrent transaction handling
- ✅ Rollback on insufficient balance
- ✅ Expired credit rejection
- ✅ Audit trail verification
- ✅ Immutable trade ledger enforcement

---

## 6. Migration Steps

```bash
# After schema changes:
npx prisma migrate dev --name description_of_change

# Production:
npx prisma migrate deploy
```

> **Important**: The SQL triggers must be applied separately. Run `schema.sql` against your database after Prisma migrations, or add the trigger SQL to a custom migration file.
