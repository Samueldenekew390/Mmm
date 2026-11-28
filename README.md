# Canada Immigration Application Status & Confirmation Portal

An independent Canadian settlement information website and real-time application confirmation portal built with **vanilla HTML5, CSS3, ES Module JavaScript, and Supabase** (PostgreSQL, Row Level Security, Auth, Storage, and Realtime).

> **Legal Disclaimer:** This is an independent information and application record portal. It is not affiliated with or operated by the Government of Canada or Immigration, Refugees and Citizenship Canada (IRCC). Application records displayed here are not official immigration approvals, visas, or government-issued confirmations.

---

## Project Structure

```text
canada-immigration-portal/
├── index.html          # Public Canada immigration information & application confirmation website
├── admin.html          # Separate administrator login & management dashboard
├── css/
│   ├── style.css       # Public portal stylesheet
│   └── admin.css       # Admin dashboard stylesheet
├── js/
│   ├── supabase.js     # Supabase client initialization, credential manager, XSS/URL helpers
│   ├── auth.js         # Supabase Auth & admin_profiles verification
│   ├── main.js         # Public website interactions, public_applicants view queries, Realtime sync
│   └── admin.js        # Admin CRUD, visibility controls, Storage image management, Realtime broadcast
├── database/
│   └── schema.sql      # Complete SQL tables, public_applicants view, RLS, Storage bucket, Realtime & demo seed
└── README.md
```

---

## Supabase Setup Instructions

### 1. Create a Supabase Project
1. Sign in to [Supabase](https://supabase.com/) and create a new project.
2. Open **Project Settings → API** and copy:
   - **Project URL** (`https://<project-ref>.supabase.co`)
   - **Anon / Publishable Key** (never use your `service_role` key in frontend code)

### 2. Execute the Database Schema
1. In your Supabase dashboard, open **SQL Editor → New Query**.
2. Paste the entire contents of `database/schema.sql` and run it.
3. This creates:
   - `public.applicants` (protected by strict admin-only RLS)
   - `public.admin_profiles` (authorizes admin users by `auth.uid()`)
   - `public.public_applicants` view and `public.get_public_applicants()` RPC (enforces privacy at the database layer: `phone_number` is always `'Private'`, `passport_number` is only returned when `show_passport = TRUE`, and `age` is only returned when `show_age = TRUE`)
   - `public.applicant_sync_signals` (non-PII Realtime trigger signal table)
   - `public.contact_inquiries` (stores public contact submissions)
   - `applicant-images` Storage bucket with public read and admin-only write/delete RLS policies

### 3. Create Your First Administrator Account
1. In Supabase Dashboard, go to **Authentication → Users → Add user** and create an email/password user.
2. Copy the newly created user's **UUID**.
3. Run the following in the Supabase SQL Editor (replacing the UUID and email):

```sql
INSERT INTO public.admin_profiles (id, email, role)
VALUES ('YOUR_AUTH_USER_UUID', 'admin@example.com', 'super_admin')
ON CONFLICT (id) DO UPDATE SET role = 'super_admin';
```

### 4. Connect the Portal to Supabase
You can supply your Supabase credentials in either of two ways:
- **In the UI (Recommended for quick setup):** Open `index.html` or `admin.html` and click **Supabase Settings** to enter your Project URL and Anon/Publishable Key.
- **Via Environment Variables (for Vite builds):** Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

---

## Privacy & Security Architecture

- **Database-Enforced Privacy:** Public visitors never have `SELECT` access on `public.applicants`. They query `public.public_applicants` (or `get_public_applicants`), which strips phone numbers (`'Private'`) and hides `passport_number` / `age` unless explicitly enabled by an administrator.
- **Non-PII Realtime Sync:** Mutations on `applicants` update a non-PII `applicant_sync_signals` heartbeat row so public browsers automatically re-fetch authorized fields without exposing private columns in WebSocket payloads.
- **Admin Role Verification:** `auth.js` verifies both a valid Supabase Auth session and a matching row in `public.admin_profiles`, backed by `public.is_admin()` PostgreSQL RLS policies on every table and storage object.
