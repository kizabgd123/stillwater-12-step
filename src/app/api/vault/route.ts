import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import { getOrCreateUser, rotateVaultForUser } from '@/db/repository.ts';
import { vaultRotateSchema } from '@/lib/validation.ts';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = vaultRotateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid vault update payload.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const { vault } = parsed.data;
    if (
      vault.enabled &&
      (!vault.salt || !vault.iterations || !vault.verifierIv || !vault.verifierCiphertext)
    ) {
      return NextResponse.json(
        { error: 'Incomplete vault verifier data.' },
        { status: 400 }
      );
    }
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const state = await rotateVaultForUser(user.id, parsed.data, user.email);
    return NextResponse.json(state);
  } catch (err) {
    console.error('POST /api/vault failed:', err);
    return NextResponse.json({ error: 'Could not update vault encryption.' }, { status: 500 });
  }
}
