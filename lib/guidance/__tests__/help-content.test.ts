import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTEXTUAL_HELP,
  GLOSSARY_TERMS,
  GUIDE_SECTIONS,
  computeOnboardingProgress,
} from '../help-content';

const INTERNAL_JARGON_PATTERN = /\b(prisma|supabase|jsonb|postgres|postgresql|rls|sql)\b/i;

describe('Guidance Content Registry & Integrity', () => {
  it('defines unique lowercase kebab-case Guide section IDs covering all core topics', () => {
    const ids = GUIDE_SECTIONS.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length, 'Guide section IDs must be unique');
    for (const section of GUIDE_SECTIONS) {
      assert.match(section.id, /^[a-z0-9-]+$/);
      assert.ok(section.title.length > 3);
      assert.ok(section.summary.length > 10);
    }

    for (const required of [
      'getting-started',
      'delivery-management',
      'load-planning',
      'comparing-planning-tools',
      'load-lifecycle',
      'dispatch-scheduling',
      'execution-recovery',
      'customer-tracking',
      'operational-monitoring',
      'company-team',
      'automations',
      'practical-examples',
      'glossary',
    ]) {
      assert.ok(
        ids.includes(required as (typeof ids)[number]),
        `Missing required Guide section: ${required}`
      );
    }
  });

  it('links every contextual help entry to a valid Guide section and omits internal DB jargon', () => {
    const validIds = new Set<string>(GUIDE_SECTIONS.map((s) => s.id));
    const entries = Object.entries(CONTEXTUAL_HELP);
    assert.ok(entries.length >= 10);

    for (const [topic, item] of entries) {
      assert.ok(item.title.trim().length > 3, `Topic ${topic} missing title`);
      assert.ok(item.summary.trim().length > 10, `Topic ${topic} missing summary`);
      assert.ok(item.bullets.length >= 2, `Topic ${topic} should have >= 2 concise bullets`);
      assert.ok(
        validIds.has(item.guideSectionId),
        `Topic ${topic} references unknown guideSectionId: ${item.guideSectionId}`
      );

      const fullText = [item.title, item.summary, ...item.bullets, item.guideLinkLabel].join(' ');
      assert.equal(
        INTERNAL_JARGON_PATTERN.test(fullText),
        false,
        `Topic ${topic} should not expose developer/database jargon: ${fullText}`
      );
    }
  });

  it('defines plain-language Glossary entries linked to valid Guide sections', () => {
    const validIds = new Set<string>(GUIDE_SECTIONS.map((s) => s.id));
    const expectedTerms = [
      'Delivery',
      'Load Plan',
      'Payload Capacity',
      'Capacity Utilization',
      'Dispatch',
      'Resource Conflict',
      'Operational Exception',
      'Delivery Attempt',
      'Reconciliation',
      'Recovery',
      'Re-planning',
      'Tracking Milestone',
      'Workflow Automation',
      'Load Proposal',
      'Dry-Run Simulation',
    ];

    const terms = GLOSSARY_TERMS.map((g) => g.term);
    for (const expected of expectedTerms) {
      assert.ok(terms.includes(expected), `Missing glossary term: ${expected}`);
    }

    for (const entry of GLOSSARY_TERMS) {
      assert.ok(validIds.has(entry.relatedSectionId));
      assert.ok(entry.definition.trim().length > 15);
      assert.equal(INTERNAL_JARGON_PATTERN.test(entry.definition), false);
    }
  });
});

describe('Onboarding Progress Derivation', () => {
  it('derives zero completion for a blank workspace and suggests adding a truck first', () => {
    const res = computeOnboardingProgress({
      totalTrucks: 0,
      totalDrivers: 0,
      totalDeliveries: 0,
      totalPlans: 0,
      dispatchedOrCompletedPlans: 0,
      recordedAttemptsCount: 0,
      reconciledPlansCount: 0,
    });

    assert.equal(res.completedCount, 0);
    assert.equal(res.totalCount, 7);
    assert.equal(res.percentComplete, 0);
    assert.equal(res.isComplete, false);
    assert.equal(res.nextStep?.id, 'add-truck');
  });

  it('tracks partial progression accurately across actual operational milestones', () => {
    const res = computeOnboardingProgress({
      totalTrucks: 2,
      totalDrivers: 1,
      totalDeliveries: 5,
      totalPlans: 1,
      dispatchedOrCompletedPlans: 1,
      recordedAttemptsCount: 0,
      reconciledPlansCount: 0,
    });

    assert.equal(res.completedCount, 5);
    assert.equal(res.percentComplete, 71);
    assert.equal(res.isComplete, false);
    assert.equal(res.nextStep?.id, 'record-outcomes');
  });

  it('marks onboarding complete only once all 7 milestones are satisfied', () => {
    const res = computeOnboardingProgress({
      totalTrucks: 2,
      totalDrivers: 2,
      totalDeliveries: 10,
      totalPlans: 3,
      dispatchedOrCompletedPlans: 2,
      recordedAttemptsCount: 6,
      reconciledPlansCount: 1,
    });

    assert.equal(res.completedCount, 7);
    assert.equal(res.percentComplete, 100);
    assert.equal(res.isComplete, true);
    assert.equal(res.nextStep, null);
  });
});
