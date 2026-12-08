import React from 'react';
import { redirect } from 'next/navigation';
import { Package, ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { ButtonLink } from '@/components/ui/Button';
import { prisma } from '@/lib/prisma';
import { DeliveryDetailClient } from '@/components/deliveries/DeliveryDetailClient';
import {
  DeliveryExecutionHistoryPanel,
  type ExecutionAttemptHistoryItem,
} from '@/components/deliveries/DeliveryExecutionHistoryPanel';
import { type CorrectionHistoryEntry } from '@/lib/services/delivery-execution';
import { serializeDelivery } from '@/lib/delivery-items';
import { getAuthContext, getCurrentUser } from '@/lib/auth';
import { listActivityForEntity, type ActivityRecord } from '@/lib/services/activity';
import {
  getOperationalExceptions,
  exceptionsForEntity,
  type OperationalException,
} from '@/lib/services/operational-exceptions';
import { ActivityTimeline } from '@/components/ui/ActivityTimeline';
import { EntityExceptionBanner } from '@/components/operations/ExceptionCenterPanel';
import {
  getDeliveryTrackingState,
  type AuthenticatedTrackingView,
} from '@/lib/services/tracking';
import { CustomerTrackingPanel } from '@/components/deliveries/CustomerTrackingPanel';

export default async function DeliveryDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const id = (await params).id;

  let delivery = null;
  let activityEvents: ActivityRecord[] = [];
  let entityExceptions: OperationalException[] = [];
  let trackingState: AuthenticatedTrackingView = { link: null, events: [] };
  try {
    const auth = await getAuthContext();
    const company = auth?.company;
    if (company) {
      const [foundDelivery, events, allExceptions, foundTracking] = await Promise.all([
        prisma.delivery.findUnique({
          where: { id, companyId: company.id },
          include: {
            items: { orderBy: { sortOrder: 'asc' } },
            loadPlanItems: {
              include: {
                loadPlan: {
                  select: {
                    id: true,
                    status: true,
                    date: true,
                    truck: { select: { id: true, name: true, plateNumber: true } },
                    driver: { select: { id: true, name: true } },
                  },
                },
              },
              orderBy: { createdAt: 'desc' },
            },
            executionAttempts: {
              include: {
                loadPlan: {
                  select: {
                    id: true,
                    date: true,
                    status: true,
                    truck: { select: { name: true } },
                    driver: { select: { name: true } },
                  },
                },
              },
              orderBy: { attemptNumber: 'asc' },
            },
          },
        }),
        listActivityForEntity(prisma, company.id, 'DELIVERY', id),
        getOperationalExceptions(prisma, company.id),
        getDeliveryTrackingState(prisma, company.id, id),
      ]);
      delivery = foundDelivery;
      activityEvents = events;
      entityExceptions = exceptionsForEntity(allExceptions, id);
      trackingState = foundTracking;
    }
  } catch (err) {
    console.error('Prisma Connection Error in DeliveryDetail:', err);
  }

  if (!delivery) {
    return (
      <div className="space-y-6">
        <PageHeader
          breadcrumbs={[
            { label: 'Deliveries', href: '/deliveries' },
            { label: 'Not Found' },
          ]}
          title="Delivery Not Found"
        />
        <Card className="p-10 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-gray-100 text-gray-400">
            <Package className="h-6 w-6" />
          </div>
          <p className="text-sm font-medium text-gray-700">
            The requested delivery does not exist or belongs to another workspace.
          </p>
          <div className="mt-4">
            <ButtonLink href="/deliveries" variant="secondary" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Deliveries
            </ButtonLink>
          </div>
        </Card>
      </div>
    );
  }

  const activePlan = (delivery.loadPlanItems || []).find((lpi) =>
    ['DRAFT', 'READY', 'DISPATCHED'].includes(lpi.loadPlan.status)
  );

  const attemptHistory: ExecutionAttemptHistoryItem[] = (
    delivery.executionAttempts || []
  ).map((a) => ({
    id: a.id,
    attemptNumber: a.attemptNumber,
    outcome: a.outcome,
    reasonCode: a.reasonCode,
    reasonDetail: a.reasonDetail,
    notes: a.notes,
    occurredAt: a.occurredAt ? a.occurredAt.toISOString() : null,
    recordedAt: a.recordedAt.toISOString(),
    recordedByLabel: a.recordedByLabel,
    correctionHistory: Array.isArray(a.correctionHistory)
      ? (a.correctionHistory as unknown as CorrectionHistoryEntry[])
      : [],
    loadPlan: {
      id: a.loadPlan.id,
      date: a.loadPlan.date.toISOString(),
      status: a.loadPlan.status,
      truckName: a.loadPlan.truck?.name ?? null,
      driverName: a.loadPlan.driver?.name ?? null,
    },
  }));

  return (
    <div className="space-y-6">
      <EntityExceptionBanner exceptions={entityExceptions} />
      <DeliveryDetailClient delivery={serializeDelivery(delivery)} />
      <DeliveryExecutionHistoryPanel
        deliveryId={delivery.id}
        customerName={delivery.customerName}
        deliveryStatus={delivery.status}
        isArchived={delivery.isArchived}
        scheduledDate={
          delivery.scheduledDate ? delivery.scheduledDate.toISOString() : null
        }
        activePlanId={activePlan?.loadPlanId ?? null}
        attempts={attemptHistory}
      />
      <CustomerTrackingPanel
        deliveryId={delivery.id}
        customerName={delivery.customerName}
        deliveryStatus={delivery.status}
        scheduledDate={
          delivery.scheduledDate ? delivery.scheduledDate.toISOString() : null
        }
        initialTracking={trackingState}
      />
      <ActivityTimeline
        events={activityEvents}
        title="Delivery Operational Timeline"
        description="Chronological audit trail of order creation, schedule changes, and load plan allocations"
      />
    </div>
  );
}
