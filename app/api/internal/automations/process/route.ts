import { NextResponse } from 'next/server';
import { prisma, isPrismaSchemaSyncError } from '@/lib/prisma';
import {
  hasConfiguredProcessorSecret,
  isAuthorizedProcessorCaller,
  isAutomationProcessingEnabled,
  runAutomationProcessor,
} from '@/lib/automations/processor';

async function handleProcess(request: Request) {
  if (!isAutomationProcessingEnabled()) {
    return NextResponse.json(
      { ok: false, code: 'PROCESSING_DISABLED', error: 'Automation background processing is disabled.' },
      { status: 503 }
    );
  }

  if (!hasConfiguredProcessorSecret()) {
    console.error('[SECURITY] AUTOMATION_PROCESSOR_SECRET (or CRON_SECRET >= 16 chars) is not configured.');
    return NextResponse.json(
      { ok: false, error: 'Automation processor configuration is incomplete.' },
      { status: 500 }
    );
  }

  if (!isAuthorizedProcessorCaller(request.headers.get('Authorization'))) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await runAutomationProcessor(prisma);
    return NextResponse.json(result);
  } catch (err) {
    if (isPrismaSchemaSyncError(err)) {
      return NextResponse.json(
        { ok: false, code: 'SCHEMA_SYNC_REQUIRED', error: 'Automation tables not migrated yet.' },
        { status: 503 }
      );
    }
    console.error('[POST /api/internal/automations/process]', err);
    return NextResponse.json({ ok: false, error: 'Processor run failed.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return handleProcess(request);
}

export async function GET(request: Request) {
  return handleProcess(request);
}
