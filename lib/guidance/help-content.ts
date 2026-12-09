// ─── Centralized Product Guidance Content & Onboarding Progress ──────────────
// Plain-language, business-focused documentation aligned strictly with
// implemented LoadFlow workflows. Avoids developer/database terminology.

export type GuideSectionId =
  | 'getting-started'
  | 'delivery-management'
  | 'load-planning'
  | 'comparing-planning-tools'
  | 'load-lifecycle'
  | 'dispatch-scheduling'
  | 'execution-recovery'
  | 'customer-tracking'
  | 'operational-monitoring'
  | 'company-team'
  | 'automations'
  | 'practical-examples'
  | 'glossary';

export interface GuideSectionMeta {
  id: GuideSectionId;
  title: string;
  shortTitle: string;
  summary: string;
  keywords: string[];
}

export const GUIDE_SECTIONS: readonly GuideSectionMeta[] = [
  {
    id: 'getting-started',
    title: 'Getting Started & Core Workflow',
    shortTitle: 'Getting Started',
    summary:
      'Set up your workspace, register trucks and drivers, enter deliveries, and run your first end-to-end dispatch cycle.',
    keywords: ['setup', 'onboarding', 'workspace', 'fleet', 'truck', 'driver', 'first load', 'workflow'],
  },
  {
    id: 'delivery-management',
    title: 'Delivery Management & CSV Import',
    shortTitle: 'Deliveries & CSV',
    summary:
      'Create itemized deliveries, schedule target dates, bulk-import CSV spreadsheets safely with preview validation, and manage views.',
    keywords: ['csv', 'import', 'rollback', 'validation', 'weights', 'items', 'bulk', 'saved views', 'statuses'],
  },
  {
    id: 'load-planning',
    title: 'Load Planning & Capacity Utilization',
    shortTitle: 'Load Planning',
    summary:
      'Group pending customer orders into truck loads while enforcing weight capacity limits before dispatch.',
    keywords: ['load plan', 'capacity', 'utilization', 'weight', 'allocation', 'stop order'],
  },
  {
    id: 'comparing-planning-tools',
    title: 'Manual Planning vs. Recommendations vs. Load Optimizer',
    shortTitle: 'Planning Methods',
    summary:
      'Understand when to build a load manually, score a single vehicle with Smart Recommendations, or auto-pack multiple trucks.',
    keywords: ['manual', 'recommendations', 'optimizer', 'ffd', 'packing', 'scoring', 'difference'],
  },
  {
    id: 'load-lifecycle',
    title: 'Load Lifecycle & Action Consequences',
    shortTitle: 'Load Lifecycle',
    summary:
      'Learn what each status transition does (DRAFT, READY, DISPATCHED, COMPLETED) and which actions lock or release resources.',
    keywords: ['draft', 'ready', 'dispatched', 'completed', 'lock', 'revert', 'cancel', 'delete', 'archive'],
  },
  {
    id: 'dispatch-scheduling',
    title: 'Dispatch Board, Calendar & Resource Conflicts',
    shortTitle: 'Dispatch & Calendar',
    summary:
      'Coordinate daily departures on the Dispatch Board, spot weekly overlaps on the Dispatch Calendar, and resolve readiness blockers.',
    keywords: ['dispatch board', 'calendar', 'conflicts', 'availability', 'readiness', 'schedule', 'quick assign'],
  },
  {
    id: 'execution-recovery',
    title: 'Delivery Execution, Reconciliation & Exception Recovery',
    shortTitle: 'Execution & Recovery',
    summary:
      'Record actual stop outcomes, reconcile and close dispatched loads honestly, and recover or re-plan failed or returned deliveries.',
    keywords: [
      'delivered',
      'failed',
      'returned',
      'not attempted',
      'reconciliation',
      'recovery',
      'reopen',
      're-plan',
      'attempt history',
      'damaged goods',
    ],
  },
  {
    id: 'customer-tracking',
    title: 'Customer Shipment Tracking & Privacy',
    shortTitle: 'Customer Tracking',
    summary:
      'Share milestone-based tracking links with customers, understand what stays private, and learn how tracking differs from live GPS.',
    keywords: ['tracking link', 'milestone', 'gps', 'privacy', 'revoke', 'rotate', 'eta', 'expiry'],
  },
  {
    id: 'operational-monitoring',
    title: 'Monitoring, Exceptions, Notifications & Activity',
    shortTitle: 'Monitoring',
    summary:
      'Tell the difference between Dashboard indicators, actionable Operational Exceptions, Notification alerts, and permanent Activity timelines.',
    keywords: ['dashboard', 'exceptions', 'notifications', 'activity', 'timeline', 'alerts', 'pipeline'],
  },
  {
    id: 'company-team',
    title: 'Company Workspaces, Team Roles & Demo Limits',
    shortTitle: 'Team & Workspace',
    summary:
      'Understand invite-only organization workspaces, OWNER / ADMIN / MEMBER permissions, workspace status, and demo mode boundaries.',
    keywords: ['owner', 'admin', 'member', 'invite', 'permissions', 'demo', 'subscription', 'settings', 'shortcuts'],
  },
  {
    id: 'automations',
    title: 'Automations (LoadFlow Studio)',
    shortTitle: 'Automations',
    summary:
      'Build WHEN -> IF -> THEN rules that automatically draft load proposals, send team notifications, or prepare post-reconciliation summaries.',
    keywords: [
      'automations',
      'studio',
      'workflow',
      'trigger',
      'condition',
      'action',
      'proposal',
      'simulate',
      'dry-run',
    ],
  },
  {
    id: 'practical-examples',
    title: 'Practical End-to-End Examples',
    shortTitle: 'Examples',
    summary:
      'Follow realistic step-by-step walkthroughs for planning a day, handling a partial delivery failure, and keeping customers updated.',
    keywords: ['example', 'walkthrough', 'scenario', 'partial failure', 're-dispatch'],
  },
  {
    id: 'glossary',
    title: 'Logistics & LoadFlow Glossary',
    shortTitle: 'Glossary',
    summary:
      'Plain-language definitions for operational terminology used across LoadFlow.',
    keywords: ['terms', 'definitions', 'vocabulary', 'jargon'],
  },
] as const;

