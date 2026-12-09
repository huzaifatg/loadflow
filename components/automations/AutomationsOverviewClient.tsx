'use client';

import React, { useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Copy,
  FlaskConical,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Workflow,
  AlertTriangle,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ContextualHelp } from '@/components/ui/ContextualHelp';
import { PageHeader } from '@/components/ui/PageHeader';
import {
  ExecutionHistoryPanel,
  type AutomationExecutionRecord,
} from './ExecutionHistoryPanel';
import {
  createDemoWorkflowFromTemplate,
  duplicateDemoWorkflow,
  loadDemoAutomations,
  removeDemoAutomation,
  resetDemoAutomations,
  upsertDemoAutomation,
  type DemoLocalAutomation,
} from './demo-local';
import { generateHumanSummary } from '@/lib/automations/summary';
import { TRIGGER_REGISTRY } from '@/lib/automations/registry';
import type {
  AutomationStatus,
  AutomationTemplateSpec,
  TriggerType,
  WorkflowDefinitionV1,
} from '@/lib/automations/types';

export interface AutomationOverviewItem {
  id: string;
  name: string;
  description: string | null;
  triggerType: TriggerType;
  status: AutomationStatus;
  templateKey: string | null;
  humanSummary: string;
  hasUnpublishedChanges: boolean;
  executionsCount: number;
  updatedAt: string;
  definition?: WorkflowDefinitionV1;
}

interface AutomationsOverviewClientProps {
  initialAutomations: AutomationOverviewItem[];
  initialExecutions: AutomationExecutionRecord[];
  templates: readonly AutomationTemplateSpec[];
  canManage: boolean;
  isDemo: boolean;
  schemaPending?: boolean;
}

function statusTone(status: AutomationStatus): 'success' | 'warning' | 'neutral' {
  if (status === 'ACTIVE') return 'success';
  if (status === 'PAUSED') return 'warning';
  return 'neutral';
}

function mapDemoToOverview(items: DemoLocalAutomation[]): AutomationOverviewItem[] {
  return items.map((d) => ({
    id: d.id,
    name: d.name,
    description: d.description,
    triggerType: d.definition.trigger.type,
    status: d.status,
    templateKey: d.templateKey,
    humanSummary: d.humanSummary,
    hasUnpublishedChanges: false,
    executionsCount: 0,
    updatedAt: d.updatedAt,
    definition: d.definition,
  }));
}

const noopSubscribe = () => () => {};

