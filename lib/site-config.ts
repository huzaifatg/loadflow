// ─── Public Site Configuration ───────────────────────────────────────────────
// Owner-supplied business/legal details. These MUST be provided by the product
// owner before public launch (see docs/sprints/sprint-20/OWNER-ACTIONS.md).
// Nothing here is invented: when a value is missing, pages render an explicit
// "[Owner input required: …]" placeholder instead of a fabricated detail.

function readPublicEnv(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export const siteConfig = {
  name: 'LoadFlow',
  tagline: 'Dispatch and load planning, simplified.',
  description:
    'Plan loads, organize deliveries, coordinate dispatch and keep customers informed — all from one operational workspace.',
  url: readPublicEnv(process.env.NEXT_PUBLIC_SITE_URL) ?? 'https://loadflow-one.vercel.app',
  legalEntityName: readPublicEnv(process.env.NEXT_PUBLIC_LEGAL_ENTITY_NAME),
  registeredAddress: readPublicEnv(process.env.NEXT_PUBLIC_REGISTERED_ADDRESS),
  contactEmail: readPublicEnv(process.env.NEXT_PUBLIC_CONTACT_EMAIL),
  privacyEmail: readPublicEnv(process.env.NEXT_PUBLIC_PRIVACY_EMAIL),
  governingLaw: readPublicEnv(process.env.NEXT_PUBLIC_GOVERNING_LAW),
  hostingProvider: readPublicEnv(process.env.NEXT_PUBLIC_HOSTING_PROVIDER),
  /** Date the legal page text was last revised (update when text changes). */
  legalLastUpdated: '26 November 2026',
} as const;

export function ownerInput(value: string | null, label: string): string {
  return value ?? `[Owner input required: ${label}]`;
}

export const FLEET_SIZE_OPTIONS = [
  { value: '1-2', label: '1–2 vehicles' },
  { value: '3-10', label: '3–10 vehicles' },
  { value: '11-30', label: '11–30 vehicles' },
  { value: '31-100', label: '31–100 vehicles' },
  { value: '100+', label: 'More than 100 vehicles' },
] as const;

export const PLANNING_METHOD_OPTIONS = [
  { value: 'spreadsheets', label: 'Spreadsheets' },
  { value: 'paper_whiteboard', label: 'Paper or whiteboard' },
  { value: 'messaging', label: 'Phone calls / WhatsApp / messaging' },
  { value: 'other_software', label: 'Another software tool' },
  { value: 'other', label: 'Something else' },
] as const;
