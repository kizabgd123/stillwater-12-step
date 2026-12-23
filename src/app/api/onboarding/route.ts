import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import { completeOnboardingForUser, getOrCreateUser } from '@/db/repository.ts';
import { onboardingSchema } from '@/lib/validation.ts';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = onboardingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Please complete the required onboarding steps.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const { vault } = parsed.data;
    if (
      vault &&
      vault.enabled &&
      (!vault.salt || !vault.iterations || !vault.verifierIv || !vault.verifierCiphertext)
    ) {
      return NextResponse.json(
        { error: 'Incomplete vault configuration.' },
        { status: 400 }
      );
    }
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const state = await completeOnboardingForUser(
      user.id,
      {
        displayName: parsed.data.displayName,
        sobrietyStartDate: parsed.data.sobrietyStartDate ?? null,
        framing: parsed.data.framing,
        theme: parsed.data.theme,
        vault,
        ai: parsed.data.ai,
      },
      user.email
    );
    return NextResponse.json(state);
  } catch (err) {
    console.error('POST /api/onboarding failed:', err);
    return NextResponse.json({ error: 'Could not save onboarding.' }, { status: 500 });
  }
}
