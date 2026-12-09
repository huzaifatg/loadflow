// ─── Curated Demo Dataset & Company-Scoped Reset Service (Sprint 20) ──────────
// Guarantees:
//   1. Explicitly refuses to run against any company where `isDemo !== true`.
//   2. Scopes EVERY delete strictly to the designated `companyId` in FK order.
//   3. Seeds a realistic, deterministic, date-relative SMB distribution dataset
//      showcasing historical, in-progress, overdue, conflict, tracking, saved
//      views, activity events, and CSV import history capabilities.

import {
  DeliveryExecutionOutcome,
  DeliveryFailureReason,
  DeliverySource,
  DeliveryStatus,
  DriverStatus,
  ImportRowStatus,
  ImportStatus,
  LoadPlanStatus,
  TrackingEventType,
  TrackingLinkStatus,
  TruckStatus,
  UnitType,
  type Prisma,
  type PrismaClient,
} from '@prisma/client';
import { addDays, subDays, setHours, setMinutes, startOfDay } from 'date-fns';
import { computeReconciliationSummary } from './delivery-execution';
import {
  encryptTrackingToken,
  generateRawTrackingToken,
  hashTrackingToken,
  maskTrackingToken,
} from './tracking';

export class NonDemoCompanyError extends Error {
  constructor(companyId: string) {
    super(
      `Refused demo reset: company ${companyId} is not flagged as isDemo=true.`
    );
    this.name = 'NonDemoCompanyError';
  }
}

export interface DemoResetResult {
  companyId: string;
  companyName: string;
  counts: {
    trucks: number;
    drivers: number;
    deliveries: number;
    loadPlans: number;
    executionAttempts: number;
    trackingLinks: number;
    trackingEvents: number;
    activityEvents: number;
    savedViews: number;
    importJobs: number;
  };
}

export interface DemoResetTx {
  company: {
    findUnique(args: {
      where: { id: string };
      select: { id: true; name: true; isDemo: true };
    }): Promise<{ id: string; name: string; isDemo: boolean } | null>;
    update(args: {
      where: { id: string };
      data: Record<string, unknown>;
    }): Promise<unknown>;
  };
  deliveryTrackingEvent: {
    deleteMany(args: { where: { companyId: string } }): Promise<unknown>;
    createMany(args: { data: Prisma.DeliveryTrackingEventCreateManyInput[] }): Promise<unknown>;
  };
  shipmentTrackingLink: {
    deleteMany(args: { where: { companyId: string } }): Promise<unknown>;
    create(args: Record<string, unknown>): Promise<{ id: string }>;
  };
  activityEvent: {
    deleteMany(args: { where: { companyId: string } }): Promise<unknown>;
    createMany(args: { data: Prisma.ActivityEventCreateManyInput[] }): Promise<unknown>;
  };
  notificationState: {
    deleteMany(args: { where: { companyId: string } }): Promise<unknown>;
  };
  savedView: {
    deleteMany(args: { where: { companyId: string } }): Promise<unknown>;
    createMany(args: Record<string, unknown>): Promise<unknown>;
  };
  loadPlanItem: {
    deleteMany(args: { where: { loadPlan: { companyId: string } } }): Promise<unknown>;
    createMany(args: { data: Prisma.LoadPlanItemCreateManyInput[] }): Promise<unknown>;
  };
  deliveryExecutionAttempt: {
    deleteMany(args: { where: { companyId: string } }): Promise<unknown>;
    createMany(args: { data: Prisma.DeliveryExecutionAttemptCreateManyInput[] }): Promise<unknown>;
  };
  loadPlan: {
    deleteMany(args: { where: { companyId: string } }): Promise<unknown>;
    create(args: Record<string, unknown>): Promise<{ id: string }>;
  };
  deliveryItem: {
    deleteMany(args: { where: { delivery: { companyId: string } } }): Promise<unknown>;
  };
  delivery: {
    deleteMany(args: { where: { companyId: string } }): Promise<unknown>;
    create(args: {
      data: Record<string, unknown>;
      select: { id: true; customerName: true };
    }): Promise<{ id: string; customerName: string }>;
  };
  importRow: {
    deleteMany(args: { where: { importJob: { companyId: string } } }): Promise<unknown>;
  };
  importJob: {
    deleteMany(args: { where: { companyId: string } }): Promise<unknown>;
    create(args: Record<string, unknown>): Promise<{ id: string }>;
  };
  truck: {
    deleteMany(args: { where: { companyId: string } }): Promise<unknown>;
    create(args: Record<string, unknown>): Promise<{ id: string; plateNumber: string }>;
  };
  driver: {
    deleteMany(args: { where: { companyId: string } }): Promise<unknown>;
    create(args: Record<string, unknown>): Promise<{ id: string; name: string }>;
  };
}

export interface DemoResetDb {
  company: DemoResetTx['company'];
  $transaction<T>(
    fn: (tx: DemoResetTx) => Promise<T>,
    options?: { maxWait?: number; timeout?: number }
  ): Promise<T>;
}

function atLocalTime(base: Date, dayOffset: number, hour: number, minute = 0): Date {
  const shifted = dayOffset >= 0 ? addDays(base, dayOffset) : subDays(base, Math.abs(dayOffset));
  return setMinutes(setHours(startOfDay(shifted), hour), minute);
}

