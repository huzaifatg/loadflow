'use client';

// ─── Client-Side Demo Sandbox Storage for LoadFlow Studio ────────────────────
// Lets visitors explore, edit, reorder, duplicate, toggle, and run live
// dry-run simulations (`/api/automations/test`) inside the Demo Workspace without
// persisting anything to the shared database. Zero security impact because all
// server mutations independently enforce `403 DEMO_RESTRICTED`.

import { AUTOMATION_TEMPLATES } from '@/lib/automations/templates';
import { generateHumanSummary } from '@/lib/automations/summary';
import type { AutomationStatus, WorkflowDefinitionV1 } from '@/lib/automations/types';

export interface DemoLocalAutomation {
  id: string;
  name: string;
  description: string | null;
  status: Exclude<AutomationStatus, 'ARCHIVED'>;
  templateKey: string | null;
  definition: WorkflowDefinitionV1;
  humanSummary: string;
  updatedAt: string;
}

const STORAGE_KEY = 'loadflow_studio_demo_workflows_v1';

export function buildInitialDemoAutomations(): DemoLocalAutomation[] {
  const now = new Date().toISOString();
  return AUTOMATION_TEMPLATES.slice(0, 3).map((tpl, idx) => ({
    id: `demo-${tpl.key}`,
    name: tpl.name,
    description: tpl.description,
    status: idx < 2 ? 'ACTIVE' : 'DRAFT',
    templateKey: tpl.key,
    definition: JSON.parse(JSON.stringify(tpl.definition)) as WorkflowDefinitionV1,
    humanSummary: generateHumanSummary(tpl.definition),
    updatedAt: now,
  }));
}

export function loadDemoAutomations(): DemoLocalAutomation[] {
  if (typeof window === 'undefined') return buildInitialDemoAutomations();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = buildInitialDemoAutomations();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      const initial = buildInitialDemoAutomations();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    return parsed as DemoLocalAutomation[];
  } catch {
    return buildInitialDemoAutomations();
  }
}

export function saveDemoAutomations(items: DemoLocalAutomation[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors in sandbox mode
  }
}

export function getDemoAutomationById(id: string): DemoLocalAutomation | null {
  return loadDemoAutomations().find((a) => a.id === id) ?? null;
}

export function upsertDemoAutomation(item: DemoLocalAutomation): DemoLocalAutomation[] {
  const current = loadDemoAutomations();
  const nextItem: DemoLocalAutomation = {
    ...item,
    humanSummary: generateHumanSummary(item.definition),
    updatedAt: new Date().toISOString(),
  };
  const idx = current.findIndex((x) => x.id === item.id);
  const updated =
    idx >= 0
      ? current.map((x, i) => (i === idx ? nextItem : x))
      : [nextItem, ...current];
  saveDemoAutomations(updated);
  return updated;
}

export function removeDemoAutomation(id: string): DemoLocalAutomation[] {
  const updated = loadDemoAutomations().filter((x) => x.id !== id);
  saveDemoAutomations(updated);
  return updated;
}

export function resetDemoAutomations(): DemoLocalAutomation[] {
  const initial = buildInitialDemoAutomations();
  saveDemoAutomations(initial);
  return initial;
}

export function createDemoWorkflowFromTemplate(tpl: {
  key: string;
  name: string;
  description: string;
  definition: WorkflowDefinitionV1;
}): DemoLocalAutomation {
  const newItem: DemoLocalAutomation = {
    id: `demo-${tpl.key}-${Date.now().toString(36).slice(-4)}`,
    name: tpl.name,
    description: tpl.description,
    status: 'DRAFT',
    templateKey: tpl.key,
    definition: JSON.parse(JSON.stringify(tpl.definition)) as WorkflowDefinitionV1,
    humanSummary: generateHumanSummary(tpl.definition),
    updatedAt: new Date().toISOString(),
  };
  upsertDemoAutomation(newItem);
  return newItem;
}

export function duplicateDemoWorkflow(item: DemoLocalAutomation): DemoLocalAutomation[] {
  const copyItem: DemoLocalAutomation = {
    id: `demo-copy-${Date.now().toString(36).slice(-5)}`,
    name: `${item.name} (Copy)`,
    description: item.description,
    status: 'DRAFT',
    templateKey: item.templateKey,
    definition: JSON.parse(JSON.stringify(item.definition)) as WorkflowDefinitionV1,
    humanSummary: item.humanSummary,
    updatedAt: new Date().toISOString(),
  };
  return upsertDemoAutomation(copyItem);
}
