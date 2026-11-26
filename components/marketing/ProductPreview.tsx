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
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <figure className={cn('overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm', className)}>
      <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 px-4 py-2.5">
        <span className="text-xs font-semibold text-gray-700">{title}</span>
        <span className="rounded bg-gray-200/70 px-1.5 py-0.5 text-[10px] font-medium text-gray-600">
          Sample data
        </span>
      </div>
      <div className="p-4">{children}</div>
    </figure>
  );
}

function CapacityMeter({ used, max }: { used: number; max: number }) {
  const pct = Math.min(100, Math.round((used / max) * 100));
  const tone = pct > 100 ? 'bg-danger-500' : pct >= 90 ? 'bg-warning-500' : 'bg-primary-500';
  return (
    <div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
        <div className={cn('h-full rounded-full', tone)} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-[10px] text-gray-500">
        {used.toLocaleString('en-US')} / {max.toLocaleString('en-US')} kg · {pct}%
      </p>
    </div>
  );
}

const BOARD_COLUMNS = [
  {
    label: 'Unassigned',
    tone: 'text-gray-700',
    cards: [
      { title: 'Harbor Fresh Foods', meta: '1,240 kg · due today', warn: true },
      { title: 'Kestrel Building Supply', meta: '3,600 kg · due tomorrow' },
    ],
  },
  {
    label: 'Draft',
    tone: 'text-gray-700',
    cards: [{ title: 'Box Truck 01 · J. Rodriguez', meta: '4 stops', used: 5100, max: 8000 }],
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
      <div className="mb-3 flex items-center gap-2 rounded-lg border border-warning-200 bg-warning-50 px-3 py-2 text-[11px] text-warning-800">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
        Driver M. Santos is assigned to two plans on the same day
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {BOARD_COLUMNS.map((col) => (
          <div key={col.label} className="min-w-0">
            <p className={cn('mb-2 text-[11px] font-semibold uppercase tracking-wide', col.tone)}>
              {col.label}
            </p>
            <div className="space-y-2">
              {col.cards.map((card) => (
                <div key={card.title} className="rounded-lg border border-gray-200 bg-white p-2.5">
                  <p className="truncate text-[11px] font-semibold text-gray-900">{card.title}</p>
                  <p
                    className={cn(
                      'mt-0.5 text-[10px]',
                      'warn' in card && card.warn ? 'text-danger-600' : 'text-gray-500'
                    )}
                  >
                    {card.meta}
                  </p>
                  {'used' in card && card.used !== undefined && card.max !== undefined && (
                    <div className="mt-2">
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
    { name: 'Harbor Fresh Foods', weight: 1240 },
    { name: 'Northside Café Group', weight: 610 },
    { name: 'Riverside Medical Center', weight: 480 },
    { name: 'Greenleaf Grocers', weight: 2150 },
  ];
  const used = stops.reduce((s, x) => s + x.weight, 0);
  return (
    <PreviewFrame title="Load Plan · Box Truck 01" className={className}>
      <div className="flex items-center gap-2 text-[11px] text-gray-600">
        <Truck className="h-3.5 w-3.5" aria-hidden /> Box Truck 01 · 8,000 kg capacity
        <span className="ml-auto rounded-full bg-primary-50 px-2 py-0.5 font-medium text-primary-700">
          READY
        </span>
      </div>
      <div className="mt-3">
        <CapacityMeter used={used} max={8000} />
      </div>
      <ol className="mt-3 divide-y divide-gray-100 rounded-lg border border-gray-200">
        {stops.map((stop, i) => (
          <li key={stop.name} className="flex items-center gap-2 px-3 py-2 text-[11px]">
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-gray-100 text-[9px] font-semibold text-gray-600">
              {i + 1}
            </span>
            <span className="truncate text-gray-800">{stop.name}</span>
            <span className="ml-auto text-gray-500">{stop.weight.toLocaleString('en-US')} kg</span>
          </li>
        ))}
      </ol>
    </PreviewFrame>
  );
}

export function TrackingPagePreview({ className }: { className?: string }) {
  const steps = [
    { label: 'Order received', done: true },
    { label: 'Scheduled for delivery', done: true },
    { label: 'Out for delivery', done: true },
    { label: 'Delivered', done: false },
  ];
  return (
    <PreviewFrame title="Customer tracking page" className={className}>
      <div className="flex items-center gap-2">
        <Package className="h-4 w-4 text-primary-600" aria-hidden />
        <p className="text-xs font-semibold text-gray-900">Shipment from Northwind Distribution</p>
      </div>
      <p className="mt-1 text-[11px] text-gray-500">Estimated delivery: today, 14:00–16:00</p>
      <ol className="mt-3 space-y-2">
        {steps.map((step) => (
          <li key={step.label} className="flex items-center gap-2 text-[11px]">
            {step.done ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-success-600" aria-hidden />
            ) : (
              <Circle className="h-3.5 w-3.5 text-gray-300" aria-hidden />
            )}
            <span className={step.done ? 'text-gray-800' : 'text-gray-400'}>{step.label}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 flex items-center gap-1 text-[10px] text-gray-500">
        <MapPin className="h-3 w-3" aria-hidden /> Updates are posted by the dispatch team
      </p>
    </PreviewFrame>
  );
}
