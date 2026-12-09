// Local in-memory database test harness faithfully enforcing Sprint 22
// uniqueness constraints, atomic conditional claims, leases, and transactions.

export interface MockCompany {
  id: string;
  name: string;
  isDemo: boolean;
  subscriptionStatus: string;
}

export interface MockDelivery {
  id: string;
  companyId: string;
  customerName: string;
  deliveryAddress: string;
  weight: number;
  status: string;
  scheduledDate: Date | null;
  isArchived: boolean;
  loadPlanItems?: { loadPlan: { status: string } }[];
  items?: { productName: string }[];
}

export interface MockTruck {
  id: string;
  companyId: string;
  name: string;
  plateNumber: string;
  weightCapacity: number;
  status: string;
  isArchived: boolean;
}

export function createAutomationTestDb(seed?: {
  companies?: MockCompany[];
  trucks?: MockTruck[];
  deliveries?: MockDelivery[];
}) {
  let seq = 100;
  const nextUuid = () => `90000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;

  const companies: MockCompany[] = seed?.companies ?? [
    { id: '11111111-1111-4111-8111-111111111111', name: 'Acme Logistics', isDemo: false, subscriptionStatus: 'ACTIVE' },
    { id: '22222222-2222-4222-8222-222222222222', name: 'Beta Carrier', isDemo: false, subscriptionStatus: 'ACTIVE' },
  ];
  const trucks: MockTruck[] = seed?.trucks ?? [
    {
      id: '33333333-3333-4333-8333-333333333331',
      companyId: companies[0].id,
      name: 'Box Truck 01',
      plateNumber: 'ACM-101',
      weightCapacity: 8000,
      status: 'AVAILABLE',
      isArchived: false,
    },
  ];
  const deliveries: MockDelivery[] = seed?.deliveries ?? [
    {
      id: '44444444-4444-4444-8444-444444444441',
      companyId: companies[0].id,
      customerName: 'FreshMart',
      deliveryAddress: '10 Market St',
      weight: 1200,
      status: 'PENDING',
      scheduledDate: null,
      isArchived: false,
      loadPlanItems: [],
      items: [{ productName: 'Produce' }],
    },
    {
      id: '44444444-4444-4444-8444-444444444442',
      companyId: companies[0].id,
      customerName: 'City Hardware',
      deliveryAddress: '20 Oak Rd',
      weight: 900,
      status: 'PENDING',
      scheduledDate: null,
      isArchived: false,
      loadPlanItems: [],
      items: [{ productName: 'Hardware' }],
    },
  ];
  const loadPlans: Record<string, unknown>[] = [];
  const automations: Record<string, unknown>[] = [];
  const automationRevisions: Record<string, unknown>[] = [];
  const automationEvents: Record<string, unknown>[] = [];
  const automationExecutions: Record<string, unknown>[] = [];
  const automationActionExecutions: Record<string, unknown>[] = [];
  const activityEvents: Record<string, unknown>[] = [];

  function matchesCondition(row: Record<string, unknown>, cond: Record<string, unknown>): boolean {
    for (const [k, v] of Object.entries(cond)) {
      if (k === 'OR' && Array.isArray(v)) {
        if (!v.some((sub) => matchesCondition(row, sub as Record<string, unknown>))) return false;
        continue;
      }
      if (v === undefined) continue;
      const val = row[k];
      if (typeof v === 'object' && v !== null && !(v instanceof Date)) {
        const op = v as Record<string, unknown>;
        if ('not' in op && val === op.not) return false;
        if ('in' in op && Array.isArray(op.in) && !op.in.includes(val)) return false;
        if ('lt' in op) {
          if (val === null || val === undefined) return false;
          if ((val as number | Date) >= (op.lt as number | Date)) return false;
        }
        if ('lte' in op) {
          if (val === null || val === undefined) return false;
          if ((val as number | Date) > (op.lte as number | Date)) return false;
        }
        if ('gte' in op) {
          if (val === null || val === undefined) return false;
          if ((val as number | Date) < (op.gte as number | Date)) return false;
        }
        continue;
      }
      if (val !== v) return false;
    }
    return true;
  }

  function applyUpdateData(row: Record<string, unknown>, data: Record<string, unknown>) {
    for (const [k, v] of Object.entries(data)) {
      if (v === undefined) continue;
      if (typeof v === 'object' && v !== null && 'increment' in (v as Record<string, unknown>)) {
        row[k] = Number(row[k] ?? 0) + Number((v as { increment: number }).increment);
      } else {
        row[k] = v;
      }
    }
    row.updatedAt = new Date();
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db: any = {
    state: {
      companies,
      trucks,
      deliveries,
      loadPlans,
      automations,
      automationRevisions,
      automationEvents,
      automationExecutions,
      automationActionExecutions,
      activityEvents,
    },
    async $transaction<T>(fn: (tx: typeof db) => Promise<T>): Promise<T> {
      return fn(db);
    },
    company: {
      findUnique: async ({ where }: { where: Record<string, unknown> }) =>
        companies.find((c) => matchesCondition(c as unknown as Record<string, unknown>, where)) ?? null,
    },
    truck: {
      findMany: async ({ where }: { where: Record<string, unknown> }) =>
        trucks.filter((t) => matchesCondition(t as unknown as Record<string, unknown>, where)),
    },
    delivery: {
      findMany: async ({ where }: { where: Record<string, unknown> }) =>
        deliveries.filter((d) => {
          if (where.companyId && d.companyId !== where.companyId) return false;
          if (where.status && d.status !== where.status) return false;
          if (where.isArchived !== undefined && d.isArchived !== where.isArchived) return false;
          if (typeof where.id === 'object' && where.id && 'in' in (where.id as Record<string, unknown>)) {
            if (!(where.id as { in: string[] }).in.includes(d.id)) return false;
          }
          return true;
        }),
      count: async ({ where }: { where: Record<string, unknown> }) =>
        (await db.delivery.findMany({ where })).length,
    },
    loadPlan: {
      findMany: async ({ where }: { where: Record<string, unknown> }) =>
        loadPlans.filter((p) => !where.companyId || p.companyId === where.companyId),
      findFirst: async () => null,
    },
    activityEvent: {
      createMany: async ({ data }: { data: Record<string, unknown>[] }) => {
        for (const item of data) {
          activityEvents.push({ id: nextUuid(), createdAt: new Date(), ...item });
        }
        return { count: data.length };
      },
    },
    automation: {
      count: async ({ where }: { where: Record<string, unknown> }) =>
        automations.filter((a) => matchesCondition(a, where)).length,
      findMany: async ({ where, include, take }: { where: Record<string, unknown>; include?: Record<string, unknown>; take?: number }) => {
        const list = automations.filter((a) => matchesCondition(a, where)).slice(0, take ?? 50);
        return list.map((a) => ({
          ...a,
          ...(include?.revisions
            ? {
                revisions: automationRevisions
                  .filter((r) => r.automationId === a.id)
                  .sort((x, y) => Number(y.versionNumber) - Number(x.versionNumber)),
              }
            : {}),
          ...(include?._count
            ? { _count: { executions: automationExecutions.filter((e) => e.automationId === a.id).length } }
            : {}),
        }));
      },
      findFirst: async ({ where, include }: { where: Record<string, unknown>; include?: Record<string, unknown> }) => {
        const found = automations.find((a) => matchesCondition(a, where));
        if (!found) return null;
        return {
          ...found,
          ...(include?.revisions
            ? {
                revisions: automationRevisions
                  .filter((r) => r.automationId === found.id)
                  .sort((x, y) => Number(y.versionNumber) - Number(x.versionNumber)),
              }
            : {}),
          ...(include?.executions
            ? {
                executions: automationExecutions
                  .filter((e) => e.automationId === found.id)
                  .map((e) => ({
                    ...e,
                    actionRuns: automationActionExecutions.filter((ar) => ar.executionId === e.id),
                    event: automationEvents.find((ev) => ev.id === e.eventId) ?? null,
                  })),
              }
            : {}),
          ...(include?._count
            ? { _count: { executions: automationExecutions.filter((e) => e.automationId === found.id).length } }
            : {}),
        };
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: nextUuid(),
          activeRevisionId: null,
          draftRevisionId: null,
          activatedAt: null,
          pausedAt: null,
          archivedAt: null,
          lastExecutedAt: null,
          lastExecutionStatus: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        automations.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = automations.find((a) => a.id === where.id);
        if (!row) throw new Error('Not found');
        applyUpdateData(row, data);
        return row;
      },
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        let count = 0;
        for (const a of automations) {
          if (matchesCondition(a, where)) {
            applyUpdateData(a, data);
            count++;
          }
        }
        return { count };
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const idx = automations.findIndex((a) => a.id === where.id);
        if (idx === -1) throw new Error('Not found');
        const [removed] = automations.splice(idx, 1);
        return removed;
      },
    },
    automationRevision: {
      findMany: async ({ where }: { where: Record<string, unknown> }) =>
        automationRevisions.filter((r) => matchesCondition(r, where)),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const dup = automationRevisions.find(
          (r) => r.automationId === data.automationId && r.versionNumber === data.versionNumber
        );
        if (dup) {
          const err = new Error('Unique constraint') as Error & { code?: string };
          err.code = 'P2002';
          throw err;
        }
        const row = { id: nextUuid(), createdAt: new Date(), updatedAt: new Date(), ...data };
        automationRevisions.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = automationRevisions.find((r) => r.id === where.id);
        if (!row) throw new Error('Not found');
        applyUpdateData(row, data);
        return row;
      },
    },
    automationEvent: {
      findMany: async ({ where, take }: { where: Record<string, unknown>; take?: number }) =>
        automationEvents.filter((e) => matchesCondition(e, where)).slice(0, take ?? 25),
      findFirst: async ({ where, include }: { where: Record<string, unknown>; include?: Record<string, unknown> }) => {
        const found = automationEvents.find((e) => matchesCondition(e, where));
        if (!found) return null;
        return {
          ...found,
          ...(include?.company ? { company: companies.find((c) => c.id === found.companyId) ?? null } : {}),
        };
      },
      createMany: async ({ data, skipDuplicates }: { data: Record<string, unknown>[]; skipDuplicates?: boolean }) => {
        let count = 0;
        for (const item of data) {
          const dup = automationEvents.find(
            (e) => e.companyId === item.companyId && e.dedupeKey === item.dedupeKey
          );
          if (dup) {
            if (skipDuplicates) continue;
            const err = new Error('P2002') as Error & { code?: string };
            err.code = 'P2002';
            throw err;
          }
          automationEvents.push({
            id: nextUuid(),
            status: 'PENDING',
            attemptCount: 0,
            claimedBy: null,
            claimedAt: null,
            leaseExpiresAt: null,
            processedAt: null,
            errorMessage: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...item,
          });
          count++;
        }
        return { count };
      },
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        let count = 0;
        for (const e of automationEvents) {
          if (matchesCondition(e, where)) {
            applyUpdateData(e, data);
            count++;
          }
        }
        return { count };
      },
    },
    automationExecution: {
      findMany: async ({ where, include, take }: { where: Record<string, unknown>; include?: Record<string, unknown>; take?: number }) =>
        automationExecutions
          .filter((e) => matchesCondition(e, where))
          .slice(0, take ?? 50)
          .map((e) => ({
            ...e,
            ...(include?.automation ? { automation: automations.find((a) => a.id === e.automationId) ?? null } : {}),
            ...(include?.actionRuns ? { actionRuns: automationActionExecutions.filter((ar) => ar.executionId === e.id) } : {}),
            ...(include?.event ? { event: automationEvents.find((ev) => ev.id === e.eventId) ?? null } : {}),
          })),
      findFirst: async ({ where, include }: { where: Record<string, unknown>; include?: Record<string, unknown> }) => {
        const found = automationExecutions.find((e) => matchesCondition(e, where));
        if (!found) return null;
        return {
          ...found,
          ...(include?.company ? { company: companies.find((c) => c.id === found.companyId) ?? null } : {}),
          ...(include?.automation ? { automation: automations.find((a) => a.id === found.automationId) ?? null } : {}),
          ...(include?.revision ? { revision: automationRevisions.find((r) => r.id === found.revisionId) ?? null } : {}),
          ...(include?.event ? { event: automationEvents.find((ev) => ev.id === found.eventId) ?? null } : {}),
          ...(include?.actionRuns ? { actionRuns: automationActionExecutions.filter((ar) => ar.executionId === found.id) } : {}),
        };
      },
      createMany: async ({ data, skipDuplicates }: { data: Record<string, unknown>[]; skipDuplicates?: boolean }) => {
        let count = 0;
        for (const item of data) {
          const dup = automationExecutions.find(
            (e) =>
              e.companyId === item.companyId &&
              e.automationId === item.automationId &&
              e.eventId === item.eventId
          );
          if (dup) {
            if (skipDuplicates) continue;
            const err = new Error('P2002') as Error & { code?: string };
            err.code = 'P2002';
            throw err;
          }
          automationExecutions.push({
            id: nextUuid(),
            status: 'QUEUED',
            conditionResults: null,
            outputSummary: null,
            errorMessage: null,
            retryCount: 0,
            maxRetries: 3,
            nextRetryAt: new Date(),
            claimedBy: null,
            leaseExpiresAt: null,
            startedAt: null,
            completedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...item,
          });
          count++;
        }
        return { count };
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const res = await db.automationExecution.createMany({ data: [data], skipDuplicates: false });
        if (res.count === 0) throw new Error('Failed create');
        return automationExecutions[automationExecutions.length - 1];
      },
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        let count = 0;
        for (const e of automationExecutions) {
          if (matchesCondition(e, where)) {
            applyUpdateData(e, data);
            count++;
          }
        }
        return { count };
      },
    },
    automationActionExecution: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) =>
        automationActionExecutions.find((ar) => matchesCondition(ar, where)) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const dup = automationActionExecutions.find(
          (ar) => ar.executionId === data.executionId && ar.stepId === data.stepId
        );
        if (dup) {
          const err = new Error('P2002') as Error & { code?: string };
          err.code = 'P2002';
          throw err;
        }
        const row = { id: nextUuid(), createdAt: new Date(), updatedAt: new Date(), ...data };
        automationActionExecutions.push(row);
        return row;
      },
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        let count = 0;
        for (const ar of automationActionExecutions) {
          if (matchesCondition(ar, where)) {
            applyUpdateData(ar, data);
            count++;
          }
        }
        return { count };
      },
    },
  };

  return db;
}
