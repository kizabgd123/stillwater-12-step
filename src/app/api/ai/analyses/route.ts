import { NextResponse } from 'next/server';
import { listAiAnalyses } from '@/lib/db-circle';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  return NextResponse.json(
    { analyses: listAiAnalyses(30) },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
