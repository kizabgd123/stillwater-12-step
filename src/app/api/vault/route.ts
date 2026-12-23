import { NextResponse } from 'next/server';
import { rotateVault } from '@/lib/db';
import { vaultRotateSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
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
    const state = rotateVault(parsed.data);
    return NextResponse.json(state);
  } catch (err) {
    console.error('POST /api/vault failed:', err);
    return NextResponse.json({ error: 'Could not update vault encryption.' }, { status: 500 });
  }
}
