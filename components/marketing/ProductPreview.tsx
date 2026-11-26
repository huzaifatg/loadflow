// Static, illustrative representations of real LoadFlow screens.
// They mirror the actual entities, statuses and labels used in the app
// (load plan lifecycle DRAFT → READY → DISPATCHED → COMPLETED, weight
// capacity in kg, customer tracking milestones). All values are sample data
// and every preview is labelled as such — no fabricated performance metrics.

import React from 'react';
import { AlertTriangle, CheckCircle2, Circle, MapPin, Package, Truck } from 'lucide-react';
import { cn } from '@/lib/utils';

function PreviewFrame({
  title,
  subtitle,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <figure
      className={cn(
        'overflow-hidden rounded-2xl border border-editorial-border bg-white shadow-[0_12px_32px_-16px_rgba(18,21,28,0.12)]',
        className
      )}
    >
      <figcaption className="flex items-center justify-between gap-3 border-b border-editorial-border bg-editorial-subtle/55 px-5 py-3">
        <div className="min-w-0">
          <span className="block truncate text-xs font-semibold tracking-tight text-editorial-ink">
            {title}
          </span>
          {subtitle && (
            <span className="mt-0.5 block truncate text-[11px] text-editorial-muted">{subtitle}</span>
          )}
        </div>
        <span className="shrink-0 rounded-md border border-editorial-border bg-white px-2 py-0.5 font-mono text-[10px] font-medium text-editorial-muted">
          Sample data
        </span>
      </figcaption>
      <div className="p-5">{children}</div>
    </figure>
  );
}

function CapacityMeter({ used, max }: { used: number; max: number }) {
  const pct = Math.min(100, Math.round((used / max) * 100));
  const tone = pct > 100 ? 'bg-danger-500' : pct >= 90 ? 'bg-warning-500' : 'bg-primary-600';
  return (
    <div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
        <div className={cn('h-full rounded-full transition-all duration-300', tone)} style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] tabular-nums text-editorial-muted">
        <span>
          {used.toLocaleString('en-US')} / {max.toLocaleString('en-US')} kg
        </span>
        <span>{pct}% loaded</span>
      </div>
    </div>
  );
}

const BOARD_COLUMNS = [
  {
    label: 'Unassigned',
    tone: 'text-editorial-muted',
    cards: [
      { title: 'Harbor Fresh Foods', meta: '1,240 kg · due today', warn: true },
      { title: 'Kestrel Building Supply', meta: '3,600 kg · tomorrow' },
    ],
  },
  {
    label: 'Draft',
    tone: 'text-editorial-muted',
    cards: [{ title: 'Box Truck 01 · J. Rodriguez', meta: '4 stops', used: 4480, max: 8000 }],
  },
  {
    label: 'Ready',
    tone: 'text-primary-700',
    cards: [{ title: 'Reefer 04 · S. Mitchell', meta: '3 stops', used: 9200, max: 10000 }],
  },
  {
    label: 'Dispatched',
    tone: 'text-success-700',
    cards: [{ title: 'Flatbed 03 · M. Santos', meta: '5 stops', used: 12800, max: 15000 }],
  },
];

