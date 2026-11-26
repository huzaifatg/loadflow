'use client';

// Interactive, illustrative product workbench based directly on LoadFlow's
// real workspace navigation, load-plan lifecycle (Draft → Ready → Dispatched → Completed),
// weight capacity checks (kg), CSV import validation, and customer tracking pages.
// Every screen uses labeled sample data with zero fabricated metrics, GPS telemetry,
// or street-level routing.

import React, { useState } from 'react';
import {
  AlertTriangle,
  BoxesIcon,
  Calendar,
  CheckCircle2,
  Circle,
  ClipboardList,
  FileSpreadsheet,
  FileUp,
  Kanban,
  LayoutDashboard,
  Link2,
  MapPin,
  Package,
  Scale,
  SlidersHorizontal,
  Sparkles,
  Truck,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type ShowcaseTabId = 'dispatch' | 'load-plan' | 'csv-import' | 'tracking';

interface ShowcaseTab {
  id: ShowcaseTabId;
  label: string;
  sidebarActive?: string;
  caption: string;
}

const TABS: ShowcaseTab[] = [
  {
    id: 'dispatch',
    label: 'Dispatch Board',
    sidebarActive: 'Dispatch Board',
    caption:
      'Spot unassigned orders, active loads, and same-day truck or driver conflicts side by side.',
  },
  {
    id: 'load-plan',
    label: 'Load Planning',
    sidebarActive: 'Load Plans',
    caption:
      'Pack multi-stop runs against each vehicle’s payload limit (kg) before locking a run for dispatch.',
  },
  {
    id: 'csv-import',
    label: 'CSV Import',
    sidebarActive: 'CSV Import',
    caption:
      'Map daily order spreadsheets, preview row validation, and fix missing dates before committing.',
  },
  {
    id: 'tracking',
    label: 'Customer Tracking',
    caption:
      'Share a revocable tracking link so customers follow dispatcher-posted milestones without calling.',
  },
];

const SIDEBAR_GROUPS = [
  {
    title: 'Overview',
    items: [
      { label: 'Dashboard', icon: LayoutDashboard },
      { label: 'Dispatch Board', icon: Kanban },
      { label: 'Dispatch Calendar', icon: Calendar },
    ],
  },
  {
    title: 'Operations',
    items: [
      { label: 'Load Plans', icon: ClipboardList },
      { label: 'Deliveries', icon: Package },
      { label: 'Recommendations', icon: Sparkles },
      { label: 'Load Optimizer', icon: SlidersHorizontal },
      { label: 'CSV Import', icon: FileUp },
    ],
  },
  {
    title: 'Fleet',
    items: [
      { label: 'Trucks', icon: Truck },
      { label: 'Drivers', icon: Users },
    ],
  },
];

function MiniCapacityBar({
  used,
  max,
  tone = 'cobalt',
}: {
  used: number;
  max: number;
  tone?: 'cobalt' | 'emerald' | 'slate';
}) {
  const pct = Math.min(100, Math.round((used / max) * 100));
  const fillClass =
    tone === 'emerald'
      ? 'bg-success-600'
      : tone === 'slate'
        ? 'bg-gray-500'
        : 'bg-primary-600';

  return (
    <div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
        <div
          className={cn('h-full rounded-full transition-[width] duration-300', fillClass)}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] tabular-nums text-editorial-muted">
        <span>
          {used.toLocaleString('en-US')} / {max.toLocaleString('en-US')} kg
        </span>
        <span>{pct}%</span>
      </div>
    </div>
  );
}

