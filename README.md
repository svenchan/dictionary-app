# Dictionary App Prototype

Vanilla JS + Vercel serverless functions + Neon Postgres.

## Project Structure

- `public/index.html` student dictionary UI
- `public/admin.html` teacher review queue
- `api/search.js` cache-first lookup with Groq fallback
- `api/definitions.js` list pending definitions (admin protected)
- `api/approve.js` approve/reject/edit pending definitions (admin protected)
- `api/_db.js` shared Neon SQL client

## Environment Variables

Create `.env.local` in the project root:

```bash
GROQ_API_KEY=gsk_...
DATABASE_URL=postgresql://...
ADMIN_SECRET=choose_a_long_random_string
```

## Database Schema (run in Neon SQL editor)

```sql
CREATE TABLE definitions (
  id            SERIAL PRIMARY KEY,
  lookup_key    TEXT NOT NULL UNIQUE,
  search_term   TEXT NOT NULL,
  direction     TEXT NOT NULL CHECK (direction IN ('ja_en', 'en_ja')),
  status        TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'approved', 'rejected')),
  payload       JSONB NOT NULL,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  reviewed_at   TIMESTAMPTZ,
  reviewed_by   TEXT
);

CREATE INDEX idx_definitions_lookup_key ON definitions (lookup_key);

CREATE TABLE search_log (
  id          SERIAL PRIMARY KEY,
  lookup_key  TEXT NOT NULL,
  searched_at TIMESTAMPTZ DEFAULT NOW()
);
```

## Local Run

1. Install Node.js and npm.
2. Install dependencies:
   - `npm install @neondatabase/serverless vercel`
3. Start local dev:
   - `npx vercel dev`
4. Open:
   - Student: `http://localhost:3000/`
   - Admin: `http://localhost:3000/admin.html`

## Deploy

1. Set env vars in Vercel project settings.
2. Deploy from repo root:
   - `npx vercel`

## Prototype Limitations Logged

- Japanese morphological normalization is not implemented.
- Admin auth uses shared header secret only.
- No API rate limiting.
- No admin pagination.
- Prompt is hardcoded in serverless function.
- Two simultaneous uncached searches can trigger duplicate AI calls.
