import type { OptimizeInput } from '@/lib/services/load-optimizer';
import type { ActivityInput } from '@/lib/services/activity';
import type { ActionOutputPayload, TriggerType, WorkflowActionNode } from '../types';

export interface ActionHandlerContext {
  db: unknown;
  companyId: string;
  automationId: string;
  automationName: string;
  executionId: string | null;
  triggerType: TriggerType;
  entityType: string;
  entityId: string;
  payload: Record<string, unknown>;
  occurredAt: Date;
  dryRun: boolean;
  actionNode: WorkflowActionNode;
  now?: Date;
  /** Used in safe synthetic 'sample' dry-run simulation mode. */
  sampleOptimizerInput?: OptimizeInput;
}

export interface ActionHandlerResult {
  status: 'SUCCEEDED' | 'UNAVAILABLE';
  summary: string;
  outputType?: ActionOutputPayload['kind'];
  outputPayload?: ActionOutputPayload;
  targetHref?: string;
  activityToRecord?: ActivityInput;
}

export type ActionHandler = (ctx: ActionHandlerContext) => Promise<ActionHandlerResult>;
