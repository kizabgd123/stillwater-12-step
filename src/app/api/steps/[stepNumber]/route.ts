import { NextResponse } from 'next/server';
import { StepLockedError, StepReviewRequiredError, updateStepProgress } from '@/lib/db';
import { stepPatchSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ stepNumber: string }> }
) {
  try {
    const { stepNumber: raw } = await context.params;
    const stepNumber = Number(raw);
    if (!Number.isInteger(stepNumber) || stepNumber < 1 || stepNumber > 12) {
      return NextResponse.json({ error: 'Step must be between 1 and 12.' }, { status: 400 });
    }
    const body = await request.json();
    const parsed = stepPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid step update payload.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const progress = updateStepProgress(stepNumber, parsed.data);
    return NextResponse.json({ progress });
  } catch (err) {
    if (err instanceof StepLockedError || err instanceof StepReviewRequiredError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    console.error('PATCH /api/steps/[stepNumber] failed:', err);
    return NextResponse.json({ error: 'Could not save step progress.' }, { status: 500 });
  }
}
