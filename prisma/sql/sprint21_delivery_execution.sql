-- ─── Sprint 21: DDL + RLS for Delivery Execution, Reconciliation & Recovery ─
-- Additive & idempotent. Safe to run repeatedly via scripts/migrate-sprint21.ts.
-- Never drops tables, truncates data, or fabricates historical attempt rows.

-- 1. Extend existing enums (top-level statements; cannot run inside DO $$ / tx blocks)
ALTER TYPE public.delivery_status ADD VALUE IF NOT EXISTS 'FAILED';
ALTER TYPE public.delivery_status ADD VALUE IF NOT EXISTS 'RETURNED';

ALTER TYPE public.tracking_event_type ADD VALUE IF NOT EXISTS 'DELIVERY_ATTEMPT_FAILED';
ALTER TYPE public.tracking_event_type ADD VALUE IF NOT EXISTS 'DELIVERY_RETURNED';
ALTER TYPE public.tracking_event_type ADD VALUE IF NOT EXISTS 'DELIVERY_REOPENED';

-- 2. Create Sprint 21 execution outcome & reason enums
DO $$ BEGIN
  CREATE TYPE public.delivery_execution_outcome AS ENUM (
    'DELIVERED',
    'FAILED_ATTEMPT',
    'RETURNED',
    'NOT_ATTEMPTED'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.delivery_failure_reason AS ENUM (
    'RECIPIENT_UNAVAILABLE',
    'BUSINESS_CLOSED',
    'INCORRECT_ADDRESS',
    'DELIVERY_REFUSED',
    'DAMAGED_GOODS',
    'VEHICLE_OR_OPERATIONAL_ISSUE',
    'INSUFFICIENT_TIME',
    'OTHER'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 3. Extend public.load_plans with additive nullable dispatch & reconciliation metadata
ALTER TABLE public.load_plans
  ADD COLUMN IF NOT EXISTS dispatched_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reconciled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reconciled_by_user_id UUID,
  ADD COLUMN IF NOT EXISTS reconciliation_summary JSONB;

-- 4. Create delivery_execution_attempts table
CREATE TABLE IF NOT EXISTS public.delivery_execution_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  delivery_id UUID NOT NULL REFERENCES public.deliveries(id) ON DELETE CASCADE,
  load_plan_id UUID NOT NULL REFERENCES public.load_plans(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL,
  outcome public.delivery_execution_outcome NOT NULL,
  reason_code public.delivery_failure_reason,
  reason_detail TEXT,
  notes TEXT,
  occurred_at TIMESTAMPTZ,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  recorded_by_user_id UUID,
  recorded_by_label TEXT,
  correction_history JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT delivery_execution_attempts_load_plan_id_delivery_id_key UNIQUE (load_plan_id, delivery_id)
);

CREATE INDEX IF NOT EXISTS delivery_execution_attempts_company_delivery_attempt_idx
  ON public.delivery_execution_attempts (company_id, delivery_id, attempt_number);

CREATE INDEX IF NOT EXISTS delivery_execution_attempts_company_load_plan_idx
  ON public.delivery_execution_attempts (company_id, load_plan_id);

CREATE INDEX IF NOT EXISTS delivery_execution_attempts_company_outcome_recorded_idx
  ON public.delivery_execution_attempts (company_id, outcome, recorded_at);

-- 5. Enable RLS & tenant isolation policy matching existing operational tables
ALTER TABLE public.delivery_execution_attempts ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.delivery_execution_attempts TO authenticated;

DROP POLICY IF EXISTS "tenant_isolation" ON public.delivery_execution_attempts;
CREATE POLICY "tenant_isolation"
  ON public.delivery_execution_attempts FOR ALL
  TO authenticated
  USING (company_id = public.get_user_company_id())
  WITH CHECK (company_id = public.get_user_company_id());
