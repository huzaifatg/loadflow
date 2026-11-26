import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Building2,
  CalendarClock,
  Check,
  ClipboardList,
  FileSpreadsheet,
  Minus,
  Package,
  Scale,
  ShieldAlert,
  Sparkles,
  Truck,
} from 'lucide-react';
import { MarketingShell } from '@/components/marketing/MarketingShell';
import { ProductShowcase } from '@/components/marketing/ProductShowcase';
import {
  LoadPlanPreview,
  TrackingPagePreview,
} from '@/components/marketing/ProductPreview';
import { siteConfig } from '@/lib/site-config';

const PROBLEMS = [
  {
    number: '01',
    title: 'Spreadsheets break as soon as orders shift',
    description:
      'Copying customer orders between CSV files and shared dispatch tabs leads to dropped stops, stale weights, and last-minute rewrites.',
  },
  {
    number: '02',
    title: 'Weight guesswork wastes vehicle capacity',
    description:
      'Dispatchers estimate by feel which orders belong on a truck, overloading smaller vans while larger box trucks leave the yard half empty.',
  },
  {
    number: '03',
    title: 'Double-booked trucks and drivers slip through',
    description:
      'Without a shared daily schedule, two planners can assign the same driver or truck to overlapping load plans on the same date.',
  },
  {
    number: '04',
    title: 'Customers keep calling to ask where their order is',
    description:
      'When there is no clean, single-delivery status page to send recipients, inbound phone calls interrupt the dispatch desk all day.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Import or add deliveries',
    description:
      'Bring in daily customer orders with column-mapped CSV validation or manual entry including SKUs, destinations, and weights.',
  },
  {
    step: '02',
    title: 'Pack runs by vehicle capacity',
    description:
      'Assign orders into multi-stop load plans manually, via deterministic truck/driver recommendations, or with weight-based bin packing.',
  },
  {
    step: '03',
    title: 'Resolve conflicts before dispatch',
    description:
      'Spot missing drivers, overloaded trucks, or same-day double-bookings directly on the Dispatch Board before locking a run.',
  },
  {
    step: '04',
    title: 'Share recipient tracking links',
    description:
      'Send a revocable URL scoped to one delivery so customers see dispatcher-posted milestones and delivery windows without logging in.',
  },
];

const CAPABILITIES = [
  {
    icon: Package,
    title: 'Delivery & Order Intake',
    description:
      'Keep pending orders, recipient details, itemized SKUs, total weight (kg), and target dates organized in one queue.',
  },
  {
    icon: FileSpreadsheet,
    title: 'Validated CSV Import',
    description:
      'Map columns from existing order sheets, review row-by-row errors, and import cleanly with recorded import history.',
  },
  {
    icon: Truck,
    title: 'Fleet & Driver Directory',
    description:
      'Track vehicles, payload limits, and driver availability alongside current assignments across scheduled plans.',
  },
  {
    icon: Scale,
    title: 'Capacity-Checked Load Plans',
    description:
      'Move multi-stop runs from Draft to Ready, Dispatched, and Completed with live weight verification before departure.',
  },
  {
    icon: Sparkles,
    title: 'Recommendations & Optimizer',
    description:
      'Rank eligible trucks and drivers for selected stops or bin-pack orders by weight (capacity-based, not street-level routing).',
  },
  {
    icon: CalendarClock,
    title: 'Dispatch Board & Calendar',
    description:
      'View unassigned deliveries, active load status lanes, and a 7-day fleet schedule together with inline quick-assignment.',
  },
  {
    icon: ShieldAlert,
    title: 'Conflict & Exception Alerts',
    description:
      'Surface overlapping vehicle or driver assignments, overdue orders, and over-capacity plans before drivers roll out.',
  },
  {
    icon: ClipboardList,
    title: 'Customer Tracking Links',
    description:
      'Generate revocable, expiring tracking URLs showing dispatcher-posted progress milestones with zero customer login friction.',
  },
];

