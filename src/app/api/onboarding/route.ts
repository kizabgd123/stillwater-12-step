import { NextResponse } from 'next/server';
import { completeOnboarding } from '@/lib/db';
import { onboardingSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = onboardingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Please accept the self-help disclaimer and review your entries.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const { vault } = parsed.data;
    if (
      vault?.enabled &&
      (!vault.salt || !vault.iterations || !vault.verifierIv || !vault.verifierCiphertext)
    ) {
      return NextResponse.json(
        { error: 'Incomplete vault configuration.' },
        { status: 400 }
      );
    }
    const state = completeOnboarding({
      displayName: parsed.data.displayName,
      sobrietyStartDate: parsed.data.sobrietyStartDate ?? null,
      framing: parsed.data.framing,
      theme: parsed.data.theme,
      vault: parsed.data.vault,
      ai: parsed.data.ai,
    });
    return NextResponse.json(state, { status: 200 });
  } catch (err) {
    console.error('POST /api/onboarding failed:', err);
    return NextResponse.json({ error: 'Could not save onboarding preferences.' }, { status: 500 });
  }
}