export type HelpTopicId =
  | 'load-optimizer'
  | 'recommendations'
  | 'dispatch-board'
  | 'dispatch-calendar'
  | 'load-lifecycle'
  | 'delivery-execution'
  | 'delivery-recovery'
  | 'customer-tracking'
  | 'csv-import'
  | 'exception-center'
  | 'team-roles'
  | 'automation-studio'
  | 'automation-triggers'
  | 'automation-conditions'
  | 'automation-dry-run';

export interface ContextualHelpItem {
  title: string;
  summary: string;
  bullets: string[];
  guideSectionId: GuideSectionId;
  guideLinkLabel: string;
}

export const CONTEXTUAL_HELP: Record<HelpTopicId, ContextualHelpItem> = {
  'load-optimizer': {
    title: 'How the Multi-Truck Load Optimizer works',
    summary:
      'Automatically groups eligible pending deliveries into Draft load plans based on available truck payload weight.',
    bullets: [
      'Uses weight capacity (heaviest stops placed first) — it does not calculate driving distances or shortest street routes.',
      'Creates Draft load plans with trucks and deliveries pre-assigned; assign a driver to each plan before marking it Ready.',
      'Use Recommendations instead if you want to score the best single truck and driver for one batch.',
    ],
    guideSectionId: 'comparing-planning-tools',
    guideLinkLabel: 'Compare all 3 planning methods',
  },
  recommendations: {
    title: 'How Smart Recommendations score candidates',
    summary:
      'Evaluates eligible pending deliveries on a target date and ranks available truck + driver pairings for a single load plan.',
    bullets: [
      'Scores vehicles on payload fit and remaining weight headroom, plus availability and recent 7-day workload.',
      'Only considers trucks that are not Maintenance/archived and drivers who are not Off Duty/archived.',
      'Clicking Apply & Create Draft Plan creates one editable Draft load plan without dispatching immediately.',
    ],
    guideSectionId: 'comparing-planning-tools',
    guideLinkLabel: 'Manual vs. Recommendations vs. Optimizer',
  },
  'dispatch-board': {
    title: 'Using the Dispatch Board',
    summary:
      'Your daily execution workspace for assigning pending orders to Draft loads, resolving blockers, and moving plans toward departure.',
    bullets: [
      '"All Active + Date" shows every non-completed load alongside the chosen date; "Operating Date Only" narrows to plans scheduled on that single day.',
      'Blocking truck/driver overlaps and missing-driver checks prevent unsafe Ready/Dispatch transitions.',
      'Use the 7-Day Dispatch Calendar when balancing load commitments across the upcoming week.',
    ],
    guideSectionId: 'dispatch-scheduling',
    guideLinkLabel: 'Dispatch Board vs. Calendar',
  },
  'dispatch-calendar': {
    title: 'Using the Dispatch Calendar',
    summary:
      'View scheduled load plans across a 7-day window to balance fleet capacity and spot truck or driver double-bookings early.',
    bullets: [
      'Highlights resource overlaps across vehicles and drivers on each day.',
      'Click any day card to inspect its scheduled plans and unassigned deliveries due that date, or jump straight to that date on the Dispatch Board.',
    ],
    guideSectionId: 'dispatch-scheduling',
    guideLinkLabel: 'Read Dispatch & Scheduling guide',
  },
  'load-lifecycle': {
    title: 'Load Plan lifecycle rules & consequences',
    summary:
      'Load plans progress through DRAFT → READY → DISPATCHED → COMPLETED, with guardrails at every transition.',
    bullets: [
      'DRAFT lets you freely change trucks, drivers, deliveries, and stop order. READY locks stops and fleet assignment (you can still Revert to Draft).',
      'DISPATCHED commits the trip permanently (cannot delete or revert), moves stops to In Transit, and marks the truck In Use and driver On Trip.',
      'COMPLETED requires stop-by-stop reconciliation so unsuccessful deliveries are never silently marked Delivered.',
    ],
    guideSectionId: 'load-lifecycle',
    guideLinkLabel: 'Review all lifecycle consequences',
  },
  'delivery-execution': {
    title: 'Delivery outcomes & load reconciliation',
    summary:
      'Close a dispatched load only after confirming what actually happened at every non-cancelled stop.',
    bullets: [
      'Record Delivered, Failed Attempt, Returned, or Not Attempted per stop; bulk confirmation applies only to explicitly selected stops still Awaiting Outcome.',
      'Closing is blocked while any stop remains Awaiting Outcome so incomplete deliveries are never marked Delivered by mistake.',
      'Reconcile & Close Load releases the truck and driver back to Available while leaving Failed and Returned orders open for recovery.',
    ],
    guideSectionId: 'execution-recovery',
    guideLinkLabel: 'Execution, Reconciliation & Recovery',
  },
  'delivery-recovery': {
    title: 'Recovering Failed or Returned deliveries',
    summary:
      'Decide the next step for unsuccessful deliveries after their dispatched load plan has been reconciled and closed.',
    bullets: [
      'Reopen for Re-planning resets the delivery to Pending with an optional new scheduled date while preserving all previous Attempt #1..N records.',
      'Deliveries marked Returned or Damaged Goods require checking the review confirmation box before reopening to confirm inspection.',
      'Cancel Delivery permanently closes follow-up on the order and updates customer tracking without exposing internal notes.',
    ],
    guideSectionId: 'execution-recovery',
    guideLinkLabel: 'Read Recovery & Re-planning guide',
  },
  'customer-tracking': {
    title: 'Customer Shipment Tracking & privacy',
    summary:
      'Share a read-only shipment progress URL updated from dispatcher-recorded milestones — not continuous live vehicle GPS.',
    bullets: [
      'Customers see high-level shipment progress, public milestones, origin/destination addresses, and optional ETA.',
      'Internal failure reason codes, dispatcher notes, and staff names/emails are strictly kept out of customer tracking views.',
      'Rotating issues a brand-new link and immediately invalidates old URLs; Revoking disables public tracking completely.',
    ],
    guideSectionId: 'customer-tracking',
    guideLinkLabel: 'Learn what customers can and cannot see',
  },
  'csv-import': {
    title: 'Safe CSV Import & Preview workflow',
    summary:
      'Bulk upload orders through Upload → Auto-Map → Validate & Preview → Atomic Commit before writing to your workspace.',
    bullets: [
      'Matching External IDs update existing customer deliveries instead of duplicating rows; new rows are created in Pending status.',
      'Invalid weights, missing addresses, or malformed dates are flagged in the preview before commit.',
      'Commit runs as a single all-or-nothing batch — if a fatal write error occurs, the job stops as Rolled Back with zero partial records created.',
    ],
    guideSectionId: 'delivery-management',
    guideLinkLabel: 'View Delivery Management & CSV guide',
  },
  'exception-center': {
    title: 'Operational Exceptions vs. Notifications',
    summary:
      'Exceptions highlight active operational problems computed directly from your live workspace data.',
    bullets: [
      'Follow-up alerts (overdue orders, driver/truck conflicts, Failed or Returned deliveries) disappear automatically once fixed or reconciled.',
      'Use the header bell (Notification Center) for unread activity alerts alongside critical exceptions, and Activity Timelines for permanent history.',
    ],
    guideSectionId: 'operational-monitoring',
    guideLinkLabel: 'Exceptions vs. Notifications vs. Activity',
  },
  'team-roles': {
    title: 'Workspace roles & Demo restrictions',
    summary:
      'LoadFlow workspaces are invite-only with three permission tiers (OWNER, ADMIN, MEMBER).',
    bullets: [
      'OWNER can invite Admins or Members, remove non-owners, and edit company settings; ADMIN can invite or remove Members; MEMBER handles daily operations.',
      'In the public Demo Workspace, exploring, dispatching, and recording stop outcomes work normally, while deleting records, changing company settings, inviting users, or revoking tracking links are blocked.',
    ],
    guideSectionId: 'company-team',
    guideLinkLabel: 'Review team roles & demo rules',
  },
  'automation-studio': {
    title: 'LoadFlow Studio — Workflow Automations',
    summary:
      'Connect one operational trigger, optional conditions, and up to three safe LoadFlow actions in a linear WHEN -> IF -> THEN flow.',
    bullets: [
      'Automations only perform safe, reviewable steps (load proposals, team notifications, and follow-up summaries) — they never automatically dispatch trucks or delete deliveries.',
      'Draft edits remain separate from your published Active version until you click Activate or Publish Update.',
      'Always click Test Workflow to inspect every condition check and simulated action output before turning an automation live.',
    ],
    guideSectionId: 'automations',
    guideLinkLabel: 'Learn how LoadFlow Studio works',
  },
  'automation-triggers': {
    title: 'How Automation Triggers fire',
    summary:
      'A trigger starts your workflow immediately after a core LoadFlow operational action commits cleanly.',
    bullets: [
      'Choose one trigger such as CSV Import Completed, Delivery Outcome Recorded, Load Plan Created, Load Dispatched, or Load Reconciled.',
      'Rollbacks, failed commits, and minor note/reason typo edits never trigger workflows by accident.',
      'Each operational event triggers a given automation at most once so duplicate clicks never create duplicate alerts or proposals.',
    ],
    guideSectionId: 'automations',
    guideLinkLabel: 'See supported triggers & safeguards',
  },
  'automation-conditions': {
    title: 'Evaluating IF Conditions',
    summary:
      'Conditions check real facts about the triggering event or your live workspace before running any actions.',
    bullets: [
      'All configured conditions use AND logic — if any check does not match, the run completes as Skipped without alerting anyone.',
      'You can combine event facts (such as Failed delivery count) with workspace readiness checks (such as Eligible unassigned deliveries).',
    ],
    guideSectionId: 'automations',
    guideLinkLabel: 'View available condition rules',
  },
  'automation-dry-run': {
    title: 'Dry-Run Simulation vs Live Runs',
    summary:
      'Test any workflow against sample events or your real current workspace with zero saved side effects.',
    bullets: [
      'Sample Event mode simulates a representative operational event immediately; Workspace Data mode evaluates your actual live orders and trucks right now.',
      'Neither test mode posts live notifications, writes execution records, or allocates deliveries.',
      'In the interactive Demo Workspace, you can test and customize workflows locally in your browser without modifying shared demo data.',
    ],
    guideSectionId: 'automations',
    guideLinkLabel: 'Explore simulation & testing',
  },
};

