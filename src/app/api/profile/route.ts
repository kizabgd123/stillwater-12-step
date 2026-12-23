import { NextResponse } from 'next/server';
import { updateProfile } from '@/lib/db';
import { profilePatchSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const parsed = profilePatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid profile update.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const profile = updateProfile(parsed.data);
    return NextResponse.json({ profile });
  } catch (err) {
    console.error('PATCH /api/profile failed:', err);
    return NextResponse.json({ error: 'Could not update profile.' }, { status: 500 });
  }
}