const FIT_SEGMENTS = [
  'Wholesale distributors dispatching daily runs from a warehouse or central depot',
  'Food, beverage, and cold-goods operators balancing weights across vans and reefer trucks',
  'Building material suppliers loading flatbed and box trucks near payload capacity',
  'Industrial supply teams replacing whiteboards, paper folders, and ad-hoc spreadsheets',
];

const NOT_FIT_ITEMS = [
  'Freight brokerage, external carrier bidding, or public load-board matching',
  'Live GPS vehicle telematics, ELD compliance logs, or street-by-street map routing',
  'Driver mobile ePOD apps, automated SMS/email blasts, or billing/ERP accounting',
];

const ACCESS_STEPS = [
  {
    step: '01',
    title: 'Share your operation',
    detail: 'Tell us your company name, fleet size range, and how you plan dispatch today (under 2 minutes).',
  },
  {
    step: '02',
    title: 'Manual fit review',
    detail: 'We verify LoadFlow fits a depot-based private-fleet workflow before provisioning your workspace.',
  },
  {
    step: '03',
    title: 'Receive your invite link',
    detail: 'Set up your owner login via a single-use invitation link and invite your dispatchers.',
  },
];

export function LandingPage({ isAuthenticated = false }: { isAuthenticated?: boolean }) {
  return (
    <MarketingShell isAuthenticated={isAuthenticated}>
      {/* 1. Editorial Hero & Full-Width Interactive Product Stage */}
      <section className="bg-editorial-bg pb-20 pt-14 sm:pb-24 sm:pt-20 lg:pb-28 lg:pt-24">
        <div className="mx-auto max-w-6xl px-5 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="inline-flex items-center gap-2 rounded-full border border-editorial-border bg-white px-3.5 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-editorial-muted shadow-2xs">
              <span className="h-1.5 w-1.5 rounded-full bg-primary-600" aria-hidden />
              Private Preview · Invite-Only Access
            </p>

            <h1 className="mt-6 text-[40px] font-semibold tracking-[-0.035em] leading-[1.06] text-editorial-ink sm:text-[54px] lg:text-[64px]">
              {siteConfig.tagline}
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-editorial-muted sm:text-[18px]">
              Plan vehicle loads by weight, coordinate daily dispatch, catch truck or driver
              conflicts early, and share customer tracking links — built for small and mid-sized
              distributors running their own delivery fleet from a depot.
            </p>

            <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href="/request-access"
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0b1220] px-6 text-sm font-medium text-white shadow-sm transition-colors duration-150 hover:bg-[#192338] sm:w-auto"
              >
                Request access
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <a
                href="/api/demo"
                className="inline-flex h-11 w-full items-center justify-center rounded-lg border border-editorial-border-strong bg-white px-6 text-sm font-medium text-editorial-ink shadow-2xs transition-colors duration-150 hover:bg-editorial-subtle sm:w-auto"
              >
                Explore live demo
              </a>
            </div>

            <p className="mt-4 text-xs text-editorial-muted">
              No signup required for the interactive demo.{' '}
              <Link
                href={isAuthenticated ? '/dashboard' : '/login'}
                className="font-medium text-editorial-ink underline decoration-editorial-border-strong underline-offset-4 transition-colors hover:decoration-editorial-ink"
              >
                {isAuthenticated ? 'Open your dashboard' : 'Sign in to an existing workspace'}
              </Link>
              .
            </p>
          </div>

          <div className="mt-14 sm:mt-16">
            <ProductShowcase />
          </div>
        </div>
      </section>

      {/* 2. Operational Problem — Asymmetric Editorial Split (Zero Cards) */}
      <section className="border-y border-editorial-border bg-white py-20 lg:py-28">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 lg:grid-cols-12 lg:gap-16 lg:px-8">
          <div className="lg:col-span-5">
            <div className="lg:sticky lg:top-24">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-primary-700">
                The problem
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-[-0.025em] leading-[1.15] text-editorial-ink sm:text-[36px]">
                Dispatch breaks down when orders live in three places at once.
              </h2>
              <p className="mt-4 text-base leading-relaxed text-editorial-muted">
                Most regional distributors do not need an enterprise logistics suite. They need
                one dependable workspace where order weights, trucks, and daily schedules agree.
              </p>
            </div>
          </div>

          <div className="lg:col-span-7">
            <ol className="divide-y divide-editorial-border border-y border-editorial-border">
              {PROBLEMS.map((problem) => (
                <li
                  key={problem.number}
                  className="grid gap-3 py-7 sm:grid-cols-[52px_1fr] sm:gap-6 first:pt-6 last:pb-6"
                >
                  <span className="font-mono text-xs font-medium tracking-wider text-editorial-muted">
                    {problem.number}
                  </span>
                  <div>
                    <h3 className="text-base font-semibold tracking-tight text-editorial-ink">
                      {problem.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-editorial-muted">
                      {problem.description}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* 3. How It Works — Connected Horizontal Step Rail + Product Previews */}
      <section id="how-it-works" className="scroll-mt-20 bg-editorial-bg py-20 lg:py-28">
        <div className="mx-auto max-w-6xl px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-primary-700">
              How LoadFlow works
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.025em] leading-[1.15] text-editorial-ink sm:text-[36px]">
              From morning orders to dispatched trucks in four plain steps.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-editorial-muted">
              Every run follows the same clear progression, so new dispatchers pick it up in minutes.
            </p>
          </div>

          <ol className="mt-14 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STEPS.map((item) => (
              <li
                key={item.step}
                className="border-t-2 border-editorial-border-strong pt-5 transition-colors duration-150 hover:border-primary-600"
              >
                <span className="font-mono text-xs font-medium text-primary-700">
                  STEP {item.step}
                </span>
                <h3 className="mt-2.5 text-base font-semibold tracking-tight text-editorial-ink">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-editorial-muted">
                  {item.description}
                </p>
              </li>
            ))}
          </ol>

          <div className="mt-14 grid gap-6 lg:grid-cols-2">
            <LoadPlanPreview />
            <TrackingPagePreview />
          </div>
        </div>
      </section>

      {/* 4. Capabilities — Architectural Hairline Specification Grid */}
      <section
        id="features"
        className="scroll-mt-20 border-y border-editorial-border bg-white py-20 lg:py-28"
      >
        <div className="mx-auto max-w-6xl px-5 lg:px-8">
          <div className="grid gap-6 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-primary-700">
                What is built today
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-[-0.025em] leading-[1.15] text-editorial-ink sm:text-[36px]">
                Focused on intake, weight-based load planning, dispatch, and visibility.
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-editorial-muted lg:col-span-5">
              Every capability below runs inside the live LoadFlow workspace today — no roadmap
              placeholders or simulated analytics.
            </p>
          </div>

          <div className="mt-12 grid border-t border-l border-editorial-border sm:grid-cols-2 lg:grid-cols-4">
            {CAPABILITIES.map((cap) => (
              <div
                key={cap.title}
                className="border-r border-b border-editorial-border p-6 transition-colors duration-150 hover:bg-editorial-subtle/40 lg:p-7"
              >
                <cap.icon className="h-5 w-5 text-editorial-ink" strokeWidth={1.75} aria-hidden />
                <h3 className="mt-5 text-[15px] font-semibold tracking-tight text-editorial-ink">
                  {cap.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-editorial-muted">
                  {cap.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Who It's For & Honest Scope Contrast */}
      <section id="who-its-for" className="scroll-mt-20 bg-editorial-bg py-20 lg:py-28">
        <div className="mx-auto max-w-6xl px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-primary-700">
              Audience &amp; scope
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.025em] leading-[1.15] text-editorial-ink sm:text-[36px]">
              Know upfront if LoadFlow fits your operation.
            </h2>
          </div>

          <div className="mt-12 grid gap-6 lg:grid-cols-12">
            <div className="rounded-2xl border border-editorial-border bg-white p-8 shadow-[0_12px_32px_-20px_rgba(18,21,28,0.12)] lg:col-span-7 lg:p-10">
              <div className="flex items-center gap-2 text-editorial-ink">
                <Building2 className="h-4 w-4 text-primary-700" aria-hidden />
                <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-primary-700">
                  Best fit
                </span>
              </div>
              <h3 className="mt-3 text-xl font-semibold tracking-tight text-editorial-ink sm:text-2xl">
                Built for depot-based distributors operating their own delivery vehicles
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-editorial-muted">
                Especially helpful for small and mid-sized teams coordinating roughly 3–30 vans,
                box trucks, or flatbeds from a central yard — with no artificial fleet limits.
              </p>

              <ul className="mt-7 space-y-3.5 border-t border-editorial-border pt-6">
                {FIT_SEGMENTS.map((item) => (
                  <li key={item} className="flex items-start gap-3 text-sm text-editorial-ink">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-success-600" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-editorial-border bg-editorial-subtle/85 p-8 lg:col-span-5 lg:p-10">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-editorial-muted" aria-hidden />
                <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-editorial-muted">
                  Out of scope today
                </span>
              </div>
              <h3 className="mt-3 text-xl font-semibold tracking-tight text-editorial-ink">
                What LoadFlow intentionally skips
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-editorial-muted">
                LoadFlow stays focused on load planning and dispatch control rather than bloating
                into an all-in-one ERP. Today it does not include:
              </p>

              <ul className="mt-7 space-y-3.5 border-t border-editorial-border pt-6">
                {NOT_FIT_ITEMS.map((item) => (
                  <li key={item} className="flex items-start gap-3 text-sm text-editorial-muted">
                    <Minus className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Final CTA & Onboarding Clarity */}
      <section className="bg-editorial-bg pb-20 lg:pb-24">
        <div className="mx-auto max-w-6xl px-5 lg:px-8">
          <div className="overflow-hidden rounded-3xl bg-[#0b1220] px-6 py-12 text-white shadow-[0_24px_60px_-24px_rgba(11,18,32,0.4)] sm:px-10 sm:py-14 lg:grid lg:grid-cols-12 lg:items-center lg:gap-12 lg:px-14 lg:py-16">
            <div className="lg:col-span-7">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-primary-300">
                Get started
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-[-0.025em] leading-[1.15] text-white sm:text-4xl">
                Try the workspace yourself, or apply for a private company account.
              </h2>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-gray-300">
                Explore real sample trucks, orders, and load plans inside the shared demo
                environment right away — or request private preview access for your team.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link
                  href="/request-access"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-white px-6 text-sm font-medium text-[#0b1220] shadow-xs transition-colors duration-150 hover:bg-gray-100"
                >
                  Request access
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
                <a
                  href="/api/demo"
                  className="inline-flex h-11 items-center justify-center rounded-lg border border-white/20 bg-white/[0.06] px-6 text-sm font-medium text-white transition-colors duration-150 hover:bg-white/[0.12]"
                >
                  Explore demo
                </a>
              </div>
            </div>

            <div className="mt-10 rounded-2xl border border-white/10 bg-white/[0.04] p-6 lg:col-span-5 lg:mt-0">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-gray-300">
                What happens after clicking Request access
              </p>
              <ol className="mt-4 space-y-4">
                {ACCESS_STEPS.map((item) => (
                  <li key={item.step} className="flex items-start gap-3">
                    <span className="mt-0.5 font-mono text-xs font-medium text-primary-300">
                      {item.step}
                    </span>
                    <div>
                      <p className="text-sm font-medium text-white">{item.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-gray-400">
                        {item.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
