import { prisma } from '../lib/prisma';
import { NonDemoCompanyError, resetDemoCompany } from '../lib/services/demo-reset';

async function main() {
  console.log('Starting curated demo seed process...');

  const demoEmail = process.env.DEMO_USER_EMAIL?.trim().toLowerCase();
  if (!demoEmail) {
    console.error('DEMO_USER_EMAIL must be set in environment variables.');
    process.exit(1);
  }

  const users = await prisma.$queryRaw<{ id: string; email: string }[]>`
    SELECT id, email FROM auth.users WHERE lower(email) = ${demoEmail} LIMIT 1
  `;

  if (!users || users.length === 0) {
    console.error(`Demo user (${demoEmail}) not found in auth.users!`);
    process.exit(1);
  }

  const demoUserId = users[0].id;
  const member = await prisma.companyMember.findFirst({
    where: { userId: demoUserId },
    include: { company: true },
  });

  if (!member?.company) {
    console.error('No company membership found for demo user. Run setup-demo-company.ts first.');
    process.exit(1);
  }

  if (!member.company.isDemo) {
    console.error(
      `Refusing to seed company "${member.company.name}" (${member.company.id}) because isDemo is false.`
    );
    process.exit(1);
  }

  const configuredDemoCompanyId = process.env.DEMO_COMPANY_ID?.trim();
  if (configuredDemoCompanyId && member.company.id !== configuredDemoCompanyId) {
    console.error(
      `Refusing to seed: demo user company (${member.company.id}) does not match configured DEMO_COMPANY_ID (${configuredDemoCompanyId}).`
    );
    process.exit(1);
  }

  const result = await resetDemoCompany(prisma, member.company.id, { demoUserId });
  console.log(`✅ Curated demo data seeded for ${result.companyName} (${result.companyId})`);
  console.log('Counts:', result.counts);
}

main()
  .catch((e) => {
    if (e instanceof NonDemoCompanyError) {
      console.error(e.message);
    } else {
      console.error(e);
    }
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