function DispatchBoardView() {
  const columns = [
    {
      label: 'Unassigned',
      count: 2,
      tone: 'text-editorial-muted',
      cards: [
        {
          id: 'ORD-2061',
          title: 'Harbor Fresh Foods',
          meta: '1,240 kg · due today',
          tag: 'Needs vehicle',
          alert: true,
        },
        {
          id: 'ORD-2064',
          title: 'Kestrel Building Supply',
          meta: '3,600 kg · tomorrow',
          tag: 'Pending',
          alert: false,
        },
      ],
    },
    {
      label: 'Draft',
      count: 1,
      tone: 'text-editorial-muted',
      cards: [
        {
          id: 'LP-2042',
          title: 'Sprinter Van 02 · R. Chen',
          meta: '2 stops assigned',
          used: 1450,
          max: 1800,
          barTone: 'slate' as const,
        },
      ],
    },
    {
      label: 'Ready',
      count: 1,
      tone: 'text-primary-700',
      cards: [
        {
          id: 'LP-2041',
          title: 'Box Truck 01 · J. Rodriguez',
          meta: '4 stops · locked for depot load',
          used: 5640,
          max: 8000,
          barTone: 'cobalt' as const,
        },
      ],
    },
    {
      label: 'Dispatched',
      count: 1,
      tone: 'text-success-700',
      cards: [
        {
          id: 'LP-2039',
          title: 'Flatbed 03 · M. Santos',
          meta: '5 stops · out for delivery',
          used: 12800,
          max: 15000,
          barTone: 'emerald' as const,
        },
      ],
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-editorial-ink">Dispatch Board</h3>
          <p className="text-xs text-editorial-muted">
            Daily queue across unassigned orders and active vehicle runs
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-editorial-muted">
          <span className="rounded-md border border-editorial-border bg-white px-2.5 py-1">
            2 unassigned
          </span>
          <span className="rounded-md border border-editorial-border bg-white px-2.5 py-1">
            3 load plans
          </span>
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-warning-200 bg-warning-50 px-3.5 py-2.5 text-xs text-warning-900">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-700" aria-hidden />
        <span>
          <strong className="font-semibold">Same-day conflict:</strong> Driver M. Santos is
          scheduled on both Flatbed 03 (LP-2039) and afternoon standby on the same date.
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {columns.map((col) => (
          <div
            key={col.label}
            className="min-w-0 rounded-xl border border-editorial-border bg-white p-3"
          >
            <div className="mb-3 flex items-center justify-between">
              <span
                className={cn(
                  'font-mono text-[10px] font-medium uppercase tracking-wider',
                  col.tone
                )}
              >
                {col.label}
              </span>
              <span className="rounded bg-editorial-subtle px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-editorial-muted">
                {col.count}
              </span>
            </div>

            <div className="space-y-2.5">
              {col.cards.map((card) => (
                <div
                  key={card.id}
                  className="rounded-lg border border-editorial-border bg-[#fcfcfa] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-editorial-muted">{card.id}</span>
                    {'tag' in card && card.tag && (
                      <span
                        className={cn(
                          'rounded px-1.5 py-0.5 text-[10px] font-medium',
                          card.alert
                            ? 'bg-danger-50 text-danger-700'
                            : 'bg-editorial-subtle text-editorial-muted'
                        )}
                      >
                        {card.tag}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 truncate text-xs font-semibold text-editorial-ink">
                    {card.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-editorial-muted">{card.meta}</p>
                  {'used' in card && card.used !== undefined && card.max !== undefined && (
                    <div className="mt-2.5">
                      <MiniCapacityBar
                        used={card.used}
                        max={card.max}
                        tone={card.barTone}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function LoadPlanView() {
  const lifecycle = ['Draft', 'Ready', 'Dispatched', 'Completed'];
  const stops = [
    { ref: 'ORD-2061', customer: 'Harbor Fresh Foods', weight: 1240, window: '08:30 target' },
    { ref: 'ORD-2062', customer: 'Northside Café Group', weight: 1180, window: '10:00 target' },
    { ref: 'ORD-2063', customer: 'Riverside Grocers', weight: 1070, window: '12:30 target' },
    { ref: 'ORD-2065', customer: 'Metro Hardware Depot', weight: 2150, window: '14:30 target' },
  ];
  const totalWeight = stops.reduce((sum, s) => sum + s.weight, 0);
  const maxWeight = 8000;
  const remaining = maxWeight - totalWeight;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-editorial-muted">LP-2041</span>
            <h3 className="text-sm font-semibold text-editorial-ink">
              Box Truck 01 · Morning Wholesale Run
            </h3>
          </div>
          <p className="mt-0.5 text-xs text-editorial-muted">
            Assigned driver: J. Rodriguez · Scheduled dispatch from Central Depot
          </p>
        </div>

        <ol className="flex flex-wrap items-center gap-1" aria-label="Load plan lifecycle">
          {lifecycle.map((stage) => {
            const isCurrent = stage === 'Ready';
            const isDone = stage === 'Draft';
            return (
              <li
                key={stage}
                className={cn(
                  'rounded-md border px-2 py-1 font-mono text-[10px] font-medium uppercase tracking-wider',
                  isCurrent
                    ? 'border-primary-600 bg-primary-600 text-white'
                    : isDone
                      ? 'border-editorial-border bg-white text-editorial-muted'
                      : 'border-editorial-border bg-editorial-subtle/60 text-gray-400'
                )}
              >
                {stage}
              </li>
            );
          })}
        </ol>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-editorial-border bg-white p-4 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-editorial-ink">
              Assigned Deliveries ({stops.length} stops)
            </span>
            <span className="font-mono text-[11px] tabular-nums text-editorial-muted">
              {totalWeight.toLocaleString('en-US')} kg total
            </span>
          </div>

          <ol className="divide-y divide-editorial-border rounded-lg border border-editorial-border">
            {stops.map((stop, idx) => (
              <li
                key={stop.ref}
                className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-editorial-subtle font-mono text-[10px] font-medium text-editorial-muted">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-editorial-ink">{stop.customer}</p>
                    <p className="font-mono text-[10px] text-editorial-muted">
                      {stop.ref} · {stop.window}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-xs tabular-nums text-editorial-ink">
                  {stop.weight.toLocaleString('en-US')} kg
                </span>
              </li>
            ))}
          </ol>
        </div>

        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-editorial-border bg-white p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-editorial-ink">
              <Scale className="h-3.5 w-3.5 text-primary-600" aria-hidden />
              Payload Check
            </div>
            <div className="mt-3">
              <MiniCapacityBar used={totalWeight} max={maxWeight} tone="cobalt" />
            </div>
            <p className="mt-2.5 text-xs text-editorial-muted">
              <span className="font-mono font-medium tabular-nums text-editorial-ink">
                {remaining.toLocaleString('en-US')} kg
              </span>{' '}
              remaining before reaching Box Truck 01 payload limit.
            </p>
          </div>

          <div className="rounded-xl border border-editorial-border bg-white p-4">
            <p className="text-xs font-semibold text-editorial-ink">Pre-Dispatch Checks</p>
            <ul className="mt-3 space-y-2 text-xs text-editorial-muted">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success-600" aria-hidden />
                Payload weight within 8,000 kg capacity
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success-600" aria-hidden />
                Driver J. Rodriguez marked available
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success-600" aria-hidden />
                Zero conflicting truck assignments
              </li>
            </ul>
            <p className="mt-3 border-t border-editorial-border pt-2.5 text-[11px] text-editorial-muted">
              Capacity-based weight checks and allocation — does not compute street-level routing.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function CsvImportView() {
  const mappings = [
    'order_ref → Order #',
    'customer → Recipient',
    'weight_kg → Payload (kg)',
    'due_date → Target Date',
  ];
  const rows = [
    {
      ref: 'ORD-2070',
      customer: 'Cedar Valley Bakery',
      weight: '820 kg',
      date: '2026-11-27',
      valid: true,
      note: 'Ready to import',
    },
    {
      ref: 'ORD-2071',
      customer: 'Alder Ridge Distributors',
      weight: '2,450 kg',
      date: '2026-11-27',
      valid: true,
      note: 'Ready to import',
    },
    {
      ref: 'ORD-2072',
      customer: 'Pinecrest Cold Storage',
      weight: '1,640 kg',
      date: '—',
      valid: false,
      note: 'Missing target date',
    },
    {
      ref: 'ORD-2073',
      customer: 'Beacon Industrial Supply',
      weight: '3,100 kg',
      date: '2026-11-28',
      valid: true,
      note: 'Ready to import',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="h-4 w-4 text-primary-600" aria-hidden />
          <div>
            <h3 className="text-sm font-semibold text-editorial-ink">morning-orders-26nov.csv</h3>
            <p className="text-xs text-editorial-muted">
              Validate columns and weights before adding deliveries to your queue
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
          <span className="rounded-md border border-success-200 bg-success-50 px-2.5 py-1 text-success-800">
            13 valid rows
          </span>
          <span className="rounded-md border border-warning-200 bg-warning-50 px-2.5 py-1 text-warning-800">
            1 needs review
          </span>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {mappings.map((m) => (
          <span
            key={m}
            className="rounded-md border border-editorial-border bg-white px-2.5 py-1 font-mono text-[11px] text-editorial-muted"
          >
            {m}
          </span>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-editorial-border bg-white">
        <table className="w-full min-w-[520px] text-left text-xs">
          <thead className="border-b border-editorial-border bg-editorial-subtle/50 font-mono text-[10px] uppercase tracking-wider text-editorial-muted">
            <tr>
              <th className="px-3.5 py-2.5 font-medium">Order #</th>
              <th className="px-3.5 py-2.5 font-medium">Recipient</th>
              <th className="px-3.5 py-2.5 font-medium">Weight</th>
              <th className="px-3.5 py-2.5 font-medium">Target Date</th>
              <th className="px-3.5 py-2.5 font-medium">Validation</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-editorial-border">
            {rows.map((row) => (
              <tr key={row.ref}>
                <td className="px-3.5 py-2.5 font-mono text-[11px] text-editorial-muted">
                  {row.ref}
                </td>
                <td className="px-3.5 py-2.5 font-medium text-editorial-ink">{row.customer}</td>
                <td className="px-3.5 py-2.5 font-mono text-[11px] tabular-nums text-editorial-ink">
                  {row.weight}
                </td>
                <td className="px-3.5 py-2.5 font-mono text-[11px] text-editorial-muted">
                  {row.date}
                </td>
                <td className="px-3.5 py-2.5">
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium',
                      row.valid
                        ? 'bg-success-50 text-success-700'
                        : 'bg-warning-50 text-warning-800'
                    )}
                  >
                    {row.note}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CustomerTrackingView() {
  const milestones = [
    { label: 'Order received', detail: 'Recorded in Northwind queue', done: true },
    { label: 'Scheduled for delivery', detail: 'Allocated to Box Truck 01', done: true },
    {
      label: 'Out for delivery',
      detail: 'Dispatched from depot at 08:15',
      done: true,
      current: true,
    },
    { label: 'Delivered', detail: 'Awaiting dispatcher completion mark', done: false },
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-editorial-border bg-white px-3.5 py-2.5 text-xs">
        <span className="inline-flex min-w-0 items-center gap-2 font-mono text-[11px] text-editorial-muted">
          <Link2 className="h-3.5 w-3.5 shrink-0 text-primary-600" aria-hidden />
          <span className="truncate">loadflow.app/track/trk_9x4m8p...</span>
        </span>
        <span className="rounded bg-editorial-subtle px-2 py-0.5 font-mono text-[10px] text-editorial-muted">
          Revocable · Single delivery scope
        </span>
      </div>

      <div className="rounded-xl border border-editorial-border bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-editorial-border pb-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-editorial-muted">
              Shipment Update · Northwind Distribution
            </p>
            <h3 className="mt-1 text-base font-semibold text-editorial-ink">
              Harbor Fresh Foods
            </h3>
            <p className="mt-0.5 text-xs text-editorial-muted">
              ORD-2061 · 1,240 kg · Estimated arrival today, 14:00–16:00
            </p>
          </div>
          <span className="rounded-full border border-primary-200 bg-primary-50 px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-wider text-primary-700">
            In Transit
          </span>
        </div>

        <ol className="mt-4 space-y-3">
          {milestones.map((m) => (
            <li key={m.label} className="flex items-start gap-3 text-xs">
              {m.done ? (
                <CheckCircle2
                  className={cn(
                    'mt-0.5 h-4 w-4 shrink-0',
                    m.current ? 'text-primary-600' : 'text-success-600'
                  )}
                  aria-hidden
                />
              ) : (
                <Circle className="mt-0.5 h-4 w-4 shrink-0 text-gray-300" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    'font-medium',
                    m.done ? 'text-editorial-ink' : 'text-gray-400'
                  )}
                >
                  {m.label}
                </p>
                <p className="text-[11px] text-editorial-muted">{m.detail}</p>
              </div>
            </li>
          ))}
        </ol>

        <p className="mt-4 flex items-center gap-1.5 border-t border-editorial-border pt-3 text-[11px] text-editorial-muted">
          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
          Updates are posted by the dispatch team (no external driver login or GPS hardware required)
        </p>
      </div>
    </div>
  );
}

export function ProductShowcase() {
  const [activeTabId, setActiveTabId] = useState<ShowcaseTabId>('dispatch');
  const activeTab = TABS.find((t) => t.id === activeTabId) ?? TABS[0];

  function handleTabKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const idx = TABS.findIndex((t) => t.id === activeTabId);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveTabId(TABS[(idx + 1) % TABS.length].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveTabId(TABS[(idx - 1 + TABS.length) % TABS.length].id);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      {/* Interactive view selector */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="LoadFlow workspace views"
          onKeyDown={handleTabKeyDown}
          className="inline-flex max-w-full items-center gap-1 overflow-x-auto hide-scrollbar rounded-xl border border-editorial-border bg-white p-1 shadow-2xs"
        >
          {TABS.map((tab) => {
            const selected = tab.id === activeTabId;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`showcase-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`showcase-panel-${tab.id}`}
                onClick={() => setActiveTabId(tab.id)}
                className={cn(
                  'shrink-0 cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 sm:text-[13px]',
                  selected
                    ? 'bg-[#0b1220] text-white shadow-2xs'
                    : 'text-editorial-muted hover:bg-editorial-subtle hover:text-editorial-ink'
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <span className="self-start font-mono text-[11px] text-editorial-muted sm:self-auto">
          Illustrative workspace · Sample data
        </span>
      </div>

      {/* Product Stage Frame */}
      <div
        role="tabpanel"
        id={`showcase-panel-${activeTab.id}`}
        aria-labelledby={`showcase-tab-${activeTab.id}`}
        className="overflow-hidden rounded-2xl border border-editorial-border-strong bg-white shadow-[0_24px_60px_-24px_rgba(11,18,32,0.16),0_2px_8px_rgba(11,18,32,0.04)]"
      >
        <div className="flex min-h-[420px]">
          {activeTab.sidebarActive && (
            <aside
              aria-hidden
              className="hidden w-[210px] shrink-0 flex-col border-r border-white/10 bg-[#0b1220] p-3.5 text-gray-300 select-none lg:flex"
            >
              <div className="flex items-center gap-2.5 border-b border-white/10 pb-3">
                <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary-600 text-white">
                  <BoxesIcon className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold tracking-tight text-white">LoadFlow</p>
                  <p className="truncate text-[10px] text-gray-400">Northwind Dist.</p>
                </div>
              </div>

              <div className="mt-3 space-y-4">
                {SIDEBAR_GROUPS.map((group) => (
                  <div key={group.title}>
                    <p className="mb-1.5 px-2 text-[9px] font-semibold uppercase tracking-wider text-gray-500">
                      {group.title}
                    </p>
                    <ul className="space-y-0.5">
                      {group.items.map((item) => {
                        const isActive = item.label === activeTab.sidebarActive;
                        return (
                          <li
                            key={item.label}
                            className={cn(
                              'flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px] font-medium',
                              isActive ? 'bg-white/10 text-white' : 'text-gray-400'
                            )}
                          >
                            <item.icon
                              className={cn(
                                'h-3.5 w-3.5 shrink-0',
                                isActive ? 'text-primary-400' : 'text-gray-500'
                              )}
                            />
                            <span className="truncate">{item.label}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </aside>
          )}

          <div className="min-w-0 flex-1 bg-[#f7f8fa] p-4 sm:p-6">
            {activeTabId === 'dispatch' && <DispatchBoardView />}
            {activeTabId === 'load-plan' && <LoadPlanView />}
            {activeTabId === 'csv-import' && <CsvImportView />}
            {activeTabId === 'tracking' && <CustomerTrackingView />}
          </div>
        </div>
      </div>

      {/* Plain-language explanatory bar */}
      <p className="mt-3.5 text-center text-sm text-editorial-muted">{activeTab.caption}</p>
    </div>
  );
}
