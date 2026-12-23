import { NextResponse } from 'next/server';
import { createOutreachLog, getScoreSummary, listOutreach } from '@/lib/db-circle';
import { outreachCreateSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  return NextResponse.json(
    { outreach: listOutreach(60), score: getScoreSummary() },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = outreachCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid outreach/service log.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const entry = createOutreachLog(parsed.data);
    return NextResponse.json({ entry, score: getScoreSummary() }, { status: 201 });
  } catch (err) {
    console.error('POST /api/outreach failed:', err);
    return NextResponse.json({ error: 'Could not log outreach.' }, { status: 500 });
  }
}
