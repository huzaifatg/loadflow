// ─── Sprint 22 Migration Runner (Dry-Run by Default) ─────────────────────────
// Reads prisma/sql/sprint22_workflow_automation.sql and executes top-level DDL
// statements cleanly against DATABASE_URL (handling $$ ... $$ DO blocks).
//
// IMPORTANT: Local .env connects to a shared Supabase DB. Never pass --apply
// without explicit owner authorization!
//
// Usage:
//   npx tsx scripts/migrate-sprint22.ts          # dry-run (no DB writes)
//   npx tsx scripts/migrate-sprint22.ts --apply  # execute against DATABASE_URL

import fs from 'node:fs';
import path from 'node:path';
import { prisma } from '../lib/prisma';

function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inDollarBlock = false;
  let inLineComment = false;
  let i = 0;

  while (i < sql.length) {
    if (inLineComment) {
      current += sql[i];
      if (sql[i] === '\n') {
        inLineComment = false;
      }
      i += 1;
      continue;
    }

    if (!inDollarBlock && sql[i] === '-' && sql[i + 1] === '-') {
      inLineComment = true;
      current += '--';
      i += 2;
      continue;
    }

    if (sql[i] === '$' && sql[i + 1] === '$') {
      inDollarBlock = !inDollarBlock;
      current += '$$';
      i += 2;
      continue;
    }

    if (!inDollarBlock && sql[i] === ';') {
      const trimmed = current.trim();
      if (trimmed) {
        statements.push(trimmed);
      }
      current = '';
      i += 1;
      continue;
    }

    current += sql[i];
    i += 1;
  }

  const trailing = current.trim();
  if (trailing) {
    statements.push(trailing);
  }

  return statements.filter((s) =>
    s
      .split('\n')
      .some((line) => line.trim() !== '' && !line.trim().startsWith('--'))
  );
}

function redactHost(raw: string | undefined): string {
  if (!raw) return '(unset)';
  try {
    const u = new URL(raw);
    return `${u.hostname}:${u.port || '5432'}`;
  } catch {
    return '(invalid URL)';
  }
}

async function main() {
  const shouldApply = process.argv.includes('--apply');
  const sqlPath = path.join(
    process.cwd(),
    'prisma',
    'sql',
    'sprint22_workflow_automation.sql'
  );
  const sql = fs.readFileSync(sqlPath, 'utf8');
  const statements = splitSqlStatements(sql);

  console.log('=== Sprint 22 Workflow Automation Migration ===');
  console.log('Mode             :', shouldApply ? 'APPLY' : 'DRY-RUN (no DB writes)');
  console.log('DATABASE_URL host:', redactHost(process.env.DATABASE_URL));
  console.log('SQL file         :', path.relative(process.cwd(), sqlPath));
  console.log('Statements count :', statements.length);

  if (!shouldApply) {
    statements.forEach((stmt, idx) => {
      const firstLine = stmt
        .split('\n')
        .find((l) => l.trim() && !l.trim().startsWith('--'))
        ?.trim();
      console.log(`  [${idx + 1}] ${firstLine ?? '(statement)'}`);
    });
    console.log('\nDry-run complete. Re-run with --apply only when authorized.');
    return;
  }

  for (let idx = 0; idx < statements.length; idx++) {
    process.stdout.write(`Executing statement ${idx + 1}/${statements.length} ... `);
    await prisma.$executeRawUnsafe(statements[idx]);
    console.log('OK');
  }

  const tables = await prisma.$queryRawUnsafe<{ table_name: string }[]>(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN (
        'automations',
        'automation_revisions',
        'automation_events',
        'automation_executions',
        'automation_action_executions'
      )
    ORDER BY table_name
  `);

  console.log(
    'Verified tables  :',
    tables.map((r) => r.table_name).join(', ') || '(none)'
  );
}

main()
  .catch((err) => {
    console.error('Migration runner failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
