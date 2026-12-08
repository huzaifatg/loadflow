# Subscription Architecture & Future Extension Points (Sprint 20)

LoadFlow is structured around **one subscription per `Company`**, shared across all
authorized `CompanyMember` records in that workspace. Payment processing, Stripe,
and pricing tiers are intentionally deferred.

## Schema Foundation (`prisma/schema.prisma`)

- `Company.subscriptionStatus` (`SubscriptionStatus` enum: `PILOT`, `TRIALING`, `ACTIVE`, `PAST_DUE`, `SUSPENDED`, `CANCELED`)
- `Company.billingEmail` (nullable contact email editable only by `OWNER`)
- `Company.billingOwnerUserId` (set when the approved initial `OWNER` accepts an invitation)
- `Company.subscriptionUpdatedAt` (timestamp for lifecycle status updates)

## Access Enforcement (`lib/services/subscription.ts` & `lib/auth.ts`)

- `isWorkspaceAccessibleForSubscription(status)`: allows `PILOT`, `TRIALING`, `ACTIVE`, `PAST_DUE` (grace period) and blocks `SUSPENDED` / `CANCELED`.
- `resolveWorkspaceAccess()` routes blocked workspaces to `/workspace-unavailable?reason=inactive` and `getAuthContext()` returns `null` (protecting all API routes uniformly).
- Demo workspaces (`isDemo = true`) bypass customer billing gates.

## Planned Future Extension Points (Not Implemented Yet)

1. `CompanySubscription` / `SubscriptionEvent` tables storing external provider IDs (e.g. Stripe `customerId`, `subscriptionId`, plan tier, seat/vehicle limits, webhook idempotency log).
2. Stripe Checkout & Billing Portal session endpoints restricted to `canManageBilling(auth.role)` (`OWNER` only).
3. Plan-level quota checks inside `POST /api/trucks`, `POST /api/drivers`, and `POST /api/invitations`.
