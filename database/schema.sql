-- ============================================================================
-- Canada Immigration Application Status & Confirmation Portal
-- Complete Supabase PostgreSQL Schema, Views, RLS Policies, Storage & Realtime
-- ============================================================================

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2. Tables
-- ----------------------------------------------------------------------------

-- Admin profiles linked to Supabase Auth users
CREATE TABLE IF NOT EXISTS public.admin_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'super_admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Applicants table (protected by strict RLS; never exposed directly to anon)
CREATE TABLE IF NOT EXISTS public.applicants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  age INTEGER CHECK (age IS NULL OR (age >= 0 AND age <= 130)),
  passport_number TEXT,
  phone_number TEXT,
  location TEXT NOT NULL DEFAULT 'Canada',
  profile_image TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('confirmed', 'pending', 'rejected')),
  show_age BOOLEAN NOT NULL DEFAULT TRUE,
  show_passport BOOLEAN NOT NULL DEFAULT FALSE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Non-PII realtime sync signal table so public pages update immediately
-- without broadcasting private phone/passport fields over Realtime.
CREATE TABLE IF NOT EXISTS public.applicant_sync_signals (
  id UUID PRIMARY KEY DEFAULT '00000000-0000-0000-0000-000000000001'::UUID,
  last_event TEXT NOT NULL DEFAULT 'init',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.applicant_sync_signals (id, last_event, updated_at)
VALUES ('00000000-0000-0000-0000-000000000001'::UUID, 'init', NOW())
ON CONFLICT (id) DO NOTHING;

-- Contact inquiries submitted from the public Contact section
CREATE TABLE IF NOT EXISTS public.contact_inquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  email TEXT NOT NULL CHECK (position('@' IN email) > 1),
  subject TEXT NOT NULL CHECK (char_length(trim(subject)) >= 2),
  message TEXT NOT NULL CHECK (char_length(trim(message)) >= 10),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Trigger Functions
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_applicants_updated_at ON public.applicants;
CREATE TRIGGER set_applicants_updated_at
  BEFORE UPDATE ON public.applicants
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE OR REPLACE FUNCTION public.notify_applicant_sync()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.applicant_sync_signals (id, last_event, updated_at)
  VALUES ('00000000-0000-0000-0000-000000000001'::UUID, TG_OP, NOW())
  ON CONFLICT (id) DO UPDATE
  SET last_event = EXCLUDED.last_event,
      updated_at = EXCLUDED.updated_at;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS applicants_sync_trigger ON public.applicants;
CREATE TRIGGER applicants_sync_trigger
  AFTER INSERT OR UPDATE OR DELETE ON public.applicants
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.notify_applicant_sync();

-- 4. Admin Role Verification Function
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_profiles
    WHERE id = auth.uid()
      AND role IN ('admin', 'super_admin')
  );
$$;

-- 5. Secure Public View (Enforces Privacy at Database Layer)
-- ----------------------------------------------------------------------------
-- Notice:
--   - phone_number is ALWAYS returned as 'Private'.
--   - passport_number is ONLY returned if show_passport = TRUE.
--   - age is ONLY returned if show_age = TRUE.
--   - Default view owner permissions allow anon/authenticated to SELECT
--     strictly from this safe projection while public.applicants remains locked.

CREATE OR REPLACE VIEW public.public_applicants AS
SELECT
  id,
  full_name,
  CASE WHEN show_age THEN age ELSE NULL END AS age,
  CASE WHEN show_passport THEN passport_number ELSE NULL END AS passport_number,
  'Private'::TEXT AS phone_number,
  location,
  profile_image,
  status,
  show_age,
  show_passport,
  is_demo,
  created_at,
  updated_at
FROM public.applicants;

-- Also provide a clean RPC function returning the same safe projection
CREATE OR REPLACE FUNCTION public.get_public_applicants(status_filter TEXT DEFAULT NULL)
RETURNS TABLE (
  id UUID,
  full_name TEXT,
  age INTEGER,
  passport_number TEXT,
  phone_number TEXT,
  location TEXT,
  profile_image TEXT,
  status TEXT,
  show_age BOOLEAN,
  show_passport BOOLEAN,
  is_demo BOOLEAN,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    a.id,
    a.full_name,
    CASE WHEN a.show_age THEN a.age ELSE NULL END AS age,
    CASE WHEN a.show_passport THEN a.passport_number ELSE NULL END AS passport_number,
    'Private'::TEXT AS phone_number,
    a.location,
    a.profile_image,
    a.status,
    a.show_age,
    a.show_passport,
    a.is_demo,
    a.created_at,
    a.updated_at
  FROM public.applicants a
  WHERE status_filter IS NULL
     OR status_filter = 'all'
     OR a.status = status_filter
  ORDER BY a.created_at DESC;
$$;

-- Grant read access ONLY on the safe view, RPC, and non-PII sync signal
REVOKE ALL ON public.applicants FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.applicants TO authenticated;

GRANT SELECT ON public.public_applicants TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_applicants(TEXT) TO anon, authenticated;
GRANT SELECT ON public.applicant_sync_signals TO anon, authenticated;
GRANT INSERT ON public.contact_inquiries TO anon, authenticated;
GRANT SELECT, DELETE ON public.contact_inquiries TO authenticated;

-- 6. Row Level Security (RLS) Policies
-- ----------------------------------------------------------------------------

ALTER TABLE public.admin_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applicants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applicant_sync_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_inquiries ENABLE ROW LEVEL SECURITY;

-- admin_profiles policies
DROP POLICY IF EXISTS "Admins can read own profile" ON public.admin_profiles;
CREATE POLICY "Admins can read own profile"
  ON public.admin_profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "Super admins can manage admin profiles" ON public.admin_profiles;
CREATE POLICY "Super admins can manage admin profiles"
  ON public.admin_profiles
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.admin_profiles
      WHERE id = auth.uid() AND role = 'super_admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.admin_profiles
      WHERE id = auth.uid() AND role = 'super_admin'
    )
  );

