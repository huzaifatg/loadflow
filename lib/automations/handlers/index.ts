// ─── Sprint 22 Strict Allowlisted Action Dispatch Registry ────────────────────
// Rejects any unallowlisted action string unconditionally (no arbitrary code).

import type { ActionType } from '../types';
import type { ActionHandler } from './types';
import { handleGenerateLoadProposal } from './load-proposal';
import { handleSendInternalNotification } from './internal-notification';
import { handleGenerateFollowUpSummary } from './followup-summary';

export type { ActionHandler, ActionHandlerContext, ActionHandlerResult } from './types';
export { revalidateLoadProposal } from './load-proposal';

const ACTION_HANDLERS: Record<ActionType, ActionHandler> = {
  GENERATE_LOAD_PROPOSAL: handleGenerateLoadProposal,
  SEND_INTERNAL_NOTIFICATION: handleSendInternalNotification,
  GENERATE_FOLLOWUP_SUMMARY: handleGenerateFollowUpSummary,
};

export function resolveActionHandler(actionType: string): ActionHandler | null {
  if (Object.prototype.hasOwnProperty.call(ACTION_HANDLERS, actionType)) {
    return ACTION_HANDLERS[actionType as ActionType];
  }
  return null;
}
