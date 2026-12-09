'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Search,
  X,
  Package,
  Truck,
  Kanban,
  CheckCircle2,
  Scale,
  AlertTriangle,
  Share2,
  Shield,
  BookOpen,
  ArrowRight,
  GitBranch,
  Layers,
  Clock,
  Workflow,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import {
  GUIDE_SECTIONS,
  GLOSSARY_TERMS,
  type GuideSectionId,
} from '@/lib/guidance/help-content';
import { cn } from '@/lib/utils';

function SectionCard({
  id,
  stepLabel,
  title,
  subtitle,
  icon: Icon,
  ctaHref,
  ctaLabel,
  children,
}: {
  id: GuideSectionId;
  stepLabel?: string;
  title: string;
  subtitle: string;
  icon: React.ElementType;
  ctaHref?: string;
  ctaLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20">
      <Card className="overflow-hidden">
        <div className="border-b border-gray-100 bg-gray-50/60 px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gray-200/80 bg-white text-primary-600 shadow-2xs">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              {stepLabel && (
                <p className="text-[10px] font-semibold uppercase tracking-wider text-primary-600">
                  {stepLabel}
                </p>
              )}
              <h2 className="text-base font-bold text-gray-900">{title}</h2>
              <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>
            </div>
          </div>
          {ctaHref && ctaLabel && (
            <Link
              href={ctaHref}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:border-primary-300 hover:text-primary-600 transition-colors shrink-0 self-start sm:self-auto"
            >
              <span>{ctaLabel}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>
        <div className="p-6 text-sm text-gray-600 space-y-5 leading-relaxed">
          {children}
        </div>
      </Card>
    </section>
  );
}

function SubBlock({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <h3 className="text-xs font-bold uppercase tracking-wider text-gray-800">
        {title}
      </h3>
      <div className="text-sm text-gray-600 space-y-1.5">{children}</div>
    </div>
  );
}

export function GuideExplorer() {
  const [query, setQuery] = useState('');
  const normalizedQuery = query.trim().toLowerCase();

  const matchingGlossaryTerms = useMemo(() => {
    if (!normalizedQuery) return GLOSSARY_TERMS;
    return GLOSSARY_TERMS.filter(
      (g) =>
        g.term.toLowerCase().includes(normalizedQuery) ||
        g.definition.toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery]);

  const visibleSectionIds = useMemo(() => {
    if (!normalizedQuery) {
      return new Set<GuideSectionId>(GUIDE_SECTIONS.map((s) => s.id));
    }
    const matched = new Set<GuideSectionId>();
    for (const section of GUIDE_SECTIONS) {
      const hay = [
        section.title,
        section.shortTitle,
        section.summary,
        ...section.keywords,
      ]
        .join(' ')
        .toLowerCase();
      if (hay.includes(normalizedQuery)) {
        matched.add(section.id);
      }
    }
    if (matchingGlossaryTerms.length > 0) {
      matched.add('glossary');
    }
    return matched;
  }, [normalizedQuery, matchingGlossaryTerms.length]);

  const isVisible = (id: GuideSectionId) => visibleSectionIds.has(id);

  return (
    <div className="space-y-6">
      {/* Top search & mobile jump strip */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter topics or glossary terms (e.g. optimizer, reconciliation, returned, csv, roles)..."
              aria-label="Search LoadFlow guide"
              className="h-9 w-full rounded-lg border border-gray-200 bg-gray-50/70 pl-9 pr-9 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary-500 focus:bg-white focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear guide filter"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <span className="text-xs font-medium text-gray-500 shrink-0">
            Showing {visibleSectionIds.size} of {GUIDE_SECTIONS.length} sections
          </span>
        </div>

        {/* Horizontal jump chips for mobile/tablet */}
        <nav
          aria-label="Guide section links"
          className="flex flex-wrap gap-1.5 lg:hidden"
        >
          {GUIDE_SECTIONS.filter((s) => isVisible(s.id)).map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              className="rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-medium text-gray-700 hover:border-primary-300 hover:bg-primary-50/40 hover:text-primary-700 transition-colors"
            >
              {section.shortTitle}
            </a>
          ))}
        </nav>
      </Card>

      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Sticky desktop section index */}
        <aside
          aria-label="Guide Contents"
          className="hidden lg:block w-60 shrink-0 sticky top-20 rounded-xl border border-gray-200 bg-white p-3 shadow-2xs"
        >
          <p className="px-2.5 pb-2 text-[10px] font-bold uppercase tracking-wider text-gray-400">
            On This Page
          </p>
          <nav className="space-y-0.5">
            {GUIDE_SECTIONS.map((section) => {
              const active = isVisible(section.id);
              return (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  className={cn(
                    'block rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                    active
                      ? 'text-gray-700 hover:bg-gray-50 hover:text-primary-600'
                      : 'text-gray-300 pointer-events-none'
                  )}
                >
                  {section.shortTitle}
                </a>
              );
            })}
          </nav>
        </aside>

        {/* Main Guide body */}
        <div className="flex-1 min-w-0 space-y-6 w-full">
          {visibleSectionIds.size === 0 && (
            <Card className="p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-gray-900">
                No Guide sections matched &ldquo;{query}&rdquo;
              </p>
              <p className="text-xs text-gray-500">
                Try broader terms such as deliveries, capacity, optimizer, reconciliation, tracking, or roles.
              </p>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="mt-2 inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-primary-600 hover:border-primary-300 cursor-pointer"
              >
                Reset filter
              </button>
            </Card>
          )}

          {/* 1. Getting Started */}
          {isVisible('getting-started') && (
            <SectionCard
              id="getting-started"
              stepLabel="Stage 1 • Foundation"
              title="Getting Started & Core Operational Workflow"
              subtitle="How LoadFlow connects fleet capacity, customer deliveries, load plans, and post-trip reconciliation"
              icon={BookOpen}
              ctaHref="/dashboard"
              ctaLabel="Open Dashboard"
            >
              <p>
                LoadFlow organizes private fleet operations around three core records inside your company workspace:{' '}
                <strong className="text-gray-900">Trucks</strong> (your carrying capacity),{' '}
                <strong className="text-gray-900">Drivers</strong> (required for road departure), and{' '}
                <strong className="text-gray-900">Deliveries</strong> (customer orders waiting to be shipped).
                You group those deliveries onto <strong className="text-gray-900">Load Plans</strong>, track their departure and delivery outcomes, and close each trip truthfully.
              </p>

              {/* Simple text/arrow flow diagram */}
              <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-2">
                  Daily Operational Sequence
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-gray-800">
                  <span className="rounded-md bg-white border border-gray-200 px-2.5 py-1">1. Fleet Ready</span>
                  <ArrowRight className="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />
                  <span className="rounded-md bg-white border border-gray-200 px-2.5 py-1">2. Deliveries Pending</span>
                  <ArrowRight className="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />
                  <span className="rounded-md bg-white border border-gray-200 px-2.5 py-1">3. Plan (Draft → Ready)</span>
                  <ArrowRight className="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />
                  <span className="rounded-md bg-white border border-gray-200 px-2.5 py-1">4. Dispatch</span>
                  <ArrowRight className="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />
                  <span className="rounded-md bg-white border border-gray-200 px-2.5 py-1">5. Record Outcomes</span>
                  <ArrowRight className="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />
                  <span className="rounded-md bg-white border border-gray-200 px-2.5 py-1">6. Reconcile &amp; Recover</span>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-gray-200 p-3.5 space-y-1">
                  <p className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
                    <Truck className="h-3.5 w-3.5 text-primary-600" aria-hidden="true" />
                    Step 1 — Register Trucks &amp; Drivers
                  </p>
                  <p className="text-xs text-gray-600">
                    Add each vehicle with plate number and max payload weight on{' '}
                    <Link href="/trucks/new" className="font-semibold text-primary-600 hover:underline">
                      Trucks
                    </Link>
                    , and onboard drivers on{' '}
                    <Link href="/drivers/new" className="font-semibold text-primary-600 hover:underline">
                      Drivers
                    </Link>
                    . Trucks marked Maintenance and drivers marked Off Duty are automatically excluded from new load assignments.
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 p-3.5 space-y-1">
                  <p className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
                    <Package className="h-3.5 w-3.5 text-primary-600" aria-hidden="true" />
                    Step 2 — Enter Deliveries &amp; Build First Load
                  </p>
                  <p className="text-xs text-gray-600">
                    Add customer orders via{' '}
                    <Link href="/deliveries/new" className="font-semibold text-primary-600 hover:underline">
                      New Delivery
                    </Link>{' '}
                    or{' '}
                    <Link href="/import" className="font-semibold text-primary-600 hover:underline">
                      CSV Import
                    </Link>
                    , then allocate them onto a truck via{' '}
                    <Link href="/loads/new" className="font-semibold text-primary-600 hover:underline">
                      New Load Plan
                    </Link>
                    .
                  </p>
                </div>
              </div>
            </SectionCard>
          )}

          {/* 2. Delivery Management & CSV Import */}
          {isVisible('delivery-management') && (
            <SectionCard
              id="delivery-management"
              stepLabel="Stage 2 • Orders & Ingestion"
              title="Delivery Management & CSV Import"
              subtitle="Adding cargo weights, scheduling orders, importing spreadsheets safely, and tracking statuses"
              icon={Package}
              ctaHref="/deliveries"
              ctaLabel="Open Deliveries"
            >
              <SubBlock title="What deliveries hold & how weights work">
                <p>
                  Every delivery carries customer name, pickup address, delivery address, optional scheduled target date, notes, and total weight (kg).
                  When you add line items (pallets, cartons, or piece-based cargo) on{' '}
                  <Link href="/deliveries/new" className="font-semibold text-primary-600 hover:underline">
                    New Delivery
                  </Link>
                  , LoadFlow sums line-item weights automatically for capacity validation.
                </p>
              </SubBlock>

              <SubBlock title="How CSV Import & validation rollback work">
                <ol className="list-decimal pl-5 space-y-1">
                  <li>
                    <strong>Upload &amp; Auto-Map:</strong> Upload a spreadsheet on{' '}
                    <Link href="/import" className="font-semibold text-primary-600 hover:underline">
                      Import Deliveries
                    </Link>
                    . LoadFlow inspects headers and maps recognized columns automatically.
                  </li>
                  <li>
                    <strong>Validate &amp; Preview:</strong> Inspect row counts for creates, updates (matched by External ID), warnings, and errors before any record changes.
                  </li>
                  <li>
                    <strong>All-or-Nothing Commit:</strong> Committing writes valid rows together. If an unexpected write failure happens, the import stops as <strong className="text-gray-900">Rolled Back</strong> so no partial batch slips in. Check past uploads anytime on{' '}
                    <Link href="/import/history" className="font-semibold text-primary-600 hover:underline">
                      Import History
                    </Link>
                    .
                  </li>
                </ol>
              </SubBlock>

              <SubBlock title="Saved Views, Filters & Bulk Actions">
                <p>
                  Filter Deliveries by status tab (<code className="text-xs bg-gray-100 px-1 py-0.5 rounded">Pending</code>, <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">Assigned</code>, <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">In Transit</code>, <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">Delivered</code>, <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">Failed</code>, <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">Returned</code>, <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">Cancelled</code>), save custom filter presets via Saved Views, or select checkboxes to reschedule, cancel, archive, or export CSV in bulk. Active in-transit, delivered, or cancelled deliveries are skipped automatically during bulk rescheduling.
                </p>
              </SubBlock>
            </SectionCard>
          )}

          {/* 3. Load Planning */}
          {isVisible('load-planning') && (
            <SectionCard
              id="load-planning"
              stepLabel="Stage 3 • Capacity & Grouping"
              title="Load Planning & Payload Capacity Utilization"
              subtitle="Grouping pending deliveries onto trucks while enforcing payload weight safety limits"
              icon={Scale}
              ctaHref="/loads"
              ctaLabel="Open Load Plans"
            >
              <SubBlock title="What a load plan represents">
                <p>
                  A <strong className="text-gray-900">Load Plan</strong> represents one vehicle run on a specific operating date carrying an ordered stop list.
                  On a <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">DRAFT</code> plan&apos;s detail page, you can search unassigned <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">PENDING</code> deliveries, add or remove stops, reorder sequence, or swap truck and driver.
                </p>
              </SubBlock>

              <SubBlock title="Payload capacity enforcement">
                <p>
                  Every addition or truck swap sums the total allocated cargo weight against the truck&apos;s max payload capacity (kg).
                  If a plan exceeds 100% capacity, LoadFlow blocks saving edits or dispatching until overweight stops are removed or a higher-capacity truck is assigned.
                </p>
              </SubBlock>
            </SectionCard>
          )}

          {/* 4. Comparing Planning Tools */}
          {isVisible('comparing-planning-tools') && (
            <SectionCard
              id="comparing-planning-tools"
              stepLabel="Stage 3B • Choosing the Right Tool"
              title="Manual Planning vs. Smart Recommendations vs. Load Optimizer"
              subtitle="All three tools create editable Draft load plans — pick the one matching your day's workload"
              icon={Layers}
            >
              <div className="overflow-x-auto rounded-lg border border-gray-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 text-[11px] font-semibold uppercase tracking-wider text-gray-500 border-b border-gray-200">
                    <tr>
                      <th className="px-4 py-2.5">Planning Method</th>
                      <th className="px-4 py-2.5">When to Use</th>
                      <th className="px-4 py-2.5">What It Does</th>
                      <th className="px-4 py-2.5">Important Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    <tr>
                      <td className="px-4 py-3 font-semibold text-gray-900 whitespace-nowrap">
                        <Link href="/loads/new" className="text-primary-600 hover:underline">
                          Manual Load Plan
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        You already know which truck, driver, and stops belong together.
                      </td>
                      <td className="px-4 py-3">
                        Creates a Draft plan where you choose the truck, optional driver, date, and allocate specific deliveries.
                      </td>
                      <td className="px-4 py-3 text-gray-500">
                        Full manual control over stop order and pairings.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-semibold text-gray-900 whitespace-nowrap">
                        <Link href="/loads/recommend" className="text-primary-600 hover:underline">
                          Smart Recommendations
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        You have pending deliveries on a target date and want the best single vehicle + driver match.
                      </td>
                      <td className="px-4 py-3">
                        Scores eligible trucks (capacity fit, headroom, availability, workload) and drivers into one Draft plan.
                      </td>
                      <td className="px-4 py-3 text-gray-500">
                        Creates one single-truck Draft plan; leaves oversized overflow for other plans.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-semibold text-gray-900 whitespace-nowrap">
                        <Link href="/loads/optimize" className="text-primary-600 hover:underline">
                          Load Optimizer
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        You have many pending deliveries to distribute across multiple available trucks at once.
                      </td>
                      <td className="px-4 py-3">
                        Weight-packs eligible stops (heaviest first) across available trucks and creates multiple Draft plans.
                      </td>
                      <td className="px-4 py-3 text-gray-700 font-medium">
                        Packs by weight capacity only — does not calculate shortest street driving routes and does not assign drivers yet.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </SectionCard>
          )}

          {/* 5. Load Lifecycle & Action Consequences */}
          {isVisible('load-lifecycle') && (
            <SectionCard
              id="load-lifecycle"
              stepLabel="Stage 4 • Guardrails & Consequences"
              title="Load Plan Lifecycle & High-Consequence Actions"
              subtitle="What changes operationally when you transition loads or archive/delete records"
              icon={GitBranch}
            >
              <div className="rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3 text-xs font-mono text-gray-800">
                DRAFT  ↔  READY  →  DISPATCHED  →  COMPLETED
              </div>

              <ul className="space-y-2.5 text-sm">
                <li>
                  <strong className="text-gray-900">Allocate to DRAFT:</strong> Moves selected <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">PENDING</code> deliveries to <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">ASSIGNED</code> so no other load can claim them at the same time. Removing an item or deleting a Draft/Ready plan returns <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">ASSIGNED</code> stops back to <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">PENDING</code>.
                </li>
                <li>
                  <strong className="text-gray-900">Mark Ready (DRAFT → READY):</strong> Locks stops, truck, and driver before departure. If plans change before leaving the depot, click <strong>Revert to Draft</strong> to unlock editing.
                </li>
                <li>
                  <strong className="text-gray-900">Dispatch (READY → DISPATCHED):</strong> Permanent trip commitment — plan can no longer be reverted or deleted. Moves allocated deliveries to <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">IN_TRANSIT</code>, sets truck to <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">IN_USE</code>, and sets driver to <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">ON_TRIP</code>. Requires an assigned available driver, at least 1 delivery, valid capacity, and zero resource conflicts.
                </li>
                <li>
                  <strong className="text-gray-900">Reconcile &amp; Close (DISPATCHED → COMPLETED):</strong> Blocked until every non-cancelled stop has a recorded execution outcome. Closes the load, saves summary counts, and frees the truck/driver (unless committed on another active Dispatched load).
                </li>
                <li>
                  <strong className="text-gray-900">Deleting, Archiving &amp; Cancelling:</strong> Deliveries with load plan allocations or attempt history cannot be deleted (cancel or archive instead after active runs close). Dispatched/Completed plans cannot be deleted so trip audit trails remain accurate.
                </li>
              </ul>
            </SectionCard>
          )}

          {/* 6. Dispatch & Scheduling */}
          {isVisible('dispatch-scheduling') && (
            <SectionCard
              id="dispatch-scheduling"
              stepLabel="Stage 5 • Daily & Weekly Coordination"
              title="Dispatch Board, Dispatch Calendar & Conflict Checks"
              subtitle="When to monitor the Dashboard, act on the Dispatch Board, or plan ahead in the Calendar"
              icon={Kanban}
              ctaHref="/dispatch"
              ctaLabel="Open Dispatch Board"
            >
              <div className="overflow-x-auto rounded-lg border border-gray-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 text-[11px] font-semibold uppercase tracking-wider text-gray-500 border-b border-gray-200">
                    <tr>
                      <th className="px-4 py-2.5">Workspace</th>
                      <th className="px-4 py-2.5">Primary Purpose</th>
                      <th className="px-4 py-2.5">Best Used For</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    <tr>
                      <td className="px-4 py-3 font-semibold text-gray-900">
                        <Link href="/dashboard" className="text-primary-600 hover:underline">
                          Dashboard
                        </Link>
                      </td>
                      <td className="px-4 py-3">Company-wide operational overview</td>
                      <td className="px-4 py-3">
                        Morning health check: live pipeline counts, fleet availability, overdue urgency strip, and Exception Center.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-semibold text-gray-900">
                        <Link href="/dispatch" className="text-primary-600 hover:underline">
                          Dispatch Board
                        </Link>
                      </td>
                      <td className="px-4 py-3">Daily execution &amp; fast triage</td>
                      <td className="px-4 py-3">
                        Assigning pending orders to Draft loads, assigning drivers/trucks, resolving readiness blockers, and dispatching runs. Toggle between <em>All Active + Date</em> and <em>Operating Date Only</em>.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-semibold text-gray-900">
                        <Link href="/dispatch/calendar" className="text-primary-600 hover:underline">
                          Dispatch Calendar
                        </Link>
                      </td>
                      <td className="px-4 py-3">Weekly 7-day timeline</td>
                      <td className="px-4 py-3">
                        Checking load commitments across Monday–Sunday, spotting truck/driver double-bookings early, and seeing due unassigned orders per day.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <p className="text-xs text-gray-600">
                <strong>Readiness &amp; Conflict Guards:</strong> LoadFlow automatically inspects whether an active plan is missing a driver, exceeding truck capacity, referencing an unavailable truck/driver, or double-booking a truck/driver on the same day. Critical blockers prevent marking Ready or Dispatching until resolved.
              </p>
            </SectionCard>
          )}

          {/* 7. Execution & Recovery */}
          {isVisible('execution-recovery') && (
            <SectionCard
              id="execution-recovery"
              stepLabel="Stage 6 • Post-Dispatch Truth"
              title="Delivery Execution, Load Reconciliation & Exception Recovery"
              subtitle="Why closing a load and recovering failed shipments are separate steps — and how history is preserved"
              icon={CheckCircle2}
              ctaHref="/loads"
              ctaLabel="View Load Plans"
            >
              <SubBlock title="1. Recording Per-Stop Outcomes">
                <p>
                  Open any <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">DISPATCHED</code> load plan to inspect every stop. Mark successful stops <strong className="text-gray-900">Delivered</strong> individually or via checkboxes + <strong>Confirm Selected Delivered</strong> (bulk confirmation touches only selected stops still <em>Awaiting Outcome</em>). For unsuccessful stops, choose the outcome and a structured reason (such as Recipient Unavailable, Business Closed, Incorrect Address, Delivery Refused, Damaged Goods, Vehicle Issue, Insufficient Time, or Other with detail):
                </p>
                <div className="overflow-x-auto rounded-lg border border-gray-200 mt-2">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50 text-[11px] font-semibold uppercase tracking-wider text-gray-500 border-b border-gray-200">
                      <tr>
                        <th className="px-4 py-2.5">Outcome</th>
                        <th className="px-4 py-2.5">Resulting Delivery Status</th>
                        <th className="px-4 py-2.5">Follow-Up After Load Closure</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-emerald-700">Delivered</td>
                        <td className="px-4 py-2.5 font-mono">DELIVERED</td>
                        <td className="px-4 py-2.5">Complete — no follow-up required; public tracking reflects Delivered.</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-rose-700">Failed Attempt</td>
                        <td className="px-4 py-2.5 font-mono">FAILED</td>
                        <td className="px-4 py-2.5">Surfaces in Exception Center; eligible to Reopen for Re-planning or Cancel.</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-amber-700">Returned Shipment</td>
                        <td className="px-4 py-2.5 font-mono">RETURNED</td>
                        <td className="px-4 py-2.5">Cargo returned to depot; requires inspection acknowledgment before reopening.</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-rose-700">Not Attempted</td>
                        <td className="px-4 py-2.5 font-mono">FAILED</td>
                        <td className="px-4 py-2.5">Route ended before stop was attempted; eligible to reopen onto a new run.</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </SubBlock>

              <SubBlock title="2. Load Plan Status vs. Delivery Status (Reconciliation vs. Recovery)">
                <p>
                  <strong className="text-gray-900">Reconciliation</strong> closes the trip (<code className="text-xs bg-gray-100 px-1 py-0.5 rounded">DISPATCHED → COMPLETED</code>) and frees the truck/driver once every non-cancelled stop has a recorded outcome. A load can be <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">COMPLETED</code> even when individual deliveries remain <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">FAILED</code> or <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">RETURNED</code>. Before closing, dispatchers can still edit a stop outcome (pre-closure edits are audited under Correction History).
                </p>
                <p>
                  <strong className="text-gray-900">Recovery</strong> happens afterward on the Delivery Detail page (or via the Exception Center alert): choose <strong>Reopen for Re-planning</strong> (moves status to <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">PENDING</code> with an optional updated scheduled date so planners can assign it to another load) or <strong>Cancel Delivery</strong>. Shipments marked <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">RETURNED</code> or <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">DAMAGED_GOODS</code> require confirming inspection before reopening. Every previous Attempt <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">#1, #2, ...</code> remains preserved forever alongside new attempts.
                </p>
              </SubBlock>
            </SectionCard>
          )}

          {/* 8. Customer Shipment Tracking */}
          {isVisible('customer-tracking') && (
            <SectionCard
              id="customer-tracking"
              stepLabel="Stage 7 • Customer Visibility"
              title="Customer Shipment Tracking & Privacy Guarantees"
              subtitle="Milestone-based public portals that keep customers informed without exposing private operations"
              icon={Share2}
            >
              <p>
                On any Delivery Detail page, click <strong>Generate Tracking Link</strong> to issue a secure URL (<code className="text-xs bg-gray-100 px-1 py-0.5 rounded">/track/...</code>) that customers can open without logging in. You can set an optional ETA and expiry, add public milestones (In Transit, Arrived at Destination Facility, Out for Delivery, Delay Notice), <strong>Rotate</strong> the link to invalidate old URLs, or <strong>Revoke</strong> access completely.
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3.5 text-xs space-y-1">
                  <p className="font-bold text-emerald-900">What customers CAN see</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-emerald-900/90">
                    <li>Neutral status stage (Assigned, In Transit, Delivered, Attempt Unsuccessful, Returned, Cancelled)</li>
                    <li>Customer-visible milestones &amp; timestamps</li>
                    <li>Origin/destination locations, item summary, and current ETA (cleared automatically after an unsuccessful attempt until rescheduled)</li>
                  </ul>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3.5 text-xs space-y-1">
                  <p className="font-bold text-gray-900">What stays STRICTLY PRIVATE</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-gray-600">
                    <li>Internal execution notes and damage inspection notes</li>
                    <li>Structured failure reason codes or custom details</li>
                    <li>Dispatcher names/emails, vehicle plates, or other company records</li>
                    <li>Live continuous GPS location (LoadFlow uses milestone tracking, not GPS telematics)</li>
                  </ul>
                </div>
              </div>
            </SectionCard>
          )}

          {/* 9. Operational Monitoring */}
          {isVisible('operational-monitoring') && (
            <SectionCard
              id="operational-monitoring"
              stepLabel="Stage 8 • Visibility & Audits"
              title="Dashboard, Exception Center, Notifications & Activity Timelines"
              subtitle="Choosing the right surface when monitoring live work vs. reviewing history"
              icon={AlertTriangle}
            >
              <div className="overflow-x-auto rounded-lg border border-gray-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 text-[11px] font-semibold uppercase tracking-wider text-gray-500 border-b border-gray-200">
                    <tr>
                      <th className="px-4 py-2.5">Signal Type</th>
                      <th className="px-4 py-2.5">Where It Appears</th>
                      <th className="px-4 py-2.5">How It Behaves</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    <tr>
                      <td className="px-4 py-3 font-semibold text-gray-900">Operational Exceptions</td>
                      <td className="px-4 py-3">Dashboard panel &amp; detail page banners</td>
                      <td className="px-4 py-3">
                        Live actionable problems (missing driver, conflict, overdue load, Failed/Returned delivery awaiting recovery). Auto-disappears as soon as you resolve the underlying issue.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-semibold text-gray-900">Notification Center</td>
                      <td className="px-4 py-3">Bell icon in top header bar</td>
                      <td className="px-4 py-3">
                        Combines active Critical/Warning exceptions with recent unread workspace activity; you can mark activity updates as read.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-semibold text-gray-900">Activity Timeline</td>
                      <td className="px-4 py-3">Bottom of Load Plan &amp; Delivery pages</td>
                      <td className="px-4 py-3">
                        Permanent, append-only audit log recording allocations, dispatches, stop outcomes, reconciliations, and tracking events.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </SectionCard>
          )}

          {/* 10. Company & Team Management */}
          {isVisible('company-team') && (
            <SectionCard
              id="company-team"
              stepLabel="Stage 9 • Organization & Access"
              title="Workspaces, Team Roles, Settings & Demo Limits"
              subtitle="Invite-only access control, role capabilities, and keyboard navigation"
              icon={Shield}
              ctaHref="/settings"
              ctaLabel="Open Settings"
            >
              <SubBlock title="Role Permissions inside Invite-Only Workspaces">
                <p>
                  Every user signs into a dedicated company workspace via an administrator invitation. Three roles control workspace management:
                </p>
                <div className="overflow-x-auto rounded-lg border border-gray-200 mt-2">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50 text-[11px] font-semibold uppercase tracking-wider text-gray-500 border-b border-gray-200">
                      <tr>
                        <th className="px-4 py-2.5">Role</th>
                        <th className="px-4 py-2.5">Daily Dispatch &amp; Execution</th>
                        <th className="px-4 py-2.5">Team &amp; Workspace Management</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-gray-900">OWNER</td>
                        <td className="px-4 py-2.5">Full operational access</td>
                        <td className="px-4 py-2.5">Edit company settings; invite Admins or Members; revoke invites; remove Admins/Members.</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-gray-900">ADMIN</td>
                        <td className="px-4 py-2.5">Full operational access</td>
                        <td className="px-4 py-2.5">Invite Members; revoke Member invites; remove Members (cannot manage Owners or other Admins).</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-gray-900">MEMBER</td>
                        <td className="px-4 py-2.5">Full operational access (deliveries, loads, dispatch, execution, recovery)</td>
                        <td className="px-4 py-2.5">Read-only view of team roster; cannot send invitations or remove members.</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </SubBlock>

              <SubBlock title="Demo Workspace & Productivity Shortcuts">
                <ul className="list-disc pl-5 space-y-1 text-xs text-gray-600">
                  <li>
                    <strong>Demo Workspace Rules:</strong> Explore planning, Dispatch Board, recording stop outcomes, reconciliation, and reopening deliveries freely. Destructive actions (deleting trucks/drivers/deliveries/load plans, archiving deliveries, editing company profile, inviting/removing team members, or revoking tracking links) return a demo restriction notice to keep the shared environment intact.
                  </li>
                  <li>
                    <strong>Keyboard Shortcuts:</strong> Press <kbd className="rounded border border-gray-300 bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold">⌘K</kbd> / <kbd className="rounded border border-gray-300 bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold">Ctrl+K</kbd> to open global search &amp; quick commands; press <kbd className="rounded border border-gray-300 bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold">Ctrl+B</kbd> to collapse or reopen the sidebar from anywhere in the workspace.
                  </li>
                </ul>
              </SubBlock>
            </SectionCard>
          )}

          {/* 10B. Automations (LoadFlow Studio) */}
          {isVisible('automations') && (
            <SectionCard
              id="automations"
              stepLabel="Stage 9B • LoadFlow Studio"
              title="Visual Workflow Automations"
              subtitle="Turn recurring dispatch preparation and exception handoffs into structured WHEN → IF → THEN workflows"
              icon={Workflow}
              ctaHref="/automations"
              ctaLabel="Open Automations Studio"
            >
              <SubBlock title="How LoadFlow Studio Works">
                <p>
                  Every automation connects <strong>one Trigger</strong> (an operational event such as CSV Import Completed or Load Reconciled), <strong>zero to five AND Conditions</strong> (real workspace checks such as Eligible unassigned deliveries or Failed delivery count), and <strong>one to three ordered Actions</strong>.
                </p>
              </SubBlock>

              <SubBlock title="Safe, Reviewable Actions Only">
                <ul className="list-disc pl-5 space-y-1 text-xs text-gray-600">
                  <li>
                    <strong>Generate Optimized Load Proposal:</strong> Runs LoadFlow&apos;s multi-truck capacity allocation preview and saves the suggested truck groupings for dispatcher review without modifying active Draft loads or reserving vehicles.
                  </li>
                  <li>
                    <strong>Create Internal Notification:</strong> Posts an alert directly into your workspace Notification Center with deep links back to the triggering record or automation result.
                  </li>
                  <li>
                    <strong>Generate Follow-Up Summary:</strong> Builds a structured post-reconciliation or exception digest summarizing Failed, Returned, and Not Attempted stops needing recovery.
                  </li>
                </ul>
              </SubBlock>

              <SubBlock title="Safeguards, Draft Revisions &amp; Testing">
                <ul className="list-disc pl-5 space-y-1 text-xs text-gray-600">
                  <li>
                    <strong>Dry-Run Simulation:</strong> Click <em>Test Workflow</em> at any time to evaluate every condition step and preview action outputs against sample events or live workspace counts without changing any workspace data.
                  </li>
                  <li>
                    <strong>Draft vs. Active Revision Separation:</strong> Saving edits to a live workflow updates only its draft revision; the previously published active version continues running cleanly until you publish updates.
                  </li>
                  <li>
                    <strong>Zero Auto-Dispatch or Destructive Mutations:</strong> Automations never dispatch trucks, cancel deliveries, rotate tracking links, or delete operational records automatically.
                  </li>
                  <li>
                    <strong>Demo Workspace Experience:</strong> Visitors in the demo workspace can explore built-in templates, customize workflows locally in their browser, and run live dry-run simulations safely while persistent workspace mutations stay disabled.
                  </li>
                </ul>
              </SubBlock>
            </SectionCard>
          )}

          {/* 11. Practical Examples */}
          {isVisible('practical-examples') && (
            <SectionCard
              id="practical-examples"
              stepLabel="Stage 10 • Real-World Scenarios"
              title="Practical End-to-End Examples (Illustrative)"
              subtitle="Sample workflows showing how features work together across a realistic workday"
              icon={Clock}
            >
              <div className="space-y-4">
                <div className="rounded-xl border border-gray-200 p-4 space-y-1.5">
                  <p className="text-xs font-bold text-primary-700 uppercase tracking-wider">
                    Illustrative Example A — Planning a Day&apos;s Deliveries
                  </p>
                  <p className="text-xs text-gray-600">
                    At 7:30 AM, a dispatcher uploads 14 grocery orders via <strong>CSV Import</strong>, inspects the preview, and commits them cleanly as Pending. With three Available box trucks and two Available drivers, they run <strong>Multi-Truck Load Optimizer</strong> to pack 12 orders by weight across two Draft plans, leave two oversized orders for manual splitting, open each Draft plan on the <strong>Dispatch Board</strong> to assign the two drivers, mark both plans <strong>Ready</strong>, and click <strong>Dispatch</strong> once trucks roll out.
                  </p>
                </div>

                <div className="rounded-xl border border-gray-200 p-4 space-y-1.5">
                  <p className="text-xs font-bold text-amber-700 uppercase tracking-wider">
                    Illustrative Example B — Handling a Partially Unsuccessful Run
                  </p>
                  <p className="text-xs text-gray-600">
                    When Box Truck 1 returns with 4 completed stops, 1 stop where the dock closed early (<code className="text-[11px] bg-gray-100 px-1 rounded">Failed Attempt</code> — <em>Business closed</em>), and 1 stop refused due to carton crushing (<code className="text-[11px] bg-gray-100 px-1 rounded">Returned</code> — <em>Damaged goods</em>), the dispatcher confirms the 4 successful stops in bulk, logs the 2 issues with internal notes, and tries <strong>Reconcile &amp; Close Load</strong>. Once all 6 stops have outcomes, closing completes the load and frees the truck/driver. Next morning, the Exception Center highlights both follow-ups: the dispatcher opens the closed-dock delivery, clicks <strong>Reopen for Re-planning</strong> for today&apos;s date (preserving Attempt #1 in history), allocates it to Truck 2, and marks Attempt #2 Delivered later that afternoon.
                  </p>
                </div>

                <div className="rounded-xl border border-gray-200 p-4 space-y-1.5">
                  <p className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
                    Illustrative Example C — Keeping Customers Informed
                  </p>
                  <p className="text-xs text-gray-600">
                    Before dispatching a high-priority medical delivery, the dispatcher generates a customer tracking link on the Delivery Detail page and emails it to the clinic coordinator. When the load dispatches, the portal automatically updates to <em>In Transit</em>. When a traffic delay occurs, the dispatcher records a customer-visible <em>Delay Notice</em> milestone, and after closing the successful stop, the portal switches to <em>Delivered</em> — while keeping driver names and internal depot notes completely invisible.
                  </p>
                </div>
              </div>
            </SectionCard>
          )}

          {/* 12. Glossary */}
          {isVisible('glossary') && (
            <SectionCard
              id="glossary"
              stepLabel="Reference • Vocabulary"
              title="Plain-Language Glossary"
              subtitle="Operational terms used across LoadFlow screens"
              icon={BookOpen}
            >
              <dl className="grid gap-3 sm:grid-cols-2">
                {matchingGlossaryTerms.map((item) => (
                  <div
                    key={item.term}
                    className="rounded-lg border border-gray-200 bg-gray-50/40 p-3.5 space-y-1"
                  >
                    <dt className="text-xs font-bold text-gray-900 flex items-center justify-between gap-2">
                      <span>{item.term}</span>
                      <a
                        href={`#${item.relatedSectionId}`}
                        className="text-[11px] font-medium text-primary-600 hover:underline shrink-0"
                      >
                        Section
                      </a>
                    </dt>
                    <dd className="text-xs text-gray-600 leading-relaxed">
                      {item.definition}
                    </dd>
                  </div>
                ))}
              </dl>
            </SectionCard>
          )}
        </div>
      </div>
    </div>
  );
}
