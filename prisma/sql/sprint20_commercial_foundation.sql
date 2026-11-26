-- ─── Sprint 20: DDL + RLS for Commercial Foundation, Access & Demo Isolation ─
-- Additive & idempotent. Safe to run repeatedly over pooled or direct connections.
-- Does NOT drop tables or modify existing tenant records.

-- 1. Enums
DO $$ BEGIN
  CREATE TYPE subscription_status AS ENUM (
    'PILOT',
    'TRIALING',
    'ACTIVE',
    'PAST_DUE',
    'SUSPENDED',
    'CANCELED'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE access_request_status AS ENUM (
    'PENDING',
    'REVIEWED',
    'APPROVED',
    'REJECTED'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE invitation_status AS ENUM (
    'PENDING',
    'ACCEPTED',
    'REVOKED',
    'EXPIRED'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 2. Extend public.companies for demo marking & subscription readiness
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS subscription_status subscription_status NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS billing_email TEXT,
  ADD COLUMN IF NOT EXISTS billing_owner_user_id UUID,
  ADD COLUMN IF NOT EXISTS subscription_updated_at TIMESTAMPTZ;

-- 3. Access requests table (server-only access, no direct client RLS policies)
CREATE TABLE IF NOT EXISTS public.access_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  business_email TEXT NOT NULL,
  company_name TEXT NOT NULL,
  job_role TEXT NOT NULL,
  fleet_size TEXT NOT NULL,
  planning_method TEXT NOT NULL,
  message TEXT,
  status access_request_status NOT NULL DEFAULT 'PENDING',
  review_notes TEXT,
  reviewed_at TIMESTAMPTZ,
  reviewed_by_user_id UUID,
  reviewed_by_email TEXT,
  provisioned_company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS access_requests_status_created_idx
  ON public.access_requests (status, created_at);
CREATE INDEX IF NOT EXISTS access_requests_business_email_idx
  ON public.access_requests (business_email);

-- Enable RLS with NO grants/policies for anon or authenticated so PostgREST
-- callers cannot read or mutate lead records directly.
ALTER TABLE public.access_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.access_requests FROM anon, authenticated;

-- 4. Company invitations table
CREATE TABLE IF NOT EXISTS public.company_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role role NOT NULL DEFAULT 'MEMBER',
  token_hash TEXT NOT NULL UNIQUE,
  token_preview TEXT NOT NULL,
  status invitation_status NOT NULL DEFAULT 'PENDING',
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  accepted_by_user_id UUID,
  revoked_at TIMESTAMPTZ,
  invited_by_user_id UUID,
  invited_by_email TEXT,
  access_request_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS company_invitations_company_status_idx
  ON public.company_invitations (company_id, status);
CREATE INDEX IF NOT EXISTS company_invitations_email_status_idx
  ON public.company_invitations (email, status);
CREATE INDEX IF NOT EXISTS company_invitations_company_email_idx
  ON public.company_invitations (company_id, email);

ALTER TABLE public.company_invitations ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_invitations TO authenticated;

DROP POLICY IF EXISTS "tenant_isolation" ON public.company_invitations;
CREATE POLICY "tenant_isolation"
  ON public.company_invitations FOR ALL
  TO authenticated
  USING (company_id = public.get_user_company_id())
  WITH CHECK (company_id = public.get_user_company_id());
