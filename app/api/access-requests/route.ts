import { NextResponse, type NextRequest } from 'next/server';
import { isPrismaSchemaSyncError, prisma } from '@/lib/prisma';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { submitAccessRequest } from '@/lib/services/access-requests';

const REQUEST_LIMIT = 5;
const REQUEST_WINDOW_MS = 15 * 60 * 1000;

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit(`access-request:${ip}`, REQUEST_LIMIT, REQUEST_WINDOW_MS);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          data: null,
          error: {
            message: `Too many requests submitted from this address. Please try again in ${rate.retryAfterSeconds} seconds.`,
          },
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rate.retryAfterSeconds) },
        }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { data: null, error: { message: 'Invalid JSON request body.' } },
        { status: 400 }
      );
    }

    const result = await submitAccessRequest(prisma, body);
    if (!result.ok) {
      return NextResponse.json(
        {
          data: null,
          error: { message: result.error, fieldErrors: result.fieldErrors },
        },
        { status: result.status }
      );
    }

    return NextResponse.json({ data: result.data, error: null }, { status: 201 });
  } catch (error) {
    if (isPrismaSchemaSyncError(error)) {
      console.error('POST /api/access-requests schema error: Sprint 20 migration is pending.');
      return NextResponse.json(
        {
          data: null,
          error: {
            message:
              'Access request submissions are temporarily unavailable while workspace database setup completes.',
          },
          code: 'SCHEMA_NOT_SYNCED',
        },
        { status: 503 }
      );
    }
    console.error('POST /api/access-requests error:', error);
    return NextResponse.json(
      { data: null, error: { message: 'Unable to submit request right now. Please try again later.' } },
      { status: 500 }
    );
  }
}
