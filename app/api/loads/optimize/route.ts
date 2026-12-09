import { NextResponse, type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { unauthorizedResponse } from '@/lib/security'
import { generateOptimizedLoadProposal, type OptimizeProposalDb } from '@/lib/services/load-optimizer'

export async function POST(request: NextRequest) {
  try {
    // ── Auth & tenant isolation ──
    const auth = await getAuthContext()
    if (!auth) return unauthorizedResponse()
    const company = auth.company

    // ── Parse input ──
    const body = await request.json()
    const { date } = body

    if (!date) {
      return NextResponse.json(
        { error: 'A target date is required.' },
        { status: 400 },
      )
    }

    const targetDate = new Date(date)
    if (isNaN(targetDate.getTime())) {
      return NextResponse.json(
        { error: 'Invalid date format.' },
        { status: 400 },
      )
    }

    const proposal = await generateOptimizedLoadProposal(
      prisma as unknown as OptimizeProposalDb,
      company.id,
      targetDate,
    )

    if (!proposal.ok) {
      return NextResponse.json({ error: proposal.error }, { status: proposal.status })
    }

    return NextResponse.json({
      date: proposal.date,
      plans: proposal.plans,
      unassigned: proposal.unassigned,
      stats: proposal.stats,
    })
  } catch (error) {
    console.error('[loads_optimize_POST]', error)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}