export async function resetDemoCompany(
  db: PrismaClient | DemoResetDb,
  companyId: string,
  options?: { demoUserId?: string; now?: Date }
): Promise<DemoResetResult> {
  const now = options?.now ?? new Date();
  const demoUserId = options?.demoUserId ?? null;
  const client = db as unknown as DemoResetDb;

  // Guard BEFORE starting transaction as well as inside it
  const preCheck = await client.company.findUnique({
    where: { id: companyId },
    select: { id: true, name: true, isDemo: true },
  });
  if (!preCheck || preCheck.isDemo !== true) {
    throw new NonDemoCompanyError(companyId);
  }

  // Safely probe whether Sprint 22 automation tables exist before entering TX
  // so legacy DBs or test mocks do not fail or trigger 25P02 aborted transactions.
  let hasAutomationTables = false;
  const probeClient = db as unknown as {
    automation?: { findFirst?: (args: { where: { companyId: string }; select: { id: boolean } }) => Promise<unknown> };
  };
  if (typeof probeClient.automation?.findFirst === 'function') {
    hasAutomationTables = await probeClient.automation
      .findFirst({ where: { companyId }, select: { id: true } })
      .then(() => true)
      .catch(() => false);
  }

  return client.$transaction(
    async (tx) => {
    const company = await tx.company.findUnique({
      where: { id: companyId },
      select: { id: true, name: true, isDemo: true },
    });
    if (!company || company.isDemo !== true) {
      throw new NonDemoCompanyError(companyId);
    }

    // 1. Delete all dependent records strictly scoped to `companyId` in FK order
    if (hasAutomationTables) {
      const autoTx = tx as unknown as {
        automationActionExecution?: { deleteMany?: (args: { where: { companyId: string } }) => Promise<unknown> };
        automationExecution?: { deleteMany?: (args: { where: { companyId: string } }) => Promise<unknown> };
        automationEvent?: { deleteMany?: (args: { where: { companyId: string } }) => Promise<unknown> };
        automationRevision?: { deleteMany?: (args: { where: { companyId: string } }) => Promise<unknown> };
        automation?: { deleteMany?: (args: { where: { companyId: string } }) => Promise<unknown> };
      };
      await autoTx.automationActionExecution?.deleteMany?.({ where: { companyId } });
      await autoTx.automationExecution?.deleteMany?.({ where: { companyId } });
      await autoTx.automationEvent?.deleteMany?.({ where: { companyId } });
      await autoTx.automationRevision?.deleteMany?.({ where: { companyId } });
      await autoTx.automation?.deleteMany?.({ where: { companyId } });
    }
    await tx.deliveryTrackingEvent.deleteMany({ where: { companyId } });
    await tx.shipmentTrackingLink.deleteMany({ where: { companyId } });
    await tx.activityEvent.deleteMany({ where: { companyId } });
    await tx.notificationState.deleteMany({ where: { companyId } });
    await tx.savedView.deleteMany({ where: { companyId } });
    await tx.deliveryExecutionAttempt.deleteMany({ where: { companyId } });
    await tx.loadPlanItem.deleteMany({ where: { loadPlan: { companyId } } });
    await tx.loadPlan.deleteMany({ where: { companyId } });
    await tx.deliveryItem.deleteMany({ where: { delivery: { companyId } } });
    await tx.delivery.deleteMany({ where: { companyId } });
    await tx.importRow.deleteMany({ where: { importJob: { companyId } } });
    await tx.importJob.deleteMany({ where: { companyId } });
    await tx.truck.deleteMany({ where: { companyId } });
    await tx.driver.deleteMany({ where: { companyId } });

    // 2. Restore curated company identity & preferences
    const curatedName = 'Northwind Regional Distribution (Demo)';
    await tx.company.update({
      where: { id: companyId },
      data: {
        name: curatedName,
        displayName: 'Northwind Regional (Demo)',
        fullName: 'Demo Dispatcher',
        phone: '',
        timezone: 'America/Chicago',
        units: 'metric',
        subscriptionStatus: 'PILOT',
        isDemo: true,
      },
    });

    // 3. Seed 7 realistic SMB distribution trucks
    const truckSpecs = [
      { name: 'Box Truck 01', type: 'Box Truck', plateNumber: 'NWR-101', weightCapacity: 8000, status: TruckStatus.AVAILABLE, notes: '26ft liftgate dock truck' },
      { name: 'Box Truck 02', type: 'Box Truck', plateNumber: 'NWR-102', weightCapacity: 8000, status: TruckStatus.AVAILABLE, notes: 'Metro core route unit' },
      { name: 'Flatbed 03', type: 'Flatbed', plateNumber: 'NWR-201', weightCapacity: 15000, status: TruckStatus.IN_USE, notes: 'Side-unload construction freight' },
      { name: 'Reefer 04', type: 'Refrigerated Truck', plateNumber: 'NWR-301', weightCapacity: 10000, status: TruckStatus.IN_USE, notes: 'Dual-zone chilled transport' },
      { name: 'Sprinter Van 05', type: 'Sprinter Van', plateNumber: 'NWR-401', weightCapacity: 3500, status: TruckStatus.AVAILABLE, notes: 'Tight urban alley access' },
      { name: 'Heavy Hauler 06', type: 'Semi Trailer', plateNumber: 'NWR-501', weightCapacity: 24000, status: TruckStatus.AVAILABLE, notes: 'Palletized regional wholesale' },
      { name: 'City Runner 07', type: 'Cargo Van', plateNumber: 'NWR-601', weightCapacity: 2500, status: TruckStatus.MAINTENANCE, notes: 'Scheduled brake inspection' },
    ];
    const trucks: { id: string; plateNumber: string }[] = [];
    for (const spec of truckSpecs) {
      trucks.push(await tx.truck.create({ data: { companyId, ...spec } }));
    }

    // 4. Seed 9 drivers
    const driverSpecs = [
      { name: 'Ahmed Khalil', phone: '555-0101', licenseNumber: 'CDL-B-4410', status: DriverStatus.AVAILABLE, notes: 'Morning wholesale route lead' },
      { name: 'Sarah Mitchell', phone: '555-0102', licenseNumber: 'CDL-B-4512', status: DriverStatus.ON_TRIP, notes: 'Cold-chain certified' },
      { name: 'James Rodriguez', phone: '555-0103', licenseNumber: 'CDL-A-7732', status: DriverStatus.AVAILABLE, notes: 'Multi-stop downtown specialist' },
      { name: 'Maria Santos', phone: '555-0104', licenseNumber: 'CDL-A-8821', status: DriverStatus.ON_TRIP, notes: 'Flatbed & forklift jobsite delivery' },
      { name: 'David Park', phone: '555-0105', licenseNumber: 'CDL-B-3392', status: DriverStatus.AVAILABLE, notes: 'Suburban West coverage' },
      { name: 'Fatima Al-Hassan', phone: '555-0106', licenseNumber: 'CDL-B-1123', status: DriverStatus.AVAILABLE, notes: 'Early-AM hospitality routes' },
      { name: 'Thomas Weber', phone: '555-0107', licenseNumber: 'CDL-B-2234', status: DriverStatus.OFF_DUTY, notes: 'Off rotation until Monday' },
      { name: 'Rachel Kim', phone: '555-0108', licenseNumber: 'CDL-B-3345', status: DriverStatus.AVAILABLE, notes: 'Backup & rush deliveries' },
      { name: 'Omar Farouk', phone: '555-0109', licenseNumber: 'CDL-A-4456', status: DriverStatus.AVAILABLE, notes: 'Regional pallet transfer' },
    ];
    const drivers: { id: string; name: string }[] = [];
    for (const spec of driverSpecs) {
      drivers.push(await tx.driver.create({ data: { companyId, ...spec } }));
    }

    // 5. Seed a completed CSV import job so /import/history has realistic context
    const importJob = await tx.importJob.create({
      data: {
        companyId,
        filename: 'morning-wholesale-orders.csv',
        sourceType: DeliverySource.CSV,
        status: ImportStatus.COMPLETED,
        uploadedBy: demoUserId ?? '00000000-0000-4000-8000-000000000001',
        startedAt: atLocalTime(now, 0, 7, 15),
        completedAt: atLocalTime(now, 0, 7, 16),
        summary: {
          totalRows: 3,
          inserted: 3,
          updated: 0,
          skipped: 0,
          failed: 0,
          totalDurationMs: 420,
        },
        rows: {
          create: [
            {
              rowNumber: 1,
              status: ImportRowStatus.IMPORTED,
              rawData: { customer: 'Metro Office Supplies', address: '120 Market St, Suite 400', weight: '780' },
              mappedData: { customerName: 'Metro Office Supplies', weight: 780 },
            },
            {
              rowNumber: 2,
              status: ImportRowStatus.IMPORTED,
              rawData: { customer: 'Harbor Seafood Market', address: '42 Pier Rd, Dock 4', weight: '950' },
              mappedData: { customerName: 'Harbor Seafood Market', weight: 950 },
            },
            {
              rowNumber: 3,
              status: ImportRowStatus.IMPORTED,
              rawData: { customer: 'Atlas Auto Parts', address: '810 Industrial Pkwy', weight: '1300' },
              mappedData: { customerName: 'Atlas Auto Parts', weight: 1300 },
            },
          ],
        },
      },
    });

    // 6. Seed 19 curated deliveries spanning -2d .. +3d
    const depot = 'Northwind Central Depot, 1400 Logistics Way';
    const deliverySpecs = [
      // 0-3: Completed yesterday & two days ago
      {
        customer: 'TechVault Electronics',
        address: '12 Silicon Way, Tech Park',
        notes: 'Use tail lift at receiving bay B.',
        status: DeliveryStatus.DELIVERED,
        dayOffset: -2,
        hour: 10,
        source: DeliverySource.MANUAL,
        externalId: 'ORD-2041',
        items: [
          { name: 'Display Panels 55"', sku: 'DSP-55', qty: 12, unit: 'cartons', type: UnitType.STANDARD_WEIGHT, uWeight: 22, tWeight: 264 },
          { name: 'Workstation Docks', sku: 'DCK-09', qty: 30, unit: 'boxes', type: UnitType.STANDARD_WEIGHT, uWeight: 4, tWeight: 120 },
        ],
      },
      {
        customer: 'Riverside Medical Supply',
        address: '88 Hospital Blvd, Receiving Dock',
        notes: 'Sign with receiving supervisor.',
        status: DeliveryStatus.DELIVERED,
        dayOffset: -1,
        hour: 9,
        source: DeliverySource.MANUAL,
        externalId: 'ORD-2048',
        items: [
          { name: 'Sterile Gloves Case', sku: 'MED-GLV', qty: 40, unit: 'cartons', type: UnitType.STANDARD_WEIGHT, uWeight: 6, tWeight: 240 },
          { name: 'Saline Cartons', sku: 'MED-SAL', qty: 25, unit: 'boxes', type: UnitType.STANDARD_WEIGHT, uWeight: 12, tWeight: 300 },
        ],
      },
      {
        customer: 'CoolBrew Beverage Co.',
        address: '305 Harbor Rd, Gate 2',
        notes: 'Verify seal number at gate.',
        status: DeliveryStatus.DELIVERED,
        dayOffset: -1,
        hour: 13,
        source: DeliverySource.MANUAL,
        externalId: 'ORD-2049',
        items: [
          { name: 'Beverage Kegs', sku: 'BEV-KEG', qty: 28, unit: 'units', type: UnitType.STANDARD_WEIGHT, uWeight: 55, tWeight: 1540 },
          { name: 'Sparkling Water Pallets', sku: 'BEV-WTR', qty: 4, unit: 'pallets', type: UnitType.STANDARD_WEIGHT, uWeight: 600, tWeight: 2400 },
        ],
      },
      {
        customer: 'Crescent Pharma Distribution',
        address: '19 Commerce Dr, Unit 1',
        notes: 'Seal inspection flagged crushed outer cartons — awaiting QA release.',
        status: DeliveryStatus.RETURNED,
        dayOffset: -1,
        hour: 15,
        source: DeliverySource.MANUAL,
        externalId: 'ORD-2050',
        items: [
          { name: 'OTC Supply Cartons', sku: 'PHM-OTC', qty: 50, unit: 'cartons', type: UnitType.STANDARD_WEIGHT, uWeight: 10, tWeight: 500 },
        ],
      },
      // 4-8: Today (DELIVERED partial, IN_TRANSIT + ASSIGNED on dispatched/active plans)
      {
        customer: 'FreshMart Supermarket',
        address: '45 Retail Ave, Cold Dock',
        notes: 'Keep chilled between 2-4 C.',
        status: DeliveryStatus.DELIVERED,
        dayOffset: 0,
        hour: 10,
        source: DeliverySource.MANUAL,
        externalId: 'ORD-2061',
        items: [
          { name: 'Dairy Pallets', sku: 'DRY-PAL', qty: 3, unit: 'pallets', type: UnitType.STANDARD_WEIGHT, uWeight: 480, tWeight: 1440 },
          { name: 'Fresh Produce Crates', sku: 'PRD-CRT', qty: 90, unit: 'crates', type: UnitType.VARIABLE_WEIGHT, uWeight: 15, tWeight: 1350 },
        ],
      },
      {
        customer: 'Harbor Seafood Market',
        address: '42 Pier Rd, Dock 4',
        notes: 'Cold storage dock check-in.',
        status: DeliveryStatus.IN_TRANSIT,
        dayOffset: 0,
        hour: 11,
        source: DeliverySource.CSV,
        externalId: 'ORD-2062',
        importJobId: importJob.id,
        items: [
          { name: 'Chilled Seafood Boxes', sku: 'SEA-CH', qty: 30, unit: 'boxes', type: UnitType.VARIABLE_WEIGHT, uWeight: 25, tWeight: 750 },
          { name: 'Insulated Ice Packs', sku: 'ICE-01', qty: 10, unit: 'cartons', type: UnitType.STANDARD_WEIGHT, uWeight: 20, tWeight: 200 },
        ],
      },
      {
        customer: 'BuildRight Construction',
        address: 'Site 4B, West Industrial Zone',
        notes: 'Call foreman 20 minutes before arrival.',
        status: DeliveryStatus.IN_TRANSIT,
        dayOffset: 0,
        hour: 13,
        source: DeliverySource.MANUAL,
        externalId: 'ORD-2063',
        items: [
          { name: 'Portland Cement Bags', sku: 'CMT-50', qty: 140, unit: 'bags', type: UnitType.STANDARD_WEIGHT, uWeight: 25, tWeight: 3500 },
          { name: 'Ceramic Floor Pallets', sku: 'TIL-PAL', qty: 4, unit: 'pallets', type: UnitType.STANDARD_WEIGHT, uWeight: 750, tWeight: 3000 },
        ],
      },
      {
        customer: 'Pinnacle Manufacturing',
        address: '702 Factory Row, Bay 8',
        notes: 'Overhead crane offload.',
        status: DeliveryStatus.IN_TRANSIT,
        dayOffset: 0,
        hour: 14,
        source: DeliverySource.MANUAL,
        externalId: 'ORD-2064',
        items: [
          { name: 'Steel Tubing Bundles', sku: 'STL-TB', qty: 35, unit: 'bundles', type: UnitType.STANDARD_WEIGHT, uWeight: 100, tWeight: 3500 },
          { name: 'Bearing Cases', sku: 'BRG-08', qty: 12, unit: 'boxes', type: UnitType.STANDARD_WEIGHT, uWeight: 25, tWeight: 300 },
        ],
      },
      {
        customer: 'SavorBite Restaurant Group',
        address: '210 Culinary District, Rear Alley',
        notes: 'Kitchen receiving entrance.',
        status: DeliveryStatus.ASSIGNED,
        dayOffset: 0,
        hour: 16,
        source: DeliverySource.MANUAL,
        externalId: 'ORD-2065',
        items: [
          { name: 'Dry Pantry Cases', sku: 'RST-DRY', qty: 35, unit: 'cartons', type: UnitType.STANDARD_WEIGHT, uWeight: 18, tWeight: 630 },
        ],
      },
      // 9-10: Today unassigned PENDING deliveries (including reopened Attempt #1 delivery)
      {
        customer: 'Metro Office Supplies',
        address: '120 Market St, Suite 400',
        notes: 'Freight elevator closes at 17:00.',
        status: DeliveryStatus.PENDING,
        dayOffset: 0,
        hour: 15,
        source: DeliverySource.CSV,
        externalId: 'ORD-2055',
        importJobId: importJob.id,
        items: [
          { name: 'Copy Paper Cases', sku: 'PPR-A4', qty: 50, unit: 'cartons', type: UnitType.STANDARD_WEIGHT, uWeight: 12, tWeight: 600 },
          { name: 'Task Chairs', sku: 'FUR-CHR', qty: 12, unit: 'pieces', type: UnitType.PIECE_BASED, uWeight: 15, tWeight: 180 },
        ],
      },
      {
        customer: 'Oakridge Hardware Co.',
        address: '550 Timber Mill Rd',
        notes: 'Reopened after prior closed-gate attempt — rescheduled for today afternoon.',
        status: DeliveryStatus.PENDING,
        dayOffset: 0,
        hour: 16,
        source: DeliverySource.MANUAL,
        externalId: 'ORD-2044',
        items: [
          { name: 'Fastener Kegs', sku: 'HRD-FST', qty: 45, unit: 'boxes', type: UnitType.STANDARD_WEIGHT, uWeight: 24, tWeight: 1080 },
        ],
      },
      // 11-17: Tomorrow & +2/+3 day deliveries (mix of ASSIGNED on draft/ready plans + PENDING queue)
      {
        customer: 'Atlas Auto Parts',
        address: '810 Industrial Pkwy',
        notes: 'Service desk bay 1.',
        status: DeliveryStatus.ASSIGNED,
        dayOffset: 1,
        hour: 9,
        source: DeliverySource.CSV,
        externalId: 'ORD-2070',
        importJobId: importJob.id,
        items: [
          { name: 'Brake Rotor Cases', sku: 'AUT-BRK', qty: 50, unit: 'boxes', type: UnitType.STANDARD_WEIGHT, uWeight: 10, tWeight: 500 },
          { name: 'Crate Assemblies', sku: 'AUT-ENG', qty: 2, unit: 'pallets', type: UnitType.STANDARD_WEIGHT, uWeight: 400, tWeight: 800 },
        ],
      },
      {
        customer: 'King Bakery Wholesale',
        address: '14 Baker Ave',
        notes: 'Morning flour drop.',
        status: DeliveryStatus.ASSIGNED,
        dayOffset: 1,
        hour: 10,
        source: DeliverySource.MANUAL,
        externalId: 'ORD-2071',
        items: [
          { name: 'Bread Flour Sacks', sku: 'FLR-25', qty: 90, unit: 'bags', type: UnitType.STANDARD_WEIGHT, uWeight: 25, tWeight: 2250 },
          { name: 'Cane Sugar Bags', sku: 'SGR-25', qty: 40, unit: 'bags', type: UnitType.STANDARD_WEIGHT, uWeight: 25, tWeight: 1000 },
        ],
      },
      {
        customer: 'Bright Spark Electrical',
        address: '905 Conduit Way',
        notes: null,
        status: DeliveryStatus.ASSIGNED,
        dayOffset: 1,
        hour: 11,
        source: DeliverySource.MANUAL,
        externalId: 'ORD-2072',
        items: [
          { name: 'Armored Cable Reels', sku: 'ELC-CBL', qty: 30, unit: 'bundles', type: UnitType.STANDARD_WEIGHT, uWeight: 35, tWeight: 1050 },
          { name: 'Breaker Panels', sku: 'ELC-PNL', qty: 8, unit: 'pieces', type: UnitType.PIECE_BASED, uWeight: 25, tWeight: 200 },
        ],
      },
      {
        customer: 'Garden Grove Nursery',
        address: '77 Greenery Ln',
        notes: 'Unload next to south greenhouse.',
        status: DeliveryStatus.ASSIGNED,
        dayOffset: 1,
        hour: 14,
        source: DeliverySource.MANUAL,
        externalId: 'ORD-2073',
        items: [
          { name: 'Potting Soil Bags', sku: 'SOIL-20', qty: 110, unit: 'bags', type: UnitType.STANDARD_WEIGHT, uWeight: 20, tWeight: 2200 },
          { name: 'Terracotta Planters', sku: 'PLN-TC', qty: 3, unit: 'pallets', type: UnitType.STANDARD_WEIGHT, uWeight: 320, tWeight: 960 },
        ],
      },
      {
        customer: 'Summit Sports & Outdoors',
        address: '300 Adventure Plaza, Dock C',
        notes: null,
        status: DeliveryStatus.PENDING,
        dayOffset: 2,
        hour: 10,
        source: DeliverySource.MANUAL,
        externalId: 'ORD-2078',
        items: [
          { name: 'Packaged Bikes', sku: 'BIK-MTN', qty: 14, unit: 'pieces', type: UnitType.PIECE_BASED, uWeight: 18, tWeight: 252 },
          { name: 'Camping Shelter Cartons', sku: 'TNT-CMP', qty: 25, unit: 'cartons', type: UnitType.STANDARD_WEIGHT, uWeight: 14, tWeight: 350 },
        ],
      },
      {
        customer: 'Pacific Paper & Packaging',
        address: '18 Mill Way',
        notes: 'Standard dock delivery.',
        status: DeliveryStatus.PENDING,
        dayOffset: 2,
        hour: 13,
        source: DeliverySource.MANUAL,
        externalId: 'ORD-2079',
        items: [
          { name: 'Corrugated Box Pallets', sku: 'PKG-BOX', qty: 6, unit: 'pallets', type: UnitType.STANDARD_WEIGHT, uWeight: 250, tWeight: 1500 },
          { name: 'Carton Sealing Tape', sku: 'PKG-TAP', qty: 40, unit: 'cartons', type: UnitType.STANDARD_WEIGHT, uWeight: 12, tWeight: 480 },
        ],
      },
      {
        customer: 'The Daily Grind Roasters',
        address: '62 High St, Shop 4',
        notes: null,
        status: DeliveryStatus.PENDING,
        dayOffset: 3,
        hour: 8,
        source: DeliverySource.MANUAL,
        externalId: 'ORD-2082',
        items: [
          { name: 'Roasted Bean Bags', sku: 'COF-BN', qty: 24, unit: 'bags', type: UnitType.STANDARD_WEIGHT, uWeight: 15, tWeight: 360 },
          { name: 'Cup Sleeves & Lids', sku: 'CUP-01', qty: 30, unit: 'cartons', type: UnitType.STANDARD_WEIGHT, uWeight: 8, tWeight: 240 },
        ],
      },
      {
        customer: 'Valley Grocers',
        address: '144 Meadow Ln, Rear Receiving',
        notes: 'Gate locked during morning drop — failed attempt awaiting follow-up.',
        status: DeliveryStatus.FAILED,
        dayOffset: -1,
        hour: 11,
        source: DeliverySource.MANUAL,
        externalId: 'ORD-2051',
        items: [
          { name: 'Shelf-Stable Goods', sku: 'GRC-DRY', qty: 28, unit: 'cartons', type: UnitType.STANDARD_WEIGHT, uWeight: 16, tWeight: 448 },
        ],
      },
    ];

    const deliveries: { id: string; customerName: string }[] = [];
    for (const del of deliverySpecs) {
      const totalWeight = del.items.reduce((sum, item) => sum + item.tWeight, 0);
      const created = await tx.delivery.create({
        data: {
          companyId,
          customerName: del.customer,
          pickupAddress: depot,
          deliveryAddress: del.address,
          notes: del.notes,
          status: del.status,
          weight: totalWeight,
          scheduledDate: atLocalTime(now, del.dayOffset, del.hour),
          source: del.source,
          externalId: del.externalId,
          importJobId: 'importJobId' in del ? del.importJobId : null,
          items: {
            create: del.items.map((item, idx) => ({
              productName: item.name,
              sku: item.sku,
              quantity: item.qty,
              quantityUnit: item.unit,
              unitType: item.type,
              unitWeight: item.uWeight,
              totalWeight: item.tWeight,
              sortOrder: idx,
            })),
          },
        },
        select: { id: true, customerName: true },
      });
      deliveries.push(created);
    }

    // 7. Seed 7 curated Load Plans spanning -2d .. +1d (including 1 intentional conflict + 1 missing driver)
    const box1 = trucks[0];
    const box2 = trucks[1];
    const flatbed = trucks[2];
    const reefer = trucks[3];
    const sprinter = trucks[4];
    const semi = trucks[5];

    const ahmed = drivers[0];
    const sarah = drivers[1];
    const james = drivers[2];
    const maria = drivers[3];

    const planConfigs = [
      {
        // Reconciled successful run (-2d) — includes historical failed Attempt #1 on Oakridge (index 10) + successful TechVault (index 0)
        dayOffset: -2,
        truckId: sprinter.id,
        driverId: james.id,
        status: LoadPlanStatus.COMPLETED,
        dispatchedAt: atLocalTime(now, -2, 8, 10),
        reconciledAt: atLocalTime(now, -2, 16, 45),
        notes: 'Two-day-ago run with 1 delivered and 1 failed stop reopened for re-planning.',
        deliveryIndices: [0, 10],
      },
      {
        // Yesterday reconciled load with mixed outcomes (2 delivered, 1 failed ORD-2051 index 18, 1 returned ORD-2050 index 3)
        dayOffset: -1,
        truckId: box1.id,
        driverId: james.id,
        status: LoadPlanStatus.COMPLETED,
        dispatchedAt: atLocalTime(now, -1, 8, 0),
        reconciledAt: atLocalTime(now, -1, 17, 15),
        notes: 'Yesterday run — reconciled with 2 delivered, 1 failed attempt, and 1 damaged return.',
        deliveryIndices: [1, 2, 18, 3],
      },
      {
        // Active dispatched load with partial execution (FreshMart delivered, Harbor Seafood awaiting outcome)
        dayOffset: 0,
        truckId: reefer.id,
        driverId: sarah.id,
        status: LoadPlanStatus.DISPATCHED,
        dispatchedAt: atLocalTime(now, 0, 8, 15),
        reconciledAt: null as Date | null,
        notes: 'Morning chilled food run — FreshMart delivered; Harbor Seafood awaiting outcome.',
        deliveryIndices: [4, 5],
      },
      {
        dayOffset: 0,
        truckId: flatbed.id,
        driverId: maria.id,
        status: LoadPlanStatus.DISPATCHED,
        dispatchedAt: atLocalTime(now, 0, 8, 25),
        reconciledAt: null as Date | null,
        notes: 'Industrial & jobsite steel/cement run — awaiting stop outcomes.',
        deliveryIndices: [6, 7],
      },
      {
        // Deliberate scheduling conflict: Box Truck 02 + driver missing on DRAFT plan
        dayOffset: 0,
        truckId: box2.id,
        driverId: null as string | null,
        status: LoadPlanStatus.DRAFT,
        dispatchedAt: null as Date | null,
        reconciledAt: null as Date | null,
        notes: 'Afternoon rush run — driver assignment needed.',
        deliveryIndices: [8],
      },
      {
        dayOffset: 1,
        truckId: box2.id,
        driverId: ahmed.id,
        status: LoadPlanStatus.READY,
        dispatchedAt: null as Date | null,
        reconciledAt: null as Date | null,
        notes: 'Tomorrow early wholesale dispatch.',
        deliveryIndices: [11, 12],
      },
      {
        // Deliberate overlap with tomorrow READY plan (Ahmed Khalil double-booked) to showcase conflict detection
        dayOffset: 1,
        truckId: semi.id,
        driverId: ahmed.id,
        status: LoadPlanStatus.DRAFT,
        dispatchedAt: null as Date | null,
        reconciledAt: null as Date | null,
        notes: 'Tomorrow bulk electrical & nursery staging — reassign driver to resolve overlap with Box Truck 02 before marking READY.',
        deliveryIndices: [13, 14],
      },
    ];

    const createdPlans: { id: string }[] = [];
    const planItemsToCreate: Prisma.LoadPlanItemCreateManyInput[] = [];

    for (let pIdx = 0; pIdx < planConfigs.length; pIdx++) {
      const cfg = planConfigs[pIdx];
      let recSummary: Prisma.InputJsonValue | undefined = undefined;
      if (pIdx === 0) {
        recSummary = computeReconciliationSummary(
          [
            { deliveryId: deliveries[0].id, customerName: deliveries[0].customerName, status: 'DELIVERED' },
            { deliveryId: deliveries[10].id, customerName: deliveries[10].customerName, status: 'FAILED' },
          ],
          [
            { deliveryId: deliveries[0].id, outcome: 'DELIVERED' },
            { deliveryId: deliveries[10].id, outcome: 'FAILED_ATTEMPT' },
          ]
        ) as unknown as Prisma.InputJsonValue;
      } else if (pIdx === 1) {
        recSummary = computeReconciliationSummary(
          [
            { deliveryId: deliveries[1].id, customerName: deliveries[1].customerName, status: 'DELIVERED' },
            { deliveryId: deliveries[2].id, customerName: deliveries[2].customerName, status: 'DELIVERED' },
            { deliveryId: deliveries[18].id, customerName: deliveries[18].customerName, status: 'FAILED' },
            { deliveryId: deliveries[3].id, customerName: deliveries[3].customerName, status: 'RETURNED' },
          ],
          [
            { deliveryId: deliveries[1].id, outcome: 'DELIVERED' },
            { deliveryId: deliveries[2].id, outcome: 'DELIVERED' },
            { deliveryId: deliveries[18].id, outcome: 'FAILED_ATTEMPT' },
            { deliveryId: deliveries[3].id, outcome: 'RETURNED' },
          ]
        ) as unknown as Prisma.InputJsonValue;
      }

      const lp = await tx.loadPlan.create({
        data: {
          companyId,
          truckId: cfg.truckId,
          driverId: cfg.driverId,
          status: cfg.status,
          date: atLocalTime(now, cfg.dayOffset, 8),
          dispatchedAt: cfg.dispatchedAt,
          reconciledAt: cfg.reconciledAt,
          reconciledByUserId: cfg.reconciledAt ? demoUserId : null,
          reconciliationSummary: recSummary,
          notes: cfg.notes,
        },
      });
      createdPlans.push(lp);

      cfg.deliveryIndices.forEach((delIdx, orderIdx) => {
        const d = deliveries[delIdx];
        if (d) {
          planItemsToCreate.push({
            loadPlanId: lp.id,
            deliveryId: d.id,
            sortOrder: orderIdx + 1,
          });
        }
      });
    }

    if (planItemsToCreate.length > 0) {
      await tx.loadPlanItem.createMany({ data: planItemsToCreate });
    }

    // 7b. Seed Sprint 21 Execution Attempt records
    const executionAttemptRows: Prisma.DeliveryExecutionAttemptCreateManyInput[] = [
      // Plan 0 (-2d completed): TechVault delivered; Oakridge failed Attempt #1 (later reopened to PENDING)
      {
        companyId,
        deliveryId: deliveries[0].id,
        loadPlanId: createdPlans[0].id,
        attemptNumber: 1,
        outcome: DeliveryExecutionOutcome.DELIVERED,
        occurredAt: atLocalTime(now, -2, 11, 20),
        recordedAt: atLocalTime(now, -2, 16, 30),
        recordedByUserId: demoUserId,
        recordedByLabel: 'demo-dispatcher@northwind.example',
      },
      {
        companyId,
        deliveryId: deliveries[10].id,
        loadPlanId: createdPlans[0].id,
        attemptNumber: 1,
        outcome: DeliveryExecutionOutcome.FAILED_ATTEMPT,
        reasonCode: DeliveryFailureReason.BUSINESS_CLOSED,
        notes: 'Yard gate closed on arrival; customer later requested re-dispatch.',
        occurredAt: atLocalTime(now, -2, 14, 15),
        recordedAt: atLocalTime(now, -2, 16, 35),
        recordedByUserId: demoUserId,
        recordedByLabel: 'demo-dispatcher@northwind.example',
      },
      // Plan 1 (-1d reconciled mixed): Riverside + CoolBrew delivered, Valley Grocers failed, Crescent Pharma returned
      {
        companyId,
        deliveryId: deliveries[1].id,
        loadPlanId: createdPlans[1].id,
        attemptNumber: 1,
        outcome: DeliveryExecutionOutcome.DELIVERED,
        occurredAt: atLocalTime(now, -1, 10, 5),
        recordedAt: atLocalTime(now, -1, 16, 50),
        recordedByUserId: demoUserId,
        recordedByLabel: 'demo-dispatcher@northwind.example',
      },
      {
        companyId,
        deliveryId: deliveries[2].id,
        loadPlanId: createdPlans[1].id,
        attemptNumber: 1,
        outcome: DeliveryExecutionOutcome.DELIVERED,
        occurredAt: atLocalTime(now, -1, 13, 25),
        recordedAt: atLocalTime(now, -1, 16, 55),
        recordedByUserId: demoUserId,
        recordedByLabel: 'demo-dispatcher@northwind.example',
      },
      {
        companyId,
        deliveryId: deliveries[18].id,
        loadPlanId: createdPlans[1].id,
        attemptNumber: 1,
        outcome: DeliveryExecutionOutcome.FAILED_ATTEMPT,
        reasonCode: DeliveryFailureReason.RECIPIENT_UNAVAILABLE,
        notes: 'No receiving staff at rear dock after 15 minutes.',
        occurredAt: atLocalTime(now, -1, 11, 30),
        recordedAt: atLocalTime(now, -1, 17, 0),
        recordedByUserId: demoUserId,
        recordedByLabel: 'demo-dispatcher@northwind.example',
      },
      {
        companyId,
        deliveryId: deliveries[3].id,
        loadPlanId: createdPlans[1].id,
        attemptNumber: 1,
        outcome: DeliveryExecutionOutcome.RETURNED,
        reasonCode: DeliveryFailureReason.DAMAGED_GOODS,
        notes: 'Outer cartons crushed near pallet corner; returned for warehouse QA check.',
        occurredAt: atLocalTime(now, -1, 15, 10),
        recordedAt: atLocalTime(now, -1, 17, 5),
        recordedByUserId: demoUserId,
        recordedByLabel: 'demo-dispatcher@northwind.example',
      },
      // Plan 2 (Today dispatched, partially recorded): FreshMart delivered; Harbor Seafood still awaiting
      {
        companyId,
        deliveryId: deliveries[4].id,
        loadPlanId: createdPlans[2].id,
        attemptNumber: 1,
        outcome: DeliveryExecutionOutcome.DELIVERED,
        occurredAt: atLocalTime(now, 0, 10, 40),
        recordedAt: atLocalTime(now, 0, 10, 45),
        recordedByUserId: demoUserId,
        recordedByLabel: 'demo-dispatcher@northwind.example',
      },
    ];
    await tx.deliveryExecutionAttempt.createMany({ data: executionAttemptRows });

    // 8. Seed 3 active Customer Tracking Links + milestones (Delivered, In Transit, Failed Attempt)
    const trackingTargets = [
      { deliveryIdx: 4, etaOffsetHours: 2, label: 'Delivered at Cold Dock', state: 'DELIVERED' as const },
      { deliveryIdx: 6, etaOffsetHours: 4, label: 'Dispatched from Northwind Central Depot', state: 'IN_TRANSIT' as const },
      { deliveryIdx: 18, etaOffsetHours: -2, label: 'Delivery attempt unsuccessful', state: 'FAILED' as const },
    ];
    let trackingEventsCount = 0;

    for (const target of trackingTargets) {
      const deliv = deliveries[target.deliveryIdx];
      if (!deliv) continue;
      const rawToken = generateRawTrackingToken();
      await tx.shipmentTrackingLink.create({
        data: {
          companyId,
          deliveryId: deliv.id,
          tokenHash: hashTrackingToken(rawToken),
          tokenCiphertext: encryptTrackingToken(rawToken),
          tokenPreview: maskTrackingToken(rawToken),
          status: TrackingLinkStatus.ACTIVE,
          estimatedDeliveryAt:
            target.state === 'FAILED'
              ? null
              : new Date(now.getTime() + target.etaOffsetHours * 60 * 60 * 1000),
          expiresAt: addDays(now, 14),
          createdByUserId: demoUserId,
        },
      });

      const eventsForTarget: Prisma.DeliveryTrackingEventCreateManyInput[] = [
        {
          companyId,
          deliveryId: deliv.id,
          eventType: TrackingEventType.DELIVERY_CREATED,
          title: 'Order confirmed at depot',
          description: 'Delivery scheduled for dispatch.',
          locationLabel: 'Northwind Central Depot',
          occurredAt: subDays(now, 2),
          customerVisible: true,
          createdByUserId: demoUserId,
        },
        {
          companyId,
          deliveryId: deliv.id,
          eventType: TrackingEventType.DISPATCHED,
          title: 'Dispatched from depot',
          description: 'Carrier vehicle departed depot.',
          locationLabel: 'Northwind Central Depot',
          occurredAt:
            target.state === 'FAILED' ? atLocalTime(now, -1, 8, 0) : atLocalTime(now, 0, 8, 15),
          customerVisible: true,
          createdByUserId: demoUserId,
        },
        target.state === 'DELIVERED'
          ? {
              companyId,
              deliveryId: deliv.id,
              eventType: TrackingEventType.DELIVERED,
              title: 'Delivered',
              description: 'Shipment delivered to destination.',
              locationLabel: '45 Retail Ave, Cold Dock',
              occurredAt: atLocalTime(now, 0, 10, 40),
              customerVisible: true,
              createdByUserId: demoUserId,
            }
          : target.state === 'FAILED'
            ? {
                companyId,
                deliveryId: deliv.id,
                eventType: TrackingEventType.DELIVERY_ATTEMPT_FAILED,
                title: 'Delivery Attempt Unsuccessful',
                description: 'Delivery could not be completed. Further updates will follow.',
                locationLabel: null,
                occurredAt: atLocalTime(now, -1, 11, 30),
                customerVisible: true,
                createdByUserId: demoUserId,
              }
            : {
                companyId,
                deliveryId: deliv.id,
                eventType: TrackingEventType.IN_TRANSIT,
                title: 'In transit to destination',
                description: 'Updated by dispatch control.',
                locationLabel: 'Regional corridor',
                occurredAt: atLocalTime(now, 0, 9, 30),
                customerVisible: true,
                createdByUserId: demoUserId,
              },
      ];
      await tx.deliveryTrackingEvent.createMany({ data: eventsForTarget });
      trackingEventsCount += eventsForTarget.length;
    }

    // 9. Seed Activity Timeline events
    const activityRows: Prisma.ActivityEventCreateManyInput[] = [
      {
        companyId,
        entityType: 'LOAD_PLAN',
        entityId: createdPlans[1].id,
        type: 'LOAD_PLAN_COMPLETED',
        message: 'Yesterday plan reconciled & closed: 2 delivered, 1 failed attempt, 1 returned.',
        actorId: demoUserId,
        actorLabel: 'demo-dispatcher@northwind.example',
        createdAt: atLocalTime(now, -1, 17, 15),
      },
      {
        companyId,
        entityType: 'LOAD_PLAN',
        entityId: createdPlans[2].id,
        type: 'LOAD_PLAN_DISPATCHED',
        message: 'Dispatched Reefer 04 with 2 chilled stops (Sarah Mitchell)',
        actorId: demoUserId,
        actorLabel: 'demo-dispatcher@northwind.example',
        createdAt: atLocalTime(now, 0, 8, 15),
      },
      {
        companyId,
        entityType: 'LOAD_PLAN',
        entityId: createdPlans[3].id,
        type: 'LOAD_PLAN_DISPATCHED',
        message: 'Dispatched Flatbed 03 with 2 industrial stops (Maria Santos)',
        actorId: demoUserId,
        actorLabel: 'demo-dispatcher@northwind.example',
        createdAt: atLocalTime(now, 0, 8, 25),
      },
      {
        companyId,
        entityType: 'DELIVERY',
        entityId: deliveries[4].id,
        type: 'DELIVERY_OUTCOME_RECORDED',
        message: 'Attempt #1 recorded: Delivered.',
        actorId: demoUserId,
        actorLabel: 'demo-dispatcher@northwind.example',
        createdAt: atLocalTime(now, 0, 10, 45),
      },
      {
        companyId,
        entityType: 'DELIVERY',
        entityId: deliveries[10].id,
        type: 'DELIVERY_REOPENED_FOR_REPLANNING',
        message: 'Oakridge Hardware Co. reopened to PENDING for re-planning after business-closed attempt.',
        actorId: demoUserId,
        actorLabel: 'demo-dispatcher@northwind.example',
        createdAt: atLocalTime(now, -1, 18, 0),
      },
    ];
    await tx.activityEvent.createMany({ data: activityRows });

    // 10. Seed Saved Views if demoUserId is available
    let savedViewsCount = 0;
    if (demoUserId) {
      await tx.savedView.createMany({
        data: [
          {
            companyId,
            userId: demoUserId,
            workspace: 'deliveries',
            name: 'Pending Queue',
            query: 'status=PENDING',
          },
          {
            companyId,
            userId: demoUserId,
            workspace: 'dispatch',
            name: 'Missing Driver',
            query: 'assignment=UNASSIGNED_DRIVER',
          },
        ],
      });
      savedViewsCount = 2;
    }

    return {
      companyId,
      companyName: curatedName,
      counts: {
        trucks: trucks.length,
        drivers: drivers.length,
        deliveries: deliveries.length,
        loadPlans: createdPlans.length,
        executionAttempts: executionAttemptRows.length,
        trackingLinks: trackingTargets.length,
        trackingEvents: trackingEventsCount,
        activityEvents: activityRows.length,
        savedViews: savedViewsCount,
        importJobs: 1,
      },
    };
    },
    { maxWait: 15000, timeout: 60000 }
  );
}