export interface GlossaryTerm {
  term: string;
  definition: string;
  relatedSectionId: GuideSectionId;
}

export const GLOSSARY_TERMS: readonly GlossaryTerm[] = [
  {
    term: 'Delivery',
    definition:
      'A single customer order moving from a pickup address to a delivery address, carrying total weight computed from cargo items or direct weight entry.',
    relatedSectionId: 'delivery-management',
  },
  {
    term: 'Load Plan',
    definition:
      'A scheduled trip pairing one truck, an optional driver (required before dispatch), an operating date, and an ordered set of deliveries.',
    relatedSectionId: 'load-planning',
  },
  {
    term: 'Payload Capacity',
    definition:
      'The maximum safe cargo weight (in kg) registered for a truck. LoadFlow blocks creating, editing, or dispatching any load exceeding this limit.',
    relatedSectionId: 'load-planning',
  },
  {
    term: 'Capacity Utilization',
    definition:
      'The percentage of a truck’s payload capacity used by the combined weight of deliveries currently allocated to a load plan.',
    relatedSectionId: 'load-planning',
  },
  {
    term: 'Dispatch',
    definition:
      'Moving a Ready load plan to Dispatched when a vehicle departs. It locks the manifest, marks stops In Transit, and sets the truck to In Use and driver to On Trip.',
    relatedSectionId: 'load-lifecycle',
  },
  {
    term: 'Resource Conflict',
    definition:
      'A scheduling overlap where the same truck or driver is already assigned to another active load plan on the same operating date or still active on the road.',
    relatedSectionId: 'dispatch-scheduling',
  },
  {
    term: 'Operational Exception',
    definition:
      'A live, automatically derived issue needing dispatcher attention — such as a missing driver, overdue stop, conflict, or Failed/Returned delivery awaiting follow-up.',
    relatedSectionId: 'operational-monitoring',
  },
  {
    term: 'Delivery Attempt',
    definition:
      'A permanent record capturing what happened at a specific stop on a specific load plan (Delivered, Failed Attempt, Returned, or Not Attempted) with timestamp and optional notes.',
    relatedSectionId: 'execution-recovery',
  },
  {
    term: 'Reconciliation',
    definition:
      'The end-of-run check that confirms every non-cancelled stop has a recorded outcome before closing a Dispatched load plan and freeing its truck and driver.',
    relatedSectionId: 'execution-recovery',
  },
  {
    term: 'Recovery',
    definition:
      'Deciding what happens next for a Failed or Returned delivery after load closure — either Reopen for Re-planning or Cancel Delivery.',
    relatedSectionId: 'execution-recovery',
  },
  {
    term: 'Re-planning',
    definition:
      'Moving a reopened delivery back into Pending status so it can be allocated onto a new load plan while keeping all previous attempt history intact.',
    relatedSectionId: 'execution-recovery',
  },
  {
    term: 'Tracking Milestone',
    definition:
      'A customer-visible status timestamp on a shipment tracking link (such as Assigned, In Transit, Delivered, or a schedule notice), recorded by LoadFlow rather than live GPS.',
    relatedSectionId: 'customer-tracking',
  },
  {
    term: 'Workflow Automation',
    definition:
      'A structured WHEN -> IF -> THEN rule built in LoadFlow Studio that responds to committed operational events with approved, non-destructive actions.',
    relatedSectionId: 'automations',
  },
  {
    term: 'Load Proposal',
    definition:
      'A reviewable multi-truck capacity allocation preview generated by an automation without reserving trucks or assigning deliveries until a dispatcher reviews it.',
    relatedSectionId: 'automations',
  },
  {
    term: 'Dry-Run Simulation',
    definition:
      'A zero-mutation workflow test showing step-by-step condition evaluations and previewed action outputs using either sample events or live workspace counts.',
    relatedSectionId: 'automations',
  },
] as const;