export function AutomationsOverviewClient({
  initialAutomations,
  initialExecutions,
  templates,
  canManage,
  isDemo,
  schemaPending = false,
}: AutomationsOverviewClientProps) {
  const router = useRouter();
  const isHydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );
  const [serverAutomations, setServerAutomations] = useState<AutomationOverviewItem[]>(initialAutomations);
  const [demoOverride, setDemoOverride] = useState<AutomationOverviewItem[] | null>(null);
  const [executions, setExecutions] = useState<AutomationExecutionRecord[]>(initialExecutions);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'DRAFT' | 'PAUSED'>('ALL');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creatingTemplateKey, setCreatingTemplateKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const automations = useMemo(() => {
    if (!isDemo) return serverAutomations;
    if (demoOverride) return demoOverride;
    if (!isHydrated) return serverAutomations;
    return mapDemoToOverview(loadDemoAutomations());
  }, [isDemo, serverAutomations, demoOverride, isHydrated]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return automations.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.humanSummary.toLowerCase().includes(q) ||
        (a.description ?? '').toLowerCase().includes(q)
      );
    });
  }, [automations, search, statusFilter]);

  const activeCount = useMemo(
    () => automations.filter((a) => a.status === 'ACTIVE').length,
    [automations]
  );

  async function refreshWorkspace() {
    if (isDemo || schemaPending) return;
    try {
      const [aRes, eRes] = await Promise.all([
        fetch('/api/automations'),
        fetch('/api/automations/executions?take=25'),
      ]);
      if (aRes.ok) {
        const aJson = await aRes.json();
        setServerAutomations(
          (aJson.automations ?? []).map((a: Record<string, unknown>) => ({
            id: String(a.id),
            name: String(a.name),
            description: (a.description as string | null) ?? null,
            triggerType: a.triggerType as TriggerType,
            status: a.status as AutomationStatus,
            templateKey: (a.templateKey as string | null) ?? null,
            humanSummary: String(a.humanSummary ?? ''),
            hasUnpublishedChanges: Boolean(a.hasUnpublishedChanges),
            executionsCount: Number((a._count as { executions?: number } | undefined)?.executions ?? 0),
            updatedAt: String(a.updatedAt ?? new Date().toISOString()),
          }))
        );
      }
      if (eRes.ok) {
        const eJson = await eRes.json();
        setExecutions(eJson.executions ?? []);
      }
    } catch {
      // Ignore refresh network blip
    }
  }

  async function handleUseTemplate(tpl: AutomationTemplateSpec) {
    if (isDemo) {
      const created = createDemoWorkflowFromTemplate(tpl);
      router.push(`/automations/${created.id}`);
      return;
    }

    if (!canManage || schemaPending) {
      router.push(`/automations/new?template=${encodeURIComponent(tpl.key)}`);
      return;
    }

    setCreatingTemplateKey(tpl.key);
    setNotice(null);
    try {
      const res = await fetch('/api/automations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: tpl.name,
          description: tpl.description,
          templateKey: tpl.key,
          definition: tpl.definition,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice(json.error?.message || json.error || 'Could not create automation from template.');
        return;
      }
      router.push(`/automations/${json.automation.id}`);
    } catch {
      setNotice('Network error while creating automation from template.');
    } finally {
      setCreatingTemplateKey(null);
    }
  }

  async function handleToggle(item: AutomationOverviewItem) {
    const nextAction = item.status === 'ACTIVE' ? 'pause' : 'activate';
    if (isDemo && item.definition) {
      const updated = upsertDemoAutomation({
        id: item.id,
        name: item.name,
        description: item.description,
        status: nextAction === 'activate' ? 'ACTIVE' : 'PAUSED',
        templateKey: item.templateKey,
        definition: item.definition,
        humanSummary: item.humanSummary,
        updatedAt: new Date().toISOString(),
      });
      setDemoOverride(mapDemoToOverview(updated));
      return;
    }

    if (!canManage) return;
    setBusyId(item.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/automations/${item.id}/${nextAction}`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) {
        setNotice(json.error?.message || json.error || `Could not ${nextAction} workflow.`);
        return;
      }
      await refreshWorkspace();
    } catch {
      setNotice('Network error updating automation status.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDuplicate(item: AutomationOverviewItem) {
    if (isDemo && item.definition) {
      const updated = duplicateDemoWorkflow({
        id: item.id,
        name: item.name,
        description: item.description,
        status: item.status === 'ARCHIVED' ? 'DRAFT' : item.status,
        templateKey: item.templateKey,
        definition: item.definition,
        humanSummary: item.humanSummary,
        updatedAt: item.updatedAt,
      });
      setDemoOverride(mapDemoToOverview(updated));
      return;
    }

    if (!canManage) return;
    setBusyId(item.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/automations/${item.id}/duplicate`, { method: 'POST' });
      if (!res.ok) {
        const json = await res.json();
        setNotice(json.error?.message || json.error || 'Could not duplicate automation.');
        return;
      }
      await refreshWorkspace();
    } catch {
      setNotice('Network error duplicating automation.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(item: AutomationOverviewItem) {
    if (isDemo) {
      const updated = removeDemoAutomation(item.id);
      setDemoOverride(mapDemoToOverview(updated));
      return;
    }

    if (!canManage) return;
    const confirmed = window.confirm(
      item.executionsCount > 0
        ? `Archive "${item.name}"? Existing execution logs remain preserved for auditability.`
        : `Delete draft automation "${item.name}"?`
    );
    if (!confirmed) return;

    setBusyId(item.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/automations/${item.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const json = await res.json();
        setNotice(json.error?.message || json.error || 'Could not remove automation.');
        return;
      }
      await refreshWorkspace();
    } catch {
      setNotice('Network error deleting automation.');
    } finally {
      setBusyId(null);
    }
  }

  function handleResetDemo() {
    const fresh = resetDemoAutomations();
    setDemoOverride(mapDemoToOverview(fresh));
    setNotice('Demo workflows restored to default templates.');
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="LoadFlow Studio"
        title="Workflow Automations"
        description="Connect operational triggers, workspace checks, and safe reviewable actions using WHEN → IF → THEN workflows."
        meta={<ContextualHelp topic="automation-studio" variant="link" label="How does Studio work?" />}
      >
        {(canManage || isDemo) && (
          <ButtonLink href="/automations/new" variant="primary" size="sm">
            <Plus className="h-4 w-4" />
            New Automation
          </ButtonLink>
        )}
      </PageHeader>

      {schemaPending && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">Automation persistence migration pending database sync</p>
            <p className="mt-0.5 text-[11px]">
              You can still explore workflow templates and run dry-run simulations safely. Persistent workspace saving and background runs unlock once the Sprint 22 SQL migration is applied.
            </p>
          </div>
        </div>
      )}

      {isDemo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold">
                Interactive Demo Sandbox — Customize &amp; simulate safely
              </p>
              <p className="mt-0.5 text-[11px] text-amber-900">
                Sample workflows below are stored locally in your browser session. Open any rule to customize steps and run real-time dry-run tests against LoadFlow&apos;s demo data.
              </p>
            </div>
          </div>
          <Button variant="secondary" size="xs" onClick={handleResetDemo}>
            <RefreshCw className="h-3 w-3" />
            Reset Demo Rules
          </Button>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900 flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-[11px] font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card padding="sm" className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-gray-500">Active Workflows</p>
            <p className="mt-1 text-2xl font-bold text-gray-900 tabular-nums">{activeCount}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <Play className="h-4 w-4" />
          </div>
        </Card>
        <Card padding="sm" className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-gray-500">Configured Rules</p>
            <p className="mt-1 text-2xl font-bold text-gray-900 tabular-nums">{automations.length}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
            <Workflow className="h-4 w-4" />
          </div>
        </Card>
        <Card padding="sm" className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-gray-500">Recent Executions</p>
            <p className="mt-1 text-2xl font-bold text-gray-900 tabular-nums">{executions.length}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-100 text-gray-700">
            <Sparkles className="h-4 w-4" />
          </div>
        </Card>
      </div>

      {/* Validated Workflow Templates Gallery */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-gray-900">Ready-to-Use Operational Templates</h2>
            <p className="text-xs text-gray-500">
              Start with a proven WHEN → IF → THEN pattern and tailor thresholds to match your fleet.
            </p>
          </div>
          <Link
            href="/guide#automations"
            className="text-xs font-semibold text-primary-600 hover:text-primary-700"
          >
            Guide &amp; Safeguards →
          </Link>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {templates.map((tpl) => {
            const trig = TRIGGER_REGISTRY[tpl.definition.trigger.type];
            return (
              <Card key={tpl.key} padding="sm" hoverable className="flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-gray-900">{tpl.name}</span>
                    <Badge tone="info" size="sm">
                      {tpl.category}
                    </Badge>
                  </div>
                  <p className="text-xs text-gray-600">{tpl.tagline}</p>
                  <p className="rounded-lg border border-gray-100 bg-gray-50 px-2.5 py-2 text-[11px] text-gray-700 leading-relaxed">
                    {generateHumanSummary(tpl.definition)}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] font-medium text-gray-500">
                    Trigger: {trig.shortLabel}
                  </span>
                  <Button
                    variant="secondary"
                    size="xs"
                    loading={creatingTemplateKey === tpl.key}
                    onClick={() => handleUseTemplate(tpl)}
                  >
                    {canManage || isDemo ? 'Use Template' : 'Preview Template'}
                    <ArrowRight className="h-3 w-3" />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Workspace Automations List */}
      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'ACTIVE', 'DRAFT', 'PAUSED'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  statusFilter === tab
                    ? 'bg-gray-900 text-white'
                    : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search automations..."
              className="w-full rounded-lg border border-gray-200 bg-white pl-8 pr-3 py-1.5 text-xs text-gray-900 focus:border-primary-400 focus:outline-none"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <Card padding="lg" className="text-center">
            <Workflow className="mx-auto h-7 w-7 text-gray-400" />
            <p className="mt-2 text-sm font-semibold text-gray-900">
              No automations match the current filter
            </p>
            <p className="mt-1 text-xs text-gray-500">
              Use one of the templates above or build a custom workflow in LoadFlow Studio.
            </p>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((item) => {
              const trig = TRIGGER_REGISTRY[item.triggerType];
              return (
                <Card key={item.id} padding="sm" hoverable className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/automations/${item.id}`}
                        className="text-sm font-bold text-gray-900 hover:text-primary-600 truncate"
                      >
                        {item.name}
                      </Link>
                      <Badge tone={statusTone(item.status)} dot size="sm">
                        {item.status}
                      </Badge>
                      {item.hasUnpublishedChanges && (
                        <Badge tone="info" size="sm">
                          Unpublished edits
                        </Badge>
                      )}
                      <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600">
                        {trig?.shortLabel ?? item.triggerType}
                      </span>
                    </div>
                    <p className="text-xs text-gray-600 leading-relaxed">{item.humanSummary}</p>
                    {!isDemo && (
                      <p className="text-[11px] text-gray-400">
                        {item.executionsCount} execution run(s) recorded
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <ButtonLink href={`/automations/${item.id}`} variant="secondary" size="xs">
                      {canManage || isDemo ? 'Edit Studio' : 'Inspect'}
                    </ButtonLink>

                    {(canManage || isDemo) && (
                      <>
                        <Button
                          variant="secondary"
                          size="xs"
                          loading={busyId === item.id}
                          onClick={() => handleToggle(item)}
                        >
                          {item.status === 'ACTIVE' ? (
                            <>
                              <Pause className="h-3 w-3" />
                              Pause
                            </>
                          ) : (
                            <>
                              <Play className="h-3 w-3" />
                              Activate
                            </>
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          disabled={busyId === item.id}
                          onClick={() => handleDuplicate(item)}
                          title="Duplicate workflow"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          disabled={busyId === item.id}
                          onClick={() => handleDelete(item)}
                          title="Archive or delete workflow"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-gray-500 hover:text-rose-600" />
                        </Button>
                      </>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Workspace Execution Logs */}
      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-bold text-gray-900">Workspace Execution History</h2>
          <p className="text-xs text-gray-500">
            Inspect runs, condition evaluations, and produced proposals or summaries across your workspace.
          </p>
        </div>
        <Card padding="md">
          <ExecutionHistoryPanel
            executions={executions}
            canManage={canManage}
            isDemo={isDemo}
            onRefresh={refreshWorkspace}
            showAutomationName
          />
        </Card>
      </section>
    </div>
  );
}
