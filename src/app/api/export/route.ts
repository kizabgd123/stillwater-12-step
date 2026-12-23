import { NextResponse } from 'next/server';
import { buildExportPayload } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  try {
    const payload = buildExportPayload();
    const stamp = payload.exportedAt.slice(0, 10);
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="stillwater-backup-${stamp}.json"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('GET /api/export failed:', err);
    return NextResponse.json({ error: 'Could not export backup.' }, { status: 500 });
  }
}
