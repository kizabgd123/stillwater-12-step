import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import { getOrCreateUser, updateProfileForUser } from '@/db/repository.ts';
import { profilePatchSchema } from '@/lib/validation.ts';

export const runtime = 'nodejs';

export async function PATCH(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = profilePatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid profile update.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const profile = await updateProfileForUser(user.id, parsed.data);
    return NextResponse.json({ profile });
  } catch (err) {
    console.error('PATCH /api/profile failed:', err);
    return NextResponse.json({ error: 'Could not update profile.' }, { status: 500 });
  }
}
