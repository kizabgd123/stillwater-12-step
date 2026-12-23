import { NextResponse } from 'next/server';
import { getAppState } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  try {
    const state = getAppState();
    return NextResponse.json(state, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    console.error('GET /api/state failed:', err);
    return NextResponse.json({ error: 'Unable to load local recovery state.' }, { status: 500 });
  }
}
