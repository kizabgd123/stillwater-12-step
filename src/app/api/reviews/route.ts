import { NextResponse } from 'next/server';
import { listStepReviews } from '@/lib/db-circle';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  return NextResponse.json(
    { reviews: listStepReviews() },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