-- applicants policies (strictly admin-only for direct table access)
DROP POLICY IF EXISTS "Admins can view all applicants" ON public.applicants;
CREATE POLICY "Admins can view all applicants"
  ON public.applicants
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can insert applicants" ON public.applicants;
CREATE POLICY "Admins can insert applicants"
  ON public.applicants
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can update applicants" ON public.applicants;
CREATE POLICY "Admins can update applicants"
  ON public.applicants
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can delete applicants" ON public.applicants;
CREATE POLICY "Admins can delete applicants"
  ON public.applicants
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- applicant_sync_signals policies (public read of non-PII heartbeat only)
DROP POLICY IF EXISTS "Public can subscribe to applicant sync signals" ON public.applicant_sync_signals;
CREATE POLICY "Public can subscribe to applicant sync signals"
  ON public.applicant_sync_signals
  FOR SELECT
  TO anon, authenticated
  USING (TRUE);

-- contact_inquiries policies
DROP POLICY IF EXISTS "Public can submit contact inquiries" ON public.contact_inquiries;
CREATE POLICY "Public can submit contact inquiries"
  ON public.contact_inquiries
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    char_length(trim(full_name)) >= 2
    AND position('@' IN email) > 1
    AND char_length(trim(subject)) >= 2
    AND char_length(trim(message)) >= 10
  );

DROP POLICY IF EXISTS "Admins can view contact inquiries" ON public.contact_inquiries;
CREATE POLICY "Admins can view contact inquiries"
  ON public.contact_inquiries
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can delete contact inquiries" ON public.contact_inquiries;
CREATE POLICY "Admins can delete contact inquiries"
  ON public.contact_inquiries
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 7. Storage Bucket & Policies (applicant-images)
-- ----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'applicant-images',
  'applicant-images',
  TRUE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public can view applicant photos" ON storage.objects;
CREATE POLICY "Public can view applicant photos"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'applicant-images');

DROP POLICY IF EXISTS "Admins can upload applicant photos" ON storage.objects;
CREATE POLICY "Admins can upload applicant photos"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'applicant-images' AND public.is_admin());

DROP POLICY IF EXISTS "Admins can update applicant photos" ON storage.objects;
CREATE POLICY "Admins can update applicant photos"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'applicant-images' AND public.is_admin())
  WITH CHECK (bucket_id = 'applicant-images' AND public.is_admin());

DROP POLICY IF EXISTS "Admins can delete applicant photos" ON storage.objects;
CREATE POLICY "Admins can delete applicant photos"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'applicant-images' AND public.is_admin());

-- 8. Realtime Publication
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'applicant_sync_signals'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.applicant_sync_signals;
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'applicants'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.applicants;
    END IF;
  END IF;
END $$;

-- 9. Clearly Labeled Demonstration Records (Optional Seed Data)
-- ----------------------------------------------------------------------------
-- These sample rows are explicitly flagged with is_demo = TRUE so visitors
-- clearly see they are demonstration placeholders until authorized records are added.

INSERT INTO public.applicants (
  full_name, age, passport_number, phone_number, location, status, show_age, show_passport, is_demo
)
SELECT * FROM (
  VALUES
    ('Demo Applicant — Maya Chen', 29, 'DEMO-CA-00142', '+1-555-0101', 'Toronto, Canada', 'confirmed', TRUE, FALSE, TRUE),
    ('Demo Applicant — Liam Tremblay', 34, 'DEMO-CA-00289', '+1-555-0102', 'Montreal, Canada', 'pending', TRUE, FALSE, TRUE),
    ('Demo Applicant — Priya Nair', 31, 'DEMO-CA-00356', '+1-555-0103', 'Vancouver, Canada', 'confirmed', TRUE, TRUE, TRUE),
    ('Demo Applicant — Mateo Alvarez', 27, 'DEMO-CA-00418', '+1-555-0104', 'Calgary, Canada', 'rejected', FALSE, FALSE, TRUE)
) AS v(full_name, age, passport_number, phone_number, location, status, show_age, show_passport, is_demo)
WHERE NOT EXISTS (SELECT 1 FROM public.applicants LIMIT 1);

-- 10. Administrator Setup Instructions
-- ----------------------------------------------------------------------------
-- Step A: Create your admin user in Supabase Dashboard -> Authentication -> Users
-- Step B: Copy the User UUID and run:
--
-- INSERT INTO public.admin_profiles (id, email, role)
-- VALUES ('<AUTH_USER_UUID>', 'admin@example.com', 'super_admin')
-- ON CONFLICT (id) DO UPDATE SET role = 'super_admin';
