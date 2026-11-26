import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Building2,
  CalendarClock,
  Check,
  ClipboardList,
  FileSpreadsheet,
  Package,
  Scale,
  ShieldAlert,
  Sparkles,
  Truck,
  XCircle,
} from 'lucide-react';
import { buttonClasses } from '@/components/ui/Button';
import { MarketingShell } from '@/components/marketing/MarketingShell';
import {
  DispatchBoardPreview,
  LoadPlanPreview,
  TrackingPagePreview,
} from '@/components/marketing/ProductPreview';
import { siteConfig } from '@/lib/site-config';

const PROBLEMS = [
  {
    title: 'Spreadsheets break when orders change',
    description:
      'Copying customer orders from CSVs into ad-hoc dispatch sheets leads to missed stops, stale weights, and last-minute rewrites.',
  },
  {
    title: 'Weight guesswork wastes truck space',
    description:
      'Dispatchers guess which truck fits the day’s orders or split runs too late, overloading vans while box trucks leave half full.',
  },
  {
    title: 'Double-booked vehicles and drivers',
    description:
      'Without one shared dispatch view, two planners can assign the same truck or driver to overlapping runs on the same day.',
  },
  {
    title: 'Constant "where is my order?" calls',
    description:
      'Customers phone the office all day because there is no clean, shareable status link showing dispatch progress.',
  },
];

const CAPABILITIES = [
  {
    icon: Package,
    title: 'Delivery & Order Intake',
    description:
      'Manage pending orders, customer destinations, itemized SKUs, total weight (kg), and target dates in one queue.',
  },
  {
    icon: FileSpreadsheet,
    title: 'Safe CSV Import Pipeline',
    description:
      'Upload order spreadsheets with column mapping, row-by-row validation preview, and import history instead of manual re-entry.',
  },
  {
    icon: Truck,
    title: 'Fleet & Driver Directory',
    description:
      'Track your vehicles, payload capacities, and driver availability alongside current assignments across active plans.',
  },
  {
    icon: Scale,
    title: 'Capacity-Based Load Planning',
    description:
      'Build multi-stop load plans (DRAFT → READY → DISPATCHED → COMPLETED) with live payload weight checks before dispatch.',
  },
  {
    icon: Sparkles,
    title: 'Recommendations & Weight Optimizer',
    description:
      'Get ranked truck and driver recommendations for selected stops, or bin-pack pending deliveries by weight across available vehicles (capacity-based, not street-level routing).',
  },
  {
    icon: CalendarClock,
    title: 'Dispatch Board & Weekly Calendar',
    description:
      'See unassigned orders, draft/ready/dispatched plans, and 7-day truck schedules side by side with inline quick-assignment.',
  },
  {
    icon: ShieldAlert,
    title: 'Conflicts & Operational Exceptions',
    description:
      'Surface overlapping truck/driver schedules, overdue pending orders, unassigned drivers, and over-capacity plans before departure.',
  },
  {
    icon: ClipboardList,
    title: 'Shareable Customer Tracking Links',
    description:
      'Generate revocable, expiring tracking URLs for any delivery so recipients see dispatcher-posted milestones and ETA without logging in.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Import or add deliveries',
    description:
      'Bring in daily customer orders via CSV preview or manual entry with itemized quantities and weights.',
  },
  {
    step: '02',
    title: 'Plan capacity-checked runs',
    description:
      'Assign orders to trucks manually, via deterministic truck/driver recommendations, or with weight-based load packing.',
  },
  {
    step: '03',
    title: 'Review conflicts and dispatch',
    description:
      'Catch missing drivers, overloaded trucks, or double-booked resources on the Dispatch Board before marking runs dispatched.',
  },
  {
    step: '04',
    title: 'Share tracking updates',
    description:
      'Send recipients a clean tracking link that stays scoped to their delivery and updates as dispatchers progress the run.',
  },
];

const FIT_SEGMENTS = [
  'Wholesale distributors delivering from a central warehouse or depot',
  'Food, beverage, and cold-goods distributors managing daily multi-stop runs',
  'Building material suppliers planning flatbed and box-truck payload weights',
  'Industrial goods distributors moving away from spreadsheets and whiteboards',
];

const NOT_FIT_ITEMS = [
  'Freight brokerage, carrier procurement, or load-board matching',
  'GPS vehicle telematics, ELD hardware tracking, or live street-map routing',
  'Driver mobile ePOD capture, automated billing/invoicing, or all-in-one ERP',
];

