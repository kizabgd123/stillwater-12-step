import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import {
  createSafetyZoneForUser,
  getOrCreateUser,
  listSafetyZonesForUser,
} from '@/db/repository.ts';
import { safetyZoneCreateSchema } from '@/lib/validation.ts';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const zones = await listSafetyZonesForUser(user.id);
    return NextResponse.json({ zones });
  } catch (err) {
    console.error('GET /api/zones failed:', err);
    return NextResponse.json({ error: 'Could not load safety zones.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = safetyZoneCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Please check the zone name, coordinates, and radius.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const zone = await createSafetyZoneForUser(user.id, parsed.data);
    return NextResponse.json({ zone }, { status: 201 });
  } catch (err) {
    console.error('POST /api/zones failed:', err);
    return NextResponse.json({ error: 'Could not save safety zone.' }, { status: 500 });
  }
}
