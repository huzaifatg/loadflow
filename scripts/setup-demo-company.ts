// ─── Provision or Verify Isolated Demo Company ───────────────────────────────
// Usage: npx tsx scripts/setup-demo-company.ts
// Ensures DEMO_USER_EMAIL belongs to a dedicated `isDemo = true` Company (never
// sharing a workspace with real customers or QA accounts).

import { prisma } from '../lib/prisma';

async function main() {
  const demoEmail = process.env.DEMO_USER_EMAIL?.trim().toLowerCase();
  if (!demoEmail) {
    console.error('DEMO_USER_EMAIL is required in environment.');
    process.exit(1);
  }

  const users = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM auth.users WHERE lower(email) = ${demoEmail} LIMIT 1
  `;
  const userId = users[0]?.id;
  if (!userId) {
    console.error(`Demo user ${demoEmail} was not found in auth.users.`);
    process.exit(1);
  }

  const existingMemberships = await prisma.companyMember.findMany({
    where: { userId },
    include: { company: true },
  });

  if (existingMemberships.length > 1) {
    console.error(
      `Demo user ${demoEmail} belongs to ${existingMemberships.length} companies. Resolve manually before proceeding.`
    );
    process.exit(1);
  }

  if (existingMemberships.length === 1) {
    const { company } = existingMemberships[0];
    const memberCount = await prisma.companyMember.count({
      where: { companyId: company.id },
    });
    if (memberCount > 1) {
      console.error(
        `Refusing to mark company "${company.name}" (${company.id}) as isDemo=true because it has ${memberCount} members.`
      );
      process.exit(1);
    }

    await prisma.company.update({
      where: { id: company.id },
      data: { isDemo: true, subscriptionStatus: 'PILOT' },
    });
    console.log(`✅ Marked dedicated company ${company.name} (${company.id}) as isDemo=true.`);
    console.log(`Set DEMO_COMPANY_ID="${company.id}" in your deployment environment.`);
    return;
  }

  const created = await prisma.$transaction(async (tx) => {
    const company = await tx.company.create({
      data: {
        name: 'Northwind Regional Distribution (Demo)',
        displayName: 'Northwind Regional (Demo)',
        fullName: 'Demo Dispatcher',
        isDemo: true,
        subscriptionStatus: 'PILOT',
        units: 'metric',
      },
    });
    await tx.companyMember.create({
      data: {
        companyId: company.id,
        userId,
        role: 'OWNER',
      },
    });
    return company;
  });

  console.log(`✅ Created isolated demo company ${created.name} (${created.id}).`);
  console.log(`Set DEMO_COMPANY_ID="${created.id}" in your deployment environment.`);
}

main()
  .catch((err) => {
    console.error('Demo setup failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