export function LandingPage({ isAuthenticated = false }: { isAuthenticated?: boolean }) {
  return (
    <MarketingShell isAuthenticated={isAuthenticated}>
      {/* Hero */}
      <section className="border-b border-gray-200 bg-gradient-to-b from-gray-50 to-white">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 py-16 lg:grid-cols-12 lg:items-center lg:px-8 lg:py-24">
          <div className="lg:col-span-6">
            <span className="inline-flex items-center gap-2 rounded-full border border-primary-200 bg-primary-50 px-3 py-1 text-xs font-medium text-primary-700">
              Private Preview · Invite-Only Access
            </span>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-gray-900 sm:text-5xl">
              {siteConfig.tagline}
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-gray-600 sm:text-lg">
              {siteConfig.description}
            </p>
            <p className="mt-3 text-sm text-gray-500">
              Built for small and mid-sized distributors operating their own delivery vehicles from a depot.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link href="/request-access" className={buttonClasses('primary', 'lg')}>
                Request access
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <a href="/api/demo" className={buttonClasses('secondary', 'lg')}>
                Explore demo
              </a>
              <Link href={isAuthenticated ? '/dashboard' : '/login'} className={buttonClasses('ghost', 'lg')}>
                {isAuthenticated ? 'Open dashboard' : 'Sign in'}
              </Link>
            </div>
            <p className="mt-3 text-xs text-gray-500">
              Try the interactive demo workspace immediately, or request access for your company.
            </p>
          </div>

          <div className="lg:col-span-6">
            <DispatchBoardPreview />
          </div>
        </div>
      </section>

      {/* Problems solved */}
      <section className="border-b border-gray-200 bg-white py-16 lg:py-20">
        <div className="mx-auto max-w-6xl px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary-700">
              Why operators adopt LoadFlow
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl">
              Replace disconnected dispatch sheets with one operational view
            </h2>
          </div>

          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {PROBLEMS.map((problem) => (
              <div
                key={problem.title}
                className="rounded-xl border border-gray-200 bg-gray-50/50 p-5"
              >
                <h3 className="text-sm font-semibold text-gray-900">{problem.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-gray-600">{problem.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Capabilities */}
      <section id="features" className="scroll-mt-20 border-b border-gray-200 bg-gray-50 py-16 lg:py-24">
        <div className="mx-auto max-w-6xl px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary-700">
              Product capabilities
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl">
              Focused on intake, weight-based load planning, dispatch, and visibility
            </h2>
            <p className="mt-3 text-base text-gray-600">
              Every capability below is active inside the LoadFlow workspace today.
            </p>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {CAPABILITIES.map((cap) => (
              <div
                key={cap.title}
                className="rounded-xl border border-gray-200 bg-white p-5 shadow-2xs"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-50 text-primary-700">
                  <cap.icon className="h-4 w-4" aria-hidden />
                </div>
                <h3 className="mt-4 text-sm font-semibold text-gray-900">{cap.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-gray-600">{cap.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-20 border-b border-gray-200 bg-white py-16 lg:py-24">
        <div className="mx-auto max-w-6xl px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary-700">
              Daily operational workflow
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl">
              From order intake to dispatched runs and customer tracking
            </h2>
          </div>

          <div className="mt-12 grid gap-10 lg:grid-cols-12 lg:items-start">
            <ol className="space-y-6 lg:col-span-6">
              {WORKFLOW_STEPS.map((item) => (
                <li
                  key={item.step}
                  className="flex gap-4 rounded-xl border border-gray-200 bg-gray-50/40 p-5"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-600 text-xs font-semibold text-white">
                    {item.step}
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900">{item.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-gray-600">{item.description}</p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="space-y-6 lg:col-span-6">
              <LoadPlanPreview />
              <TrackingPagePreview />
            </div>
          </div>
        </div>
      </section>

      {/* Who it's for */}
      <section id="who-its-for" className="scroll-mt-20 border-b border-gray-200 bg-gray-50 py-16 lg:py-24">
        <div className="mx-auto max-w-6xl px-5 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-2">
            <div className="rounded-xl border border-gray-200 bg-white p-7">
              <div className="flex items-center gap-2 text-primary-700">
                <Building2 className="h-4 w-4" aria-hidden />
                <span className="text-xs font-semibold uppercase tracking-wider">Best fit</span>
              </div>
              <h2 className="mt-3 text-xl font-semibold text-gray-900">
                Built for depot-based distributors running their own vehicles
              </h2>
              <p className="mt-2 text-sm text-gray-600">
                Especially helpful for small and mid-sized teams coordinating roughly 3–30 delivery
                vehicles (without artificial fleet-size limits).
              </p>
              <ul className="mt-5 space-y-3">
                {FIT_SEGMENTS.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm text-gray-700">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-success-600" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-7">
              <div className="flex items-center gap-2 text-gray-600">
                <ShieldAlert className="h-4 w-4" aria-hidden />
                <span className="text-xs font-semibold uppercase tracking-wider">Scope clarity</span>
              </div>
              <h2 className="mt-3 text-xl font-semibold text-gray-900">
                What LoadFlow intentionally is not
              </h2>
              <p className="mt-2 text-sm text-gray-600">
                LoadFlow focuses on dispatch and load planning rather than trying to be an
                all-in-one logistics ERP. Today it does not include:
              </p>
              <ul className="mt-5 space-y-3">
                {NOT_FIT_ITEMS.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm text-gray-600">
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="bg-white py-16 lg:py-20">
        <div className="mx-auto max-w-4xl px-5 text-center lg:px-8">
          <h2 className="text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl">
            See whether LoadFlow fits your dispatch operation
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-base text-gray-600">
            Explore the interactive demo workspace on your own, or request private preview access
            to get a dedicated company workspace for your team.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href="/request-access" className={buttonClasses('primary', 'lg')}>
              Request access
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <a href="/api/demo" className={buttonClasses('secondary', 'lg')}>
              Explore demo
            </a>
          </div>
          <p className="mt-4 text-xs text-gray-500">
            New organizations are provisioned selectively by invitation during private preview.
          </p>
        </div>
      </section>
    </MarketingShell>
  );
}
