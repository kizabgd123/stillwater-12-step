import { NextResponse } from 'next/server';
import { importBackup } from '@/lib/db';
import { backupSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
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
    const state = importBackup(parsed.data);
    return NextResponse.json(state);
  } catch (err) {
    console.error('POST /api/import failed:', err);
    return NextResponse.json({ error: 'Could not restore backup.' }, { status: 500 });
  }
}
