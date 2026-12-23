import { NextResponse } from 'next/server';
import { getScoreSummary } from '@/lib/db-circle';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  return NextResponse.json(
    { score: getScoreSummary() },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