export function DispatchBoardPreview({ className }: { className?: string }) {
  return (
    <PreviewFrame title="Dispatch Board" className={className}>
      <div className="mb-4 flex items-center gap-2 rounded-lg border border-warning-200 bg-warning-50 px-3 py-2 text-xs text-warning-800">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>Driver M. Santos is assigned to two plans on the same day</span>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {BOARD_COLUMNS.map((col) => (
          <div key={col.label} className="min-w-0">
            <p className={cn('mb-2 font-mono text-[10px] font-medium uppercase tracking-wider', col.tone)}>
              {col.label}
            </p>
            <div className="space-y-2.5">
              {col.cards.map((card) => (
                <div
                  key={card.title}
                  className="rounded-xl border border-editorial-border bg-white p-3"
                >
                  <p className="truncate text-xs font-semibold text-editorial-ink">{card.title}</p>
                  <p
                    className={cn(
                      'mt-0.5 text-[11px]',
                      'warn' in card && card.warn ? 'font-medium text-danger-600' : 'text-editorial-muted'
                    )}
                  >
                    {card.meta}
                  </p>
                  {'used' in card && card.used !== undefined && card.max !== undefined && (
                    <div className="mt-2.5">
                      <CapacityMeter used={card.used} max={card.max} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </PreviewFrame>
  );
}

export function LoadPlanPreview({ className }: { className?: string }) {
  const stops = [
    { ref: 'ORD-2061', name: 'Harbor Fresh Foods', weight: 1240 },
    { ref: 'ORD-2062', name: 'Northside Café Group', weight: 610 },
    { ref: 'ORD-2063', name: 'Riverside Medical Center', weight: 480 },
    { ref: 'ORD-2065', name: 'Greenleaf Grocers', weight: 2150 },
  ];
  const used = stops.reduce((s, x) => s + x.weight, 0);
  return (
    <PreviewFrame
      title="Load Plan · LP-2041"
      subtitle="Box Truck 01 · Driver J. Rodriguez"
      className={className}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-editorial-muted">
        <span className="inline-flex items-center gap-1.5 font-medium text-editorial-ink">
          <Truck className="h-3.5 w-3.5 text-editorial-muted" aria-hidden />
          Box Truck 01 · 8,000 kg max payload
        </span>
        <span className="rounded-full border border-info-200 bg-info-50 px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-info-700">
          Ready
        </span>
      </div>

      <div className="mt-4">
        <CapacityMeter used={used} max={8000} />
      </div>

      <ol className="mt-4 divide-y divide-editorial-border rounded-xl border border-editorial-border">
        {stops.map((stop, i) => (
          <li key={stop.ref} className="flex items-center gap-3 px-3.5 py-2.5 text-xs">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-editorial-subtle font-mono text-[10px] font-medium text-editorial-muted">
              {i + 1}
            </span>
            <span className="min-w-0 flex-1 truncate font-medium text-editorial-ink">
              {stop.name}
            </span>
            <span className="hidden font-mono text-[10px] text-editorial-muted sm:inline">
              {stop.ref}
            </span>
            <span className="shrink-0 font-mono text-[11px] tabular-nums text-editorial-muted">
              {stop.weight.toLocaleString('en-US')} kg
            </span>
          </li>
        ))}
      </ol>
    </PreviewFrame>
  );
}

export function TrackingPagePreview({ className }: { className?: string }) {
  const steps = [
    { label: 'Order received', detail: 'Logged in dispatch queue', done: true },
    { label: 'Scheduled for delivery', detail: 'Assigned to Box Truck 01', done: true },
    { label: 'Out for delivery', detail: 'Dispatched from central depot', done: true, current: true },
    { label: 'Delivered', detail: 'Pending recipient confirmation', done: false },
  ];
  return (
    <PreviewFrame
      title="Customer Tracking Link"
      subtitle="Shared view · no recipient login required"
      className={className}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-editorial-border bg-editorial-subtle text-primary-700">
            <Package className="h-4 w-4" aria-hidden />
          </div>
          <div>
            <p className="text-xs font-semibold text-editorial-ink">
              Shipment from Northwind Distribution
            </p>
            <p className="mt-0.5 text-[11px] text-editorial-muted">
              ORD-2061 · Estimated delivery today, 14:00–16:00
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-full border border-primary-200 bg-primary-50 px-2.5 py-0.5 font-mono text-[10px] font-medium text-primary-700">
          In Transit
        </span>
      </div>

      <ol className="mt-5 space-y-3 border-t border-editorial-border pt-4">
        {steps.map((step) => (
          <li key={step.label} className="flex items-start gap-2.5 text-xs">
            {step.done ? (
              <CheckCircle2
                className={cn(
                  'mt-0.5 h-4 w-4 shrink-0',
                  step.current ? 'text-primary-600' : 'text-success-600'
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
                  step.done ? 'text-editorial-ink' : 'text-gray-400'
                )}
              >
                {step.label}
              </p>
              <p className="text-[11px] text-editorial-muted">{step.detail}</p>
            </div>
          </li>
        ))}
      </ol>

      <p className="mt-4 flex items-center gap-1.5 border-t border-editorial-border pt-3 text-[11px] text-editorial-muted">
        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
        Milestones are updated directly by the dispatch team
      </p>
    </PreviewFrame>
  );
}
