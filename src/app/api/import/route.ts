import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import { getOrCreateUser, importBackupForUser } from '@/db/repository.ts';
import { backupSchema } from '@/lib/validation.ts';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = backupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Backup file format is invalid.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const { vault } = parsed.data;
    if (
      vault.enabled &&
      (!vault.salt || !vault.iterations || !vault.verifierIv || !vault.verifierCiphertext)
    ) {
      return NextResponse.json(
        { error: 'Backup vault metadata is incomplete.' },
        { status: 400 }
      );
    }
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const state = await importBackupForUser(user.id, parsed.data, user.email);
    return NextResponse.json(state);
  } catch (err) {
    console.error('POST /api/import failed:', err);
    return NextResponse.json({ error: 'Could not restore backup.' }, { status: 500 });
  }
}
