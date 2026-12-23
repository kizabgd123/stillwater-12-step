import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import { buildExportPayloadForUser, getOrCreateUser } from '@/db/repository.ts';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const payload = await buildExportPayloadForUser(user.id);
    const dateStamp = payload.exportedAt.slice(0, 10);
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="stillwater-backup-${dateStamp}.json"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('GET /api/export failed:', err);
    return NextResponse.json({ error: 'Could not export backup.' }, { status: 500 });
  }
}