export interface OnboardingWorkspaceMetrics {
  totalTrucks: number;
  totalDrivers: number;
  totalDeliveries: number;
  totalPlans: number;
  dispatchedOrCompletedPlans: number;
  recordedAttemptsCount: number;
  reconciledPlansCount: number;
}

export interface OnboardingStepState {
  id: string;
  stepNumber: number;
  title: string;
  description: string;
  href: string;
  actionLabel: string;
  secondaryHref?: string;
  secondaryLabel?: string;
  completed: boolean;
}

export interface OnboardingProgressSummary {
  steps: OnboardingStepState[];
  completedCount: number;
  totalCount: number;
  percentComplete: number;
  isComplete: boolean;
  nextStep: OnboardingStepState | null;
}

export function computeOnboardingProgress(
  metrics: OnboardingWorkspaceMetrics
): OnboardingProgressSummary {
  const steps: OnboardingStepState[] = [
    {
      id: 'add-truck',
      stepNumber: 1,
      title: 'Add your first truck',
      description: 'Register a vehicle with plate number and max payload capacity (kg).',
      href: '/trucks/new',
      actionLabel: 'Add Truck',
      completed: metrics.totalTrucks > 0,
    },
    {
      id: 'add-driver',
      stepNumber: 2,
      title: 'Add your first driver',
      description: 'Drivers are required before a load plan can transition from Ready to Dispatched.',
      href: '/drivers/new',
      actionLabel: 'Add Driver',
      completed: metrics.totalDrivers > 0,
    },
    {
      id: 'add-deliveries',
      stepNumber: 3,
      title: 'Create or import deliveries',
      description: 'Enter customer orders individually or import a batch CSV spreadsheet.',
      href: '/deliveries/new',
      actionLabel: 'New Delivery',
      secondaryHref: '/import',
      secondaryLabel: 'Import CSV',
      completed: metrics.totalDeliveries > 0,
    },
    {
      id: 'create-plan',
      stepNumber: 4,
      title: 'Build your first load plan',
      description: 'Allocate pending deliveries onto an available truck within payload limits.',
      href: '/loads/new',
      actionLabel: 'Create Load Plan',
      completed: metrics.totalPlans > 0,
    },
    {
      id: 'dispatch-load',
      stepNumber: 5,
      title: 'Mark ready & dispatch a load',
      description: 'Lock the manifest, assign a driver, and send the truck out on the Dispatch Board.',
      href: '/dispatch',
      actionLabel: 'Open Dispatch Board',
      completed: metrics.dispatchedOrCompletedPlans > 0,
    },
    {
      id: 'record-outcomes',
      stepNumber: 6,
      title: 'Record delivery outcomes',
      description: 'Confirm stops Delivered or capture Failed Attempt / Returned reasons on the load page.',
      href: '/loads',
      actionLabel: 'Open Load Plans',
      completed: metrics.recordedAttemptsCount > 0,
    },
    {
      id: 'reconcile-load',
      stepNumber: 7,
      title: 'Reconcile and close the load',
      description: 'Close out the dispatched run once every stop is resolved to release truck and driver.',
      href: '/loads',
      actionLabel: 'Review Load Plans',
      completed: metrics.reconciledPlansCount > 0,
    },
  ];

  const completedCount = steps.filter((s) => s.completed).length;
  const totalCount = steps.length;
  const percentComplete = Math.round((completedCount / totalCount) * 100);
  const nextStep = steps.find((s) => !s.completed) ?? null;

  return {
    steps,
    completedCount,
    totalCount,
    percentComplete,
    isComplete: completedCount === totalCount,
    nextStep,
  };
}
