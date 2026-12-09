-- ─── Sprint 22: DDL + RLS for LoadFlow Studio — Visual Workflow Automation ─
-- Additive & idempotent. Safe to run repeatedly via scripts/migrate-sprint22.ts.
-- Never drops tables, truncates data, or modifies existing operational rows.

-- 1. Create Sprint 22 workflow automation enums safely
DO $$ BEGIN
  CREATE TYPE public.automation_status AS ENUM (
    'DRAFT',
    'ACTIVE',
    'PAUSED',
    'ARCHIVED'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.automation_trigger_type AS ENUM (
    'CSV_IMPORT_COMPLETED',
    'DELIVERY_OUTCOME_RECORDED',
    'LOAD_PLAN_CREATED',
    'LOAD_DISPATCHED',
    'LOAD_RECONCILED'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.automation_event_status AS ENUM (
    'PENDING',
    'PROCESSING',
    'PROCESSED',
    'FAILED'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.automation_execution_status AS ENUM (
    'QUEUED',
    'RUNNING',
    'SUCCEEDED',
    'SKIPPED',
    'FAILED',
    'CANCELLED'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.automation_action_run_status AS ENUM (
    'PENDING',
    'SUCCEEDED',
    'FAILED',
    'SKIPPED'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 2. Create automations metadata table
CREATE TABLE IF NOT EXISTS public.automations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  trigger_type public.automation_trigger_type NOT NULL,
  status public.automation_status NOT NULL DEFAULT 'DRAFT',
  template_key TEXT,
  active_revision_id UUID,
  draft_revision_id UUID,
  activated_at TIMESTAMPTZ,
  paused_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  last_executed_at TIMESTAMPTZ,
  last_execution_status public.automation_execution_status,
  created_by_user_id UUID,
  updated_by_user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS automations_company_status_trigger_idx
  ON public.automations (company_id, status, trigger_type);

CREATE INDEX IF NOT EXISTS automations_company_updated_idx
  ON public.automations (company_id, updated_at);

-- 3. Create automation_revisions table
CREATE TABLE IF NOT EXISTS public.automation_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  automation_id UUID NOT NULL REFERENCES public.automations(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  schema_version INTEGER NOT NULL DEFAULT 1,
  trigger_type public.automation_trigger_type NOT NULL,
  definition JSONB NOT NULL,
  human_summary TEXT NOT NULL,
  is_published BOOLEAN NOT NULL DEFAULT false,
  published_at TIMESTAMPTZ,
  created_by_user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT automation_revisions_automation_version_key UNIQUE (automation_id, version_number)
);

CREATE INDEX IF NOT EXISTS automation_revisions_company_automation_idx
  ON public.automation_revisions (company_id, automation_id);

-- 4. Create automation_events transactional outbox table
CREATE TABLE IF NOT EXISTS public.automation_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  event_type public.automation_trigger_type NOT NULL,
  schema_version INTEGER NOT NULL DEFAULT 1,
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  dedupe_key TEXT NOT NULL,
  origin TEXT NOT NULL DEFAULT 'USER',
  actor_user_id UUID,
  actor_label TEXT,
  correlation_id TEXT,
  causation_id TEXT,
  payload JSONB NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status public.automation_event_status NOT NULL DEFAULT 'PENDING',
  claimed_by TEXT,
  claimed_at TIMESTAMPTZ,
  lease_expires_at TIMESTAMPTZ,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  processed_at TIMESTAMPTZ,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT automation_events_company_dedupe_key UNIQUE (company_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS automation_events_status_lease_occurred_idx
  ON public.automation_events (status, lease_expires_at, occurred_at);

CREATE INDEX IF NOT EXISTS automation_events_company_type_occurred_idx
  ON public.automation_events (company_id, event_type, occurred_at);

-- 5. Create automation_executions table
CREATE TABLE IF NOT EXISTS public.automation_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  automation_id UUID NOT NULL REFERENCES public.automations(id) ON DELETE CASCADE,
  revision_id UUID NOT NULL REFERENCES public.automation_revisions(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES public.automation_events(id) ON DELETE CASCADE,
  trigger_type public.automation_trigger_type NOT NULL,
  status public.automation_execution_status NOT NULL DEFAULT 'QUEUED',
  human_summary TEXT NOT NULL,
  condition_results JSONB,
  output_summary TEXT,
  error_message TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  max_retries INTEGER NOT NULL DEFAULT 3,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  claimed_by TEXT,
  lease_expires_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT automation_executions_company_automation_event_key UNIQUE (company_id, automation_id, event_id)
);

CREATE INDEX IF NOT EXISTS automation_executions_status_retry_lease_idx
  ON public.automation_executions (status, next_retry_at, lease_expires_at);

CREATE INDEX IF NOT EXISTS automation_executions_company_automation_created_idx
  ON public.automation_executions (company_id, automation_id, created_at);

CREATE INDEX IF NOT EXISTS automation_executions_company_created_idx
  ON public.automation_executions (company_id, created_at);

-- 6. Create automation_action_executions table
CREATE TABLE IF NOT EXISTS public.automation_action_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  execution_id UUID NOT NULL REFERENCES public.automation_executions(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  action_type TEXT NOT NULL,
  status public.automation_action_run_status NOT NULL DEFAULT 'PENDING',
  summary TEXT,
  output_type TEXT,
  output_payload JSONB,
  target_href TEXT,
  error_message TEXT,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT automation_action_executions_execution_step_key UNIQUE (execution_id, step_id)
);

CREATE INDEX IF NOT EXISTS automation_action_executions_company_execution_sort_idx
  ON public.automation_action_executions (company_id, execution_id, sort_order);

-- 7. Defense-in-depth RLS matching existing LoadFlow tenant isolation policies
ALTER TABLE public.automations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_action_executions ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.automations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.automation_revisions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.automation_events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.automation_executions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.automation_action_executions TO authenticated;

DROP POLICY IF EXISTS "tenant_isolation" ON public.automations;
CREATE POLICY "tenant_isolation"
  ON public.automations FOR ALL
  TO authenticated
  USING (company_id = public.get_user_company_id())
  WITH CHECK (company_id = public.get_user_company_id());

DROP POLICY IF EXISTS "tenant_isolation" ON public.automation_revisions;
CREATE POLICY "tenant_isolation"
  ON public.automation_revisions FOR ALL
  TO authenticated
  USING (company_id = public.get_user_company_id())
  WITH CHECK (company_id = public.get_user_company_id());

DROP POLICY IF EXISTS "tenant_isolation" ON public.automation_events;
CREATE POLICY "tenant_isolation"
  ON public.automation_events FOR ALL
  TO authenticated
  USING (company_id = public.get_user_company_id())
  WITH CHECK (company_id = public.get_user_company_id());

DROP POLICY IF EXISTS "tenant_isolation" ON public.automation_executions;
CREATE POLICY "tenant_isolation"
  ON public.automation_executions FOR ALL
  TO authenticated
  USING (company_id = public.get_user_company_id())
  WITH CHECK (company_id = public.get_user_company_id());

DROP POLICY IF EXISTS "tenant_isolation" ON public.automation_action_executions;
CREATE POLICY "tenant_isolation"
  ON public.automation_action_executions FOR ALL
  TO authenticated
  USING (company_id = public.get_user_company_id())
  WITH CHECK (company_id = public.get_user_company_id());
