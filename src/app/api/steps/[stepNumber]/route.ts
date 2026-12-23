import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import {
  getOrCreateUser,
  StepLockedError,
  updateStepProgressForUser,
} from '@/db/repository.ts';
import { stepPatchSchema } from '@/lib/validation.ts';

export const runtime = 'nodejs';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ stepNumber: string }> }
) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { stepNumber: raw } = await context.params;
    const stepNumber = Number(raw);
    if (!Number.isInteger(stepNumber) || stepNumber < 1 || stepNumber > 12) {
      return NextResponse.json({ error: 'Invalid step number.' }, { status: 400 });
    }
    const body = await request.json();
    const parsed = stepPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid step update payload.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const progress = await updateStepProgressForUser(user.id, stepNumber, parsed.data);
    return NextResponse.json({ progress });
  } catch (err) {
    if (err instanceof StepLockedError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    console.error('PATCH /api/steps/[stepNumber] failed:', err);
    return NextResponse.json({ error: 'Could not update step progress.' }, { status: 500 });
  }
}
