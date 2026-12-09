'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  FlaskConical,
  GripVertical,
  Info,
  Pause,
  Play,
  Plus,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  Workflow,
  Zap,
  Filter,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ContextualHelp } from '@/components/ui/ContextualHelp';
import { ActionOutputCard } from './ActionOutputCard';
import {
  ExecutionHistoryPanel,
  type AutomationExecutionRecord,
} from './ExecutionHistoryPanel';
import { upsertDemoAutomation } from './demo-local';
import { AUTOMATION_LIMITS } from '@/lib/automations/limits';
import {
  ACTION_REGISTRY,
  CONDITION_REGISTRY,
  OPERATOR_REGISTRY,
  TRIGGER_REGISTRY,
  getCompatibleActions,
  getCompatibleConditions,
} from '@/lib/automations/registry';
import { generateHumanSummary } from '@/lib/automations/summary';
import { validateWorkflowDefinition } from '@/lib/automations/validation';
import type {
  ActionType,
  AutomationStatus,
  ConditionField,
  ConditionOperator,
  SimulationResult,
  TriggerType,
  WorkflowActionNode,
  WorkflowConditionNode,
  WorkflowDefinitionV1,
} from '@/lib/automations/types';

export interface SerializedAutomationForBuilder {
  id?: string;
  name: string;
  description: string | null;
  status: AutomationStatus;
  templateKey?: string | null;
  activeRevisionId?: string | null;
  draftRevisionId?: string | null;
  hasUnpublishedChanges?: boolean;
  definition: WorkflowDefinitionV1;
  executions?: AutomationExecutionRecord[];
}

interface WorkflowBuilderClientProps {
  mode: 'create' | 'edit' | 'demo';
  initialAutomation: SerializedAutomationForBuilder;
  canManage: boolean;
  isDemo: boolean;
}

type SelectedNode =
  | { kind: 'trigger' }
  | { kind: 'condition'; id: string }
  | { kind: 'action'; id: string };

function nextNodeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36).slice(-5)}-${Math.random().toString(36).slice(2, 6)}`;
}

function getStatusBadgeTone(status: AutomationStatus): 'success' | 'neutral' | 'warning' | 'info' {
  switch (status) {
    case 'ACTIVE':
      return 'success';
    case 'PAUSED':
      return 'warning';
    default:
      return 'neutral';
  }
}

export function WorkflowBuilderClient({
  mode,
  initialAutomation,
  canManage,
  isDemo,
}: WorkflowBuilderClientProps) {
  const router = useRouter();
  const [automationId, setAutomationId] = useState<string | undefined>(initialAutomation.id);
  const [name, setName] = useState(initialAutomation.name);
  const [description, setDescription] = useState(initialAutomation.description ?? '');
  const [status, setStatus] = useState<AutomationStatus>(initialAutomation.status);
  const [hasUnpublishedChanges, setHasUnpublishedChanges] = useState(
    Boolean(initialAutomation.hasUnpublishedChanges)
  );
  const [definition, setDefinition] = useState<WorkflowDefinitionV1>(initialAutomation.definition);
  const [executions, setExecutions] = useState<AutomationExecutionRecord[]>(
    initialAutomation.executions ?? []
  );

  // Dirty state tracking against last saved baseline
  const [savedSnapshot, setSavedSnapshot] = useState(() =>
    JSON.stringify({
      name: initialAutomation.name,
      description: initialAutomation.description ?? '',
      definition: initialAutomation.definition,
    })
  );
  const currentSnapshot = JSON.stringify({ name, description, definition });
  const isDirty = currentSnapshot !== savedSnapshot;

  // UI Selection & Tabs
  const [mainTab, setMainTab] = useState<'builder' | 'history'>('builder');
  const [rightPaneTab, setRightPaneTab] = useState<'inspector' | 'test'>('inspector');
  const [selectedNode, setSelectedNode] = useState<SelectedNode>({ kind: 'trigger' });
  const [draggedActionId, setDraggedActionId] = useState<string | null>(null);
  const [pendingTriggerChange, setPendingTriggerChange] = useState<{
    nextTrigger: TriggerType;
    removedConditions: number;
    removedActions: number;
  } | null>(null);

  // Mutation feedback
  const [saving, setSaving] = useState(false);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(
    null
  );

  // Dry-run test panel state
  const [testMode, setTestMode] = useState<'sample' | 'workspace'>('sample');
  const [simulating, setSimulating] = useState(false);
  const [simulationResult, setSimulationResult] = useState<SimulationResult | null>(null);
  const [sampleOutcome, setSampleOutcome] = useState<string>('FAILED_ATTEMPT');
  const [sampleUtilizationPct, setSampleUtilizationPct] = useState<string>('42');
  const [sampleEligibleCount, setSampleEligibleCount] = useState<string>('6');
  const [sampleUnsuccessfulCount, setSampleUnsuccessfulCount] = useState<string>('2');

  const canEditStructure = isDemo || canManage;

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const validation = useMemo(() => validateWorkflowDefinition(definition), [definition]);
  const humanSummary = useMemo(() => generateHumanSummary(definition), [definition]);
  const triggerMeta = TRIGGER_REGISTRY[definition.trigger.type];
  const compatibleConditions = useMemo(
    () => getCompatibleConditions(definition.trigger.type),
    [definition.trigger.type]
  );
  const compatibleActions = useMemo(
    () => getCompatibleActions(definition.trigger.type),
    [definition.trigger.type]
  );

  const issueByNodeId = useMemo(() => {
    const map = new Map<string, string>();
    for (const issue of validation.issues) {
      if (issue.nodeId && !map.has(issue.nodeId)) {
        map.set(issue.nodeId, issue.message);
      }
    }
    return map;
  }, [validation.issues]);

  function applyTriggerChange(nextTrigger: TriggerType, force = false) {
    if (nextTrigger === definition.trigger.type) return;
    const allowedConds = new Set(TRIGGER_REGISTRY[nextTrigger].compatibleConditions);
    const allowedActs = new Set(TRIGGER_REGISTRY[nextTrigger].compatibleActions);
    const compatibleCondList = definition.conditions.filter((c) => allowedConds.has(c.field));
    const compatibleActList = definition.actions.filter((a) => allowedActs.has(a.type));
    const removedConditions = definition.conditions.length - compatibleCondList.length;
    const removedActions = definition.actions.length - compatibleActList.length;

    if (!force && (removedConditions > 0 || removedActions > 0)) {
      setPendingTriggerChange({ nextTrigger, removedConditions, removedActions });
      return;
    }

    const fallbackActionType = TRIGGER_REGISTRY[nextTrigger].compatibleActions[0];
    const nextActions: WorkflowActionNode[] =
      compatibleActList.length > 0
        ? compatibleActList
        : [
            {
              id: nextNodeId('act'),
              type: fallbackActionType,
              label: ACTION_REGISTRY[fallbackActionType].shortLabel,
              config: {},
            },
          ];

    setDefinition({
      schemaVersion: 1,
      trigger: { type: nextTrigger },
      conditions: compatibleCondList,
      actions: nextActions,
    });
    setPendingTriggerChange(null);
    setSelectedNode({ kind: 'trigger' });
    setSimulationResult(null);
  }

  function addCondition() {
    if (!canEditStructure) return;
    if (definition.conditions.length >= AUTOMATION_LIMITS.MAX_CONDITIONS_PER_WORKFLOW) return;
    const firstMeta = compatibleConditions[0];
    if (!firstMeta) return;

    const newCond: WorkflowConditionNode = {
      id: nextNodeId('cond'),
      field: firstMeta.field,
      operator: firstMeta.defaultOperator,
      value: firstMeta.defaultValue,
    };
    setDefinition((prev) => ({
      ...prev,
      conditions: [...prev.conditions, newCond],
    }));
    setSelectedNode({ kind: 'condition', id: newCond.id });
    setRightPaneTab('inspector');
    setSimulationResult(null);
  }

  function updateCondition(id: string, patch: Partial<WorkflowConditionNode>) {
    if (!canEditStructure) return;
    setDefinition((prev) => ({
      ...prev,
      conditions: prev.conditions.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
    setSimulationResult(null);
  }

  function removeCondition(id: string) {
    if (!canEditStructure) return;
    setDefinition((prev) => ({
      ...prev,
      conditions: prev.conditions.filter((c) => c.id !== id),
    }));
    if (selectedNode.kind === 'condition' && selectedNode.id === id) {
      setSelectedNode({ kind: 'trigger' });
    }
    setSimulationResult(null);
  }

  function moveCondition(index: number, direction: -1 | 1) {
    if (!canEditStructure) return;
    const target = index + direction;
    if (target < 0 || target >= definition.conditions.length) return;
    setDefinition((prev) => {
      const next = [...prev.conditions];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return { ...prev, conditions: next };
    });
  }

  function addAction() {
    if (!canEditStructure) return;
    if (definition.actions.length >= AUTOMATION_LIMITS.MAX_ACTIONS_PER_WORKFLOW) return;
    const firstMeta = compatibleActions[0];
    if (!firstMeta) return;

    const newAction: WorkflowActionNode = {
      id: nextNodeId('act'),
      type: firstMeta.type,
      label: firstMeta.shortLabel,
      config: {},
    };
    setDefinition((prev) => ({
      ...prev,
      actions: [...prev.actions, newAction],
    }));
    setSelectedNode({ kind: 'action', id: newAction.id });
    setRightPaneTab('inspector');
    setSimulationResult(null);
  }

  function updateAction(id: string, patch: Partial<WorkflowActionNode>) {
    if (!canEditStructure) return;
    setDefinition((prev) => ({
      ...prev,
      actions: prev.actions.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    }));
    setSimulationResult(null);
  }

  function removeAction(id: string) {
    if (!canEditStructure || definition.actions.length <= 1) return;
    setDefinition((prev) => ({
      ...prev,
      actions: prev.actions.filter((a) => a.id !== id),
    }));
    if (selectedNode.kind === 'action' && selectedNode.id === id) {
      setSelectedNode({ kind: 'trigger' });
    }
    setSimulationResult(null);
  }

  function moveAction(fromIndex: number, toIndex: number) {
    if (!canEditStructure) return;
    if (toIndex < 0 || toIndex >= definition.actions.length || fromIndex === toIndex) return;
    setDefinition((prev) => {
      const next = [...prev.actions];
      const [item] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, item);
      return { ...prev, actions: next };
    });
    setSimulationResult(null);
  }

  async function handleSaveDraft(): Promise<string | null> {
    if (!validation.valid) {
      setFeedback({
        tone: 'error',
        message: validation.issues[0]?.message ?? 'Resolve validation issues before saving.',
      });
      return null;
    }

    if (isDemo) {
      const localId = automationId || `demo-${Date.now().toString(36)}`;
      upsertDemoAutomation({
        id: localId,
        name: name.trim() || 'Untitled Demo Workflow',
        description: description.trim() || null,
        status: status === 'ACTIVE' ? 'ACTIVE' : status === 'PAUSED' ? 'PAUSED' : 'DRAFT',
        templateKey: initialAutomation.templateKey ?? null,
        definition,
        humanSummary,
        updatedAt: new Date().toISOString(),
      });
      setAutomationId(localId);
      setSavedSnapshot(currentSnapshot);
      setHasUnpublishedChanges(false);
      setFeedback({
        tone: 'success',
        message: 'Saved to your local demo browser session (database unchanged).',
      });
      return localId;
    }

    if (!canManage) return null;

    setSaving(true);
    setFeedback(null);
    try {
      const isNew = !automationId;
      const endpoint = isNew ? '/api/automations' : `/api/automations/${automationId}`;
      const res = await fetch(endpoint, {
        method: isNew ? 'POST' : 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          templateKey: isNew ? initialAutomation.templateKey ?? undefined : undefined,
          definition,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({
          tone: 'error',
          message: json.error?.message || json.error || 'Could not save draft.',
        });
        return null;
      }

      const saved = json.automation;
      setAutomationId(saved.id);
      setStatus(saved.status);
      setHasUnpublishedChanges(Boolean(saved.hasUnpublishedChanges));
      setSavedSnapshot(currentSnapshot);
      setFeedback({
        tone: 'success',
        message: isNew
          ? 'Draft workflow created.'
          : saved.status === 'ACTIVE'
          ? 'Draft revision saved cleanly — click Publish Update to apply to future live runs.'
          : 'Draft changes saved.',
      });

      if (isNew && mode === 'create') {
        router.replace(`/automations/${saved.id}`);
      }
      return saved.id as string;
    } catch {
      setFeedback({ tone: 'error', message: 'Network error while saving automation.' });
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(action: 'activate' | 'pause') {
    if (isDemo) {
      const nextStatus: 'ACTIVE' | 'PAUSED' = action === 'activate' ? 'ACTIVE' : 'PAUSED';
      const localId = automationId || `demo-${Date.now().toString(36)}`;
      upsertDemoAutomation({
        id: localId,
        name: name.trim() || 'Untitled Demo Workflow',
        description: description.trim() || null,
        status: nextStatus,
        templateKey: initialAutomation.templateKey ?? null,
        definition,
        humanSummary,
        updatedAt: new Date().toISOString(),
      });
      setAutomationId(localId);
      setStatus(nextStatus);
      setSavedSnapshot(currentSnapshot);
      setHasUnpublishedChanges(false);
      setFeedback({
        tone: 'info',
        message:
          nextStatus === 'ACTIVE'
            ? 'Activated locally in your demo sandbox. Click Test Workflow to preview behavior.'
            : 'Paused in your demo sandbox.',
      });
      return;
    }

    if (!canManage) return;

    setTogglingStatus(true);
    setFeedback(null);
    try {
      let targetId = automationId;
      if (isDirty || !targetId) {
        const savedId = await handleSaveDraft();
        if (!savedId) return;
        targetId = savedId;
      }

      const res = await fetch(`/api/automations/${targetId}/${action}`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({
          tone: 'error',
          message: json.error?.message || json.error || `Could not ${action} workflow.`,
        });
        return;
      }
      const updated = json.automation;
      setStatus(updated.status);
      setHasUnpublishedChanges(Boolean(updated.hasUnpublishedChanges));
      setFeedback({
        tone: 'success',
        message:
          action === 'activate'
            ? 'Workflow published and active for future operational events.'
            : 'Workflow paused cleanly.',
      });
    } catch {
      setFeedback({ tone: 'error', message: 'Network error while changing workflow state.' });
    } finally {
      setTogglingStatus(false);
    }
  }

  async function handleRunTest(overrideMode?: 'sample' | 'workspace') {
    const activeMode = overrideMode ?? testMode;
    setMainTab('builder');
    setRightPaneTab('test');
    setSimulating(true);
    try {
      const sampleOverrides: Record<string, unknown> = {
        outcome: sampleOutcome,
        utilizationPct: Number(sampleUtilizationPct) || 42,
        eligibleCount: Number(sampleEligibleCount) || 0,
        unsuccessfulCount: Number(sampleUnsuccessfulCount) || 0,
        hasUnsuccessful: (Number(sampleUnsuccessfulCount) || 0) > 0,
      };
      const res = await fetch('/api/automations/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          automationId,
          automationName: name.trim() || 'Draft Workflow',
          mode: activeMode,
          definition,
          sampleOverrides: activeMode === 'sample' ? sampleOverrides : undefined,
        }),
      });
      const json = await res.json();
      if (res.ok && json.simulation) {
        setSimulationResult(json.simulation as SimulationResult);
      } else {
        setFeedback({
          tone: 'error',
          message: json.error?.message || json.error || 'Could not simulate workflow.',
        });
      }
    } catch {
      setFeedback({ tone: 'error', message: 'Network error while testing workflow.' });
    } finally {
      setSimulating(false);
    }
  }

  async function refreshExecutions() {
    if (isDemo || !automationId) return;
    try {
      const res = await fetch(`/api/automations/executions?automationId=${automationId}`);
      if (!res.ok) return;
      const json = await res.json();
      setExecutions(json.executions ?? []);
    } catch {
      // Ignore refresh error
    }
  }

  function handleSafeBack() {
    if (isDirty) {
      const ok = window.confirm('You have unsaved workflow changes. Leave LoadFlow Studio anyway?');
      if (!ok) return;
    }
    router.push('/automations');
  }

  const selectedCondition =
    selectedNode.kind === 'condition'
      ? definition.conditions.find((c) => c.id === selectedNode.id) ?? null
      : null;
  const selectedAction =
    selectedNode.kind === 'action'
      ? definition.actions.find((a) => a.id === selectedNode.id) ?? null
      : null;

  return (
    <div className="space-y-5">
      {/* Demo / Permission notices */}
      {isDemo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold">
                Demo Sandbox Mode — Edit and simulate safely in your browser
              </p>
              <p className="mt-0.5 text-[11px] text-amber-900">
                Changes save only inside this browser session so shared demo workspaces stay clean, while Test Workflow runs live dry-run checks against workspace data.
              </p>
            </div>
          </div>
          <Link
            href="/guide#automations"
            className="text-xs font-semibold text-amber-900 underline hover:text-amber-700"
          >
            How Automations work →
          </Link>
        </div>
      )}

      {!isDemo && !canManage && (
        <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
          <div>
            <p className="font-semibold">Read-Only Member View</p>
            <p className="mt-0.5 text-[11px]">
              You can inspect every step, review historical run outputs, and execute dry-run Test Workflow checks. Saving or activating automations requires an Owner or Admin role.
            </p>
          </div>
        </div>
      )}

      {/* Top Builder Header Bar */}
      <Card padding="md" className="space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <button
              type="button"
              onClick={handleSafeBack}
              className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:text-gray-900 cursor-pointer"
              aria-label="Back to Automations"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={name}
                  readOnly={!canEditStructure}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={AUTOMATION_LIMITS.MAX_NAME_LENGTH}
                  aria-label="Automation name"
                  className="min-w-[220px] flex-1 rounded-md border border-transparent bg-transparent px-1 py-0.5 text-lg font-bold text-gray-900 hover:border-gray-200 focus:border-primary-400 focus:bg-white focus:outline-none"
                  placeholder="Name this automation..."
                />
                <Badge tone={getStatusBadgeTone(status)} dot>
                  {status}
                </Badge>
                {hasUnpublishedChanges && status === 'ACTIVE' && (
                  <Badge tone="info" size="sm">
                    Unpublished draft edits
                  </Badge>
                )}
                {isDirty && (
                  <Badge tone="warning" size="sm">
                    Unsaved changes
                  </Badge>
                )}
                <ContextualHelp topic="automation-studio" preserveFormContext />
              </div>

              <input
                type="text"
                value={description}
                readOnly={!canEditStructure}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={AUTOMATION_LIMITS.MAX_DESCRIPTION_LENGTH}
                aria-label="Automation description"
                className="w-full rounded-md border border-transparent bg-transparent px-1 py-0.5 text-xs text-gray-500 hover:border-gray-200 focus:border-primary-400 focus:bg-white focus:text-gray-800 focus:outline-none"
                placeholder="Optional internal note describing what this rule prepares..."
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="secondary"
              size="sm"
              loading={simulating}
              onClick={() => handleRunTest()}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              Test Workflow
            </Button>

            {canEditStructure && (
              <Button
                variant="secondary"
                size="sm"
                loading={saving}
                disabled={!isDirty && Boolean(automationId)}
                onClick={handleSaveDraft}
              >
                <Save className="h-3.5 w-3.5" />
                {status === 'ACTIVE' ? 'Save Draft' : 'Save'}
              </Button>
            )}

            {canEditStructure && (
              <>
                {status === 'ACTIVE' ? (
                  <>
                    {hasUnpublishedChanges || isDirty ? (
                      <Button
                        variant="primary"
                        size="sm"
                        loading={togglingStatus}
                        onClick={() => handleToggleActive('activate')}
                      >
                        <Play className="h-3.5 w-3.5" />
                        Publish Update
                      </Button>
                    ) : null}
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={togglingStatus}
                      onClick={() => handleToggleActive('pause')}
                    >
                      <Pause className="h-3.5 w-3.5" />
                      Pause
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    loading={togglingStatus}
                    disabled={!validation.valid}
                    onClick={() => handleToggleActive('activate')}
                  >
                    <Play className="h-3.5 w-3.5" />
                    Activate Workflow
                  </Button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Dynamic Plain-Language Summary Strip */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-lg border border-gray-200/80 bg-gray-50/70 px-3.5 py-2.5 text-xs">
          <div className="flex items-start gap-2 min-w-0 sm:flex-1">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-600" />
            <p className="text-gray-700 leading-relaxed font-medium">{humanSummary}</p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-gray-500 tabular-nums shrink-0">
            <span>
              Conditions {definition.conditions.length}/{AUTOMATION_LIMITS.MAX_CONDITIONS_PER_WORKFLOW}
            </span>
            <span>•</span>
            <span>
              Actions {definition.actions.length}/{AUTOMATION_LIMITS.MAX_ACTIONS_PER_WORKFLOW}
            </span>
          </div>
        </div>

        {feedback && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs flex items-center justify-between gap-2 ${
              feedback.tone === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : feedback.tone === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-900'
                : 'border-sky-200 bg-sky-50 text-sky-900'
            }`}
          >
            <span>{feedback.message}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-[11px] font-semibold underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {!validation.valid && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <p className="font-semibold flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              Fix {validation.issues.length} validation issue(s) before publishing:
            </p>
            <ul className="mt-1 list-disc pl-5 text-[11px]">
              {validation.issues.slice(0, 3).map((iss, idx) => (
                <li key={`${iss.path}-${idx}`}>{iss.message}</li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      {/* Main Studio Mode Tabs */}
      <div className="flex items-center gap-1 border-b border-gray-200 pb-px">
        <button
          type="button"
          onClick={() => setMainTab('builder')}
          className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
            mainTab === 'builder'
              ? 'border-primary-600 text-primary-700'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          Visual Workflow Canvas
        </button>
        <button
          type="button"
          onClick={() => setMainTab('history')}
          className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
            mainTab === 'history'
              ? 'border-primary-600 text-primary-700'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          Execution History ({executions.length})
        </button>
      </div>

      {mainTab === 'history' ? (
        <Card padding="md">
          <ExecutionHistoryPanel
            executions={executions}
            canManage={canManage}
            isDemo={isDemo}
            onRefresh={refreshExecutions}
          />
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          {/* LEFT / CENTER: Structured Linear Visual Canvas */}
          <div className="lg:col-span-7 rounded-2xl border border-gray-200 bg-gradient-to-b from-gray-50/90 to-white p-5 sm:p-6">
            <div className="mx-auto max-w-xl flex flex-col items-stretch">
              {/* Step 1: WHEN Trigger Node */}
              <div
                onClick={() => {
                  setSelectedNode({ kind: 'trigger' });
                  setRightPaneTab('inspector');
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedNode({ kind: 'trigger' });
                    setRightPaneTab('inspector');
                  }
                }}
                className={`rounded-xl border bg-white p-4 shadow-xs transition-all cursor-pointer ${
                  selectedNode.kind === 'trigger'
                    ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                    : 'border-gray-200 hover:border-indigo-300'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-200">
                      <Zap className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                          WHEN — Trigger
                        </span>
                        <Badge tone="neutral" size="sm">
                          {triggerMeta.entityType}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-sm font-bold text-gray-900">{triggerMeta.label}</p>
                      <p className="mt-1 text-xs text-gray-500">{triggerMeta.description}</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Trigger Compatibility Confirmation Dialog Banner */}
              {pendingTriggerChange && (
                <div className="my-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-2">
                  <p className="font-semibold">
                    Switching trigger to {TRIGGER_REGISTRY[pendingTriggerChange.nextTrigger].label} will remove{' '}
                    {pendingTriggerChange.removedConditions} incompatible condition(s) and{' '}
                    {pendingTriggerChange.removedActions} incompatible action(s).
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="primary"
                      size="xs"
                      onClick={() => applyTriggerChange(pendingTriggerChange.nextTrigger, true)}
                    >
                      Confirm Switch
                    </Button>
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => setPendingTriggerChange(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {/* Connector + Conditions Section */}
              <div className="mx-auto flex flex-col items-center py-2">
                <div className="h-5 w-0.5 bg-gray-300" />
                {canEditStructure && (
                  <button
                    type="button"
                    disabled={
                      definition.conditions.length >= AUTOMATION_LIMITS.MAX_CONDITIONS_PER_WORKFLOW
                    }
                    onClick={addCondition}
                    className="my-1 inline-flex items-center gap-1 rounded-full border border-dashed border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-45 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    Add Condition ({definition.conditions.length}/
                    {AUTOMATION_LIMITS.MAX_CONDITIONS_PER_WORKFLOW})
                  </button>
                )}
                <div className="h-4 w-0.5 bg-gray-300" />
              </div>

              {/* Step 2: IF Condition Nodes */}
              {definition.conditions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-gray-300 bg-white/80 px-4 py-3 text-center text-xs text-gray-500">
                  No conditions added — this workflow runs every time{' '}
                  <span className="font-semibold text-gray-700">{triggerMeta.shortLabel}</span> fires.
                </div>
              ) : (
                <div className="space-y-2">
                  {definition.conditions.map((cond, idx) => {
                    const condMeta = CONDITION_REGISTRY[cond.field];
                    const opMeta = OPERATOR_REGISTRY[cond.operator];
                    const isSelected = selectedNode.kind === 'condition' && selectedNode.id === cond.id;
                    const errMsg = issueByNodeId.get(cond.id);

                    return (
                      <React.Fragment key={cond.id}>
                        {idx > 0 && (
                          <div className="flex justify-center py-0.5">
                            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800">
                              AND
                            </span>
                          </div>
                        )}
                        <div
                          onClick={() => {
                            setSelectedNode({ kind: 'condition', id: cond.id });
                            setRightPaneTab('inspector');
                          }}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedNode({ kind: 'condition', id: cond.id });
                              setRightPaneTab('inspector');
                            }
                          }}
                          className={`rounded-xl border bg-white p-3.5 shadow-xs transition-all cursor-pointer ${
                            errMsg
                              ? 'border-rose-400 ring-2 ring-rose-500/20'
                              : isSelected
                              ? 'border-amber-500 ring-2 ring-amber-500/20'
                              : 'border-gray-200 hover:border-amber-300'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200">
                                <Filter className="h-3.5 w-3.5" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                                    IF — Condition #{idx + 1}
                                  </span>
                                  <Badge tone="neutral" size="sm">
                                    {condMeta?.evaluationTiming === 'execution_time'
                                      ? 'Live workspace'
                                      : 'Event snapshot'}
                                  </Badge>
                                </div>
                                <p className="mt-0.5 text-xs font-semibold text-gray-900">
                                  {condMeta?.label ?? cond.field}{' '}
                                  <span className="font-normal text-gray-600">{opMeta?.phrase ?? cond.operator}</span>{' '}
                                  {opMeta?.requiresValue && (
                                    <span className="font-bold text-gray-900">
                                      {String(cond.value ?? '')}
                                      {condMeta?.unit === '%' ? '%' : ''}
                                    </span>
                                  )}
                                </p>
                                {errMsg && <p className="mt-1 text-[11px] text-rose-700">{errMsg}</p>}
                              </div>
                            </div>

                            {canEditStructure && (
                              <div
                                className="flex items-center gap-1 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveCondition(idx, -1)}
                                  aria-label={`Move condition ${idx + 1} up`}
                                  className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30 cursor-pointer"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === definition.conditions.length - 1}
                                  onClick={() => moveCondition(idx, 1)}
                                  aria-label={`Move condition ${idx + 1} down`}
                                  className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30 cursor-pointer"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeCondition(cond.id)}
                                  aria-label={`Remove condition ${idx + 1}`}
                                  className="rounded p-1 text-gray-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })}
                </div>
              )}

              {/* Connector into THEN Actions */}
              <div className="mx-auto flex flex-col items-center py-2">
                <div className="h-5 w-0.5 bg-gray-300" />
                {canEditStructure && (
                  <button
                    type="button"
                    disabled={
                      definition.actions.length >= AUTOMATION_LIMITS.MAX_ACTIONS_PER_WORKFLOW
                    }
                    onClick={addAction}
                    className="my-1 inline-flex items-center gap-1 rounded-full border border-dashed border-emerald-300 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-45 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    Add Action ({definition.actions.length}/
                    {AUTOMATION_LIMITS.MAX_ACTIONS_PER_WORKFLOW})
                  </button>
                )}
                <div className="h-4 w-0.5 bg-gray-300" />
              </div>

              {/* Step 3: THEN Ordered Action Nodes (Drag + Keyboard Reorder) */}
              <div className="space-y-2.5">
                {definition.actions.map((action, idx) => {
                  const actMeta = ACTION_REGISTRY[action.type];
                  const isSelected = selectedNode.kind === 'action' && selectedNode.id === action.id;
                  const errMsg = issueByNodeId.get(action.id);

                  return (
                    <div
                      key={action.id}
                      draggable={canEditStructure}
                      onDragStart={() => setDraggedActionId(action.id)}
                      onDragOver={(e) => {
                        if (canEditStructure && draggedActionId) e.preventDefault();
                      }}
                      onDrop={() => {
                        if (!canEditStructure || !draggedActionId) return;
                        const fromIdx = definition.actions.findIndex((a) => a.id === draggedActionId);
                        if (fromIdx >= 0) moveAction(fromIdx, idx);
                        setDraggedActionId(null);
                      }}
                      onDragEnd={() => setDraggedActionId(null)}
                      onClick={() => {
                        setSelectedNode({ kind: 'action', id: action.id });
                        setRightPaneTab('inspector');
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedNode({ kind: 'action', id: action.id });
                          setRightPaneTab('inspector');
                        }
                      }}
                      className={`rounded-xl border bg-white p-4 shadow-xs transition-all cursor-pointer ${
                        errMsg
                          ? 'border-rose-400 ring-2 ring-rose-500/20'
                          : isSelected
                          ? 'border-emerald-500 ring-2 ring-emerald-500/20'
                          : 'border-gray-200 hover:border-emerald-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {canEditStructure && (
                            <span
                              className="mt-1 text-gray-300 hover:text-gray-500 cursor-grab"
                              title="Drag to reorder or use arrows"
                            >
                              <GripVertical className="h-4 w-4" />
                            </span>
                          )}
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200">
                            <Workflow className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                                THEN — Step {idx + 1}
                              </span>
                              <Badge
                                tone={actMeta?.requiresReview ? 'info' : 'neutral'}
                                size="sm"
                              >
                                {actMeta?.category ?? action.type}
                              </Badge>
                            </div>
                            <p className="mt-0.5 text-xs font-bold text-gray-900">
                              {actMeta?.label ?? action.type}
                            </p>
                            <p className="mt-0.5 text-[11px] text-gray-500">
                              {action.label && action.label !== actMeta?.shortLabel
                                ? action.label
                                : actMeta?.sideEffectNotice}
                            </p>
                            {errMsg && <p className="mt-1 text-[11px] text-rose-700">{errMsg}</p>}
                          </div>
                        </div>

                        {canEditStructure && (
                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveAction(idx, idx - 1)}
                              aria-label={`Move action ${idx + 1} up`}
                              className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === definition.actions.length - 1}
                              onClick={() => moveAction(idx, idx + 1)}
                              aria-label={`Move action ${idx + 1} down`}
                              className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={definition.actions.length <= 1}
                              onClick={() => removeAction(action.id)}
                              aria-label={`Remove action ${idx + 1}`}
                              className="rounded p-1 text-gray-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* RIGHT PANEL: Step Inspector & Dry-Run Test Runner */}
          <div className="lg:col-span-5 space-y-4">
            <Card padding="none" className="overflow-hidden">
              <div className="grid grid-cols-2 border-b border-gray-200 bg-gray-50 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setRightPaneTab('inspector')}
                  className={`rounded-lg py-1.5 font-semibold transition-colors cursor-pointer ${
                    rightPaneTab === 'inspector'
                      ? 'bg-white text-gray-900 shadow-2xs'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  Step Configuration
                </button>
                <button
                  type="button"
                  onClick={() => setRightPaneTab('test')}
                  className={`rounded-lg py-1.5 font-semibold transition-colors cursor-pointer ${
                    rightPaneTab === 'test'
                      ? 'bg-white text-gray-900 shadow-2xs'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  Test &amp; Preview
                </button>
              </div>

              <div className="p-5 space-y-4">
                {rightPaneTab === 'inspector' ? (
                  <>
                    {/* TRIGGER INSPECTOR */}
                    {selectedNode.kind === 'trigger' && (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                              Trigger Step
                            </p>
                            <h3 className="text-sm font-bold text-gray-900">Select Operational Event</h3>
                          </div>
                          <ContextualHelp topic="automation-triggers" preserveFormContext />
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-xs font-semibold text-gray-700">
                            When this happens in LoadFlow
                          </label>
                          <select
                            value={definition.trigger.type}
                            disabled={!canEditStructure}
                            onChange={(e) => applyTriggerChange(e.target.value as TriggerType)}
                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-900 focus:border-primary-500 focus:outline-none disabled:bg-gray-100"
                          >
                            {Object.values(TRIGGER_REGISTRY).map((t) => (
                              <option key={t.type} value={t.type}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-3 text-xs text-indigo-950 space-y-1">
                          <p className="font-semibold">Trigger guarantee</p>
                          <p className="text-[11px]">{triggerMeta.notes}</p>
                        </div>
                      </div>
                    )}

                    {/* CONDITION INSPECTOR */}
                    {selectedNode.kind === 'condition' && selectedCondition && (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                              Condition Step
                            </p>
                            <h3 className="text-sm font-bold text-gray-900">Filter Rule Details</h3>
                          </div>
                          <ContextualHelp topic="automation-conditions" preserveFormContext />
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-xs font-semibold text-gray-700">
                            Condition check
                          </label>
                          <select
                            value={selectedCondition.field}
                            disabled={!canEditStructure}
                            onChange={(e) => {
                              const nextField = e.target.value as ConditionField;
                              const nextMeta = CONDITION_REGISTRY[nextField];
                              updateCondition(selectedCondition.id, {
                                field: nextField,
                                operator: nextMeta.defaultOperator,
                                value: nextMeta.defaultValue,
                              });
                            }}
                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-900 focus:border-primary-500 focus:outline-none disabled:bg-gray-100"
                          >
                            {compatibleConditions.map((cm) => (
                              <option key={cm.field} value={cm.field}>
                                {cm.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {(() => {
                          const cm = CONDITION_REGISTRY[selectedCondition.field];
                          const opMeta = OPERATOR_REGISTRY[selectedCondition.operator];
                          return (
                            <>
                              <div className="space-y-1.5">
                                <label className="block text-xs font-semibold text-gray-700">
                                  Operator
                                </label>
                                <select
                                  value={selectedCondition.operator}
                                  disabled={!canEditStructure}
                                  onChange={(e) => {
                                    const nextOp = e.target.value as ConditionOperator;
                                    const requires = OPERATOR_REGISTRY[nextOp].requiresValue;
                                    updateCondition(selectedCondition.id, {
                                      operator: nextOp,
                                      value: requires ? selectedCondition.value ?? cm.defaultValue : null,
                                    });
                                  }}
                                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-900 focus:border-primary-500 focus:outline-none disabled:bg-gray-100"
                                >
                                  {cm.allowedOperators.map((op) => (
                                    <option key={op} value={op}>
                                      {OPERATOR_REGISTRY[op].label}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              {opMeta.requiresValue && (
                                <div className="space-y-1.5">
                                  <label className="block text-xs font-semibold text-gray-700">
                                    Expected Value {cm.unit ? `(${cm.unit})` : ''}
                                  </label>

                                  {cm.valueKind === 'enum' && cm.options ? (
                                    <select
                                      value={String(selectedCondition.value ?? cm.defaultValue ?? '')}
                                      disabled={!canEditStructure}
                                      onChange={(e) =>
                                        updateCondition(selectedCondition.id, { value: e.target.value })
                                      }
                                      className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-900 focus:border-primary-500 focus:outline-none disabled:bg-gray-100"
                                    >
                                      {cm.options.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                          {opt.label}
                                        </option>
                                      ))}
                                    </select>
                                  ) : cm.valueKind === 'boolean' && cm.options ? (
                                    <select
                                      value={String(selectedCondition.value ?? 'true')}
                                      disabled={!canEditStructure}
                                      onChange={(e) =>
                                        updateCondition(selectedCondition.id, {
                                          value: e.target.value === 'true',
                                        })
                                      }
                                      className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-900 focus:border-primary-500 focus:outline-none disabled:bg-gray-100"
                                    >
                                      {cm.options.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                          {opt.label}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <input
                                      type="number"
                                      min={cm.min ?? 0}
                                      max={cm.max ?? 2000}
                                      value={String(selectedCondition.value ?? cm.defaultValue ?? 0)}
                                      disabled={!canEditStructure}
                                      onChange={(e) =>
                                        updateCondition(selectedCondition.id, {
                                          value: e.target.value === '' ? '' : Number(e.target.value),
                                        })
                                      }
                                      className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-900 focus:border-primary-500 focus:outline-none disabled:bg-gray-100"
                                    />
                                  )}
                                </div>
                              )}

                              <div className="rounded-lg border border-amber-100 bg-amber-50/60 p-3 text-xs text-amber-950 space-y-1">
                                <p className="font-semibold">Evaluation timing</p>
                                <p className="text-[11px]">{cm.timingExplanation}</p>
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    )}

                    {/* ACTION INSPECTOR */}
                    {selectedNode.kind === 'action' && selectedAction && (
                      <div className="space-y-4">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                            Action Step
                          </p>
                          <h3 className="text-sm font-bold text-gray-900">Configure Safe Output</h3>
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-xs font-semibold text-gray-700">
                            Action Type
                          </label>
                          <select
                            value={selectedAction.type}
                            disabled={!canEditStructure}
                            onChange={(e) => {
                              const nextType = e.target.value as ActionType;
                              updateAction(selectedAction.id, {
                                type: nextType,
                                label: ACTION_REGISTRY[nextType].shortLabel,
                                config: {},
                              });
                            }}
                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-900 focus:border-primary-500 focus:outline-none disabled:bg-gray-100"
                          >
                            {compatibleActions.map((am) => (
                              <option key={am.type} value={am.type}>
                                {am.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {(() => {
                          const am = ACTION_REGISTRY[selectedAction.type];
                          const cfg = selectedAction.config ?? {};
                          return (
                            <>
                              <div className="space-y-1.5">
                                <label className="block text-xs font-semibold text-gray-700">
                                  Step label (optional)
                                </label>
                                <input
                                  type="text"
                                  value={selectedAction.label ?? ''}
                                  disabled={!canEditStructure}
                                  maxLength={80}
                                  onChange={(e) =>
                                    updateAction(selectedAction.id, { label: e.target.value })
                                  }
                                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-900 focus:border-primary-500 focus:outline-none disabled:bg-gray-100"
                                />
                              </div>

                              {am.supportsTargetDateMode && (
                                <div className="space-y-1.5">
                                  <label className="block text-xs font-semibold text-gray-700">
                                    Operating Date Scope
                                  </label>
                                  <select
                                    value={cfg.targetDateMode ?? 'today'}
                                    disabled={!canEditStructure}
                                    onChange={(e) =>
                                      updateAction(selectedAction.id, {
                                        config: {
                                          ...cfg,
                                          targetDateMode: e.target.value as 'today' | 'event_date',
                                        },
                                      })
                                    }
                                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-900 focus:border-primary-500 focus:outline-none disabled:bg-gray-100"
                                  >
                                    <option value="today">Current Operating Day</option>
                                    <option value="event_date">Trigger Event Date (fallback today)</option>
                                  </select>
                                </div>
                              )}

                              {am.supportsTitle && (
                                <div className="space-y-1.5">
                                  <label className="block text-xs font-semibold text-gray-700">
                                    Output Title
                                  </label>
                                  <input
                                    type="text"
                                    value={cfg.title ?? ''}
                                    disabled={!canEditStructure}
                                    maxLength={120}
                                    placeholder={am.label}
                                    onChange={(e) =>
                                      updateAction(selectedAction.id, {
                                        config: { ...cfg, title: e.target.value },
                                      })
                                    }
                                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-900 focus:border-primary-500 focus:outline-none disabled:bg-gray-100"
                                  />
                                </div>
                              )}

                              {am.supportsMessageTemplate && (
                                <>
                                  <div className="space-y-1.5">
                                    <label className="block text-xs font-semibold text-gray-700">
                                      Alert Severity
                                    </label>
                                    <select
                                      value={cfg.severity ?? 'info'}
                                      disabled={!canEditStructure}
                                      onChange={(e) =>
                                        updateAction(selectedAction.id, {
                                          config: {
                                            ...cfg,
                                            severity: e.target.value as 'info' | 'warning',
                                          },
                                        })
                                      }
                                      className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-900 focus:border-primary-500 focus:outline-none disabled:bg-gray-100"
                                    >
                                      <option value="info">Info (Standard Notification)</option>
                                      <option value="warning">Warning (Attention Highlighted)</option>
                                    </select>
                                  </div>

                                  <div className="space-y-1.5">
                                    <label className="block text-xs font-semibold text-gray-700">
                                      Notification Message
                                    </label>
                                    <textarea
                                      rows={3}
                                      value={cfg.messageTemplate ?? ''}
                                      disabled={!canEditStructure}
                                      maxLength={300}
                                      placeholder="Message shown in workspace Notification Center..."
                                      onChange={(e) =>
                                        updateAction(selectedAction.id, {
                                          config: { ...cfg, messageTemplate: e.target.value },
                                        })
                                      }
                                      className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-900 focus:border-primary-500 focus:outline-none disabled:bg-gray-100"
                                    />
                                  </div>
                                </>
                              )}

                              {am.supportsFollowUpLinks && (
                                <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={cfg.includeFollowUpLinks ?? true}
                                    disabled={!canEditStructure}
                                    onChange={(e) =>
                                      updateAction(selectedAction.id, {
                                        config: { ...cfg, includeFollowUpLinks: e.target.checked },
                                      })
                                    }
                                    className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                                  />
                                  <span>Include direct recovery links to Exception Center &amp; orders</span>
                                </label>
                              )}

                              <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-emerald-950 space-y-1">
                                <p className="font-semibold">Safety boundary — {am.destinationLabel}</p>
                                <p className="text-[11px]">{am.sideEffectNotice}</p>
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </>
                ) : (
                  /* DRY-RUN SIMULATION PANEL */
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-primary-700">
                          Zero-Mutation Simulator
                        </p>
                        <h3 className="text-sm font-bold text-gray-900">Dry-Run Test Preview</h3>
                      </div>
                      <ContextualHelp topic="automation-dry-run" preserveFormContext />
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-gray-200 bg-gray-50 p-1 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setTestMode('sample');
                          void handleRunTest('sample');
                        }}
                        className={`rounded-md py-1.5 font-semibold cursor-pointer ${
                          testMode === 'sample'
                            ? 'bg-white text-gray-900 shadow-2xs'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        Sample Event
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTestMode('workspace');
                          void handleRunTest('workspace');
                        }}
                        className={`rounded-md py-1.5 font-semibold cursor-pointer ${
                          testMode === 'workspace'
                            ? 'bg-white text-gray-900 shadow-2xs'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        Workspace Data
                      </button>
                    </div>

                    {testMode === 'sample' && (
                      <div className="rounded-lg border border-gray-200 bg-gray-50/70 p-3 space-y-2.5 text-xs">
                        <p className="text-[11px] font-semibold text-gray-700">
                          Quick Sample Event Scenarios
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          {definition.trigger.type === 'DELIVERY_OUTCOME_RECORDED' && (
                            <div>
                              <label className="block text-[10px] text-gray-500">Stop Outcome</label>
                              <select
                                value={sampleOutcome}
                                onChange={(e) => setSampleOutcome(e.target.value)}
                                className="mt-0.5 w-full rounded border border-gray-300 bg-white px-2 py-1 text-xs"
                              >
                                <option value="FAILED_ATTEMPT">Failed Attempt</option>
                                <option value="RETURNED">Returned</option>
                                <option value="DELIVERED">Delivered</option>
                              </select>
                            </div>
                          )}
                          {(definition.trigger.type === 'LOAD_PLAN_CREATED' ||
                            definition.trigger.type === 'LOAD_DISPATCHED') && (
                            <div>
                              <label className="block text-[10px] text-gray-500">Utilization %</label>
                              <input
                                type="number"
                                min={0}
                                max={150}
                                value={sampleUtilizationPct}
                                onChange={(e) => setSampleUtilizationPct(e.target.value)}
                                className="mt-0.5 w-full rounded border border-gray-300 bg-white px-2 py-1 text-xs"
                              />
                            </div>
                          )}
                          {definition.trigger.type === 'LOAD_RECONCILED' && (
                            <div>
                              <label className="block text-[10px] text-gray-500">
                                Unsuccessful Stops
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={50}
                                value={sampleUnsuccessfulCount}
                                onChange={(e) => setSampleUnsuccessfulCount(e.target.value)}
                                className="mt-0.5 w-full rounded border border-gray-300 bg-white px-2 py-1 text-xs"
                              />
                            </div>
                          )}
                          <div>
                            <label className="block text-[10px] text-gray-500">
                              Eligible Pending Orders
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={200}
                              value={sampleEligibleCount}
                              onChange={(e) => setSampleEligibleCount(e.target.value)}
                              className="mt-0.5 w-full rounded border border-gray-300 bg-white px-2 py-1 text-xs"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    <Button
                      variant="primary"
                      size="sm"
                      loading={simulating}
                      className="w-full"
                      onClick={() => handleRunTest()}
                    >
                      <FlaskConical className="h-3.5 w-3.5" />
                      Run Dry-Run Simulation Now
                    </Button>

                    {!simulationResult ? (
                      <div className="rounded-lg border border-dashed border-gray-300 p-4 text-center text-xs text-gray-500">
                        Click <strong>Run Dry-Run Simulation Now</strong> to see exact condition evaluations and action previews without modifying workspace records.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div
                          className={`rounded-xl border p-3 text-xs space-y-1 ${
                            simulationResult.overallStatus === 'WOULD_SUCCEED'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                              : simulationResult.overallStatus === 'WOULD_SKIP'
                              ? 'border-amber-200 bg-amber-50 text-amber-950'
                              : 'border-rose-200 bg-rose-50 text-rose-950'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold flex items-center gap-1.5">
                              {simulationResult.overallStatus === 'WOULD_SUCCEED' ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                              ) : (
                                <Info className="h-4 w-4 text-amber-600" />
                              )}
                              {simulationResult.overallStatus.replace('_', ' ')}
                            </span>
                            <Badge tone="neutral" size="sm">
                              {simulationResult.trigger.sourceLabel}
                            </Badge>
                          </div>
                          <p className="text-[11px]">{simulationResult.summaryMessage}</p>
                        </div>

                        {simulationResult.conditions.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                              Condition Results
                            </p>
                            {simulationResult.conditions.map((c) => (
                              <div
                                key={c.conditionId}
                                className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs flex items-center justify-between gap-2"
                              >
                                <span className="text-gray-700">{c.explanation}</span>
                                <Badge tone={c.passed ? 'success' : 'neutral'} size="sm">
                                  {c.passed ? 'PASS' : 'FAIL'}
                                </Badge>
                              </div>
                            ))}
                          </div>
                        )}

                        {simulationResult.actions.length > 0 && (
                          <div className="space-y-2.5">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                              Action Previews
                            </p>
                            {simulationResult.actions.map((act) => (
                              <div key={act.stepId} className="space-y-2">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-semibold text-gray-800">
                                    Step {act.sortOrder + 1}: {act.summary}
                                  </span>
                                  <Badge
                                    tone={act.status === 'PREVIEW_READY' ? 'success' : 'neutral'}
                                    size="sm"
                                  >
                                    {act.status}
                                  </Badge>
                                </div>
                                {act.outputPayload && (
                                  <ActionOutputCard
                                    output={act.outputPayload}
                                    stepId={act.stepId}
                                    isDryRun
                                  />
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
