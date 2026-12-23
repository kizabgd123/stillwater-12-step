import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import {
  getAppStateForUser,
  getOrCreateUser,
  saveStepReadinessForUser,
} from '@/db/repository.ts';
import { DecisionsConfigError, evaluateStepReadiness } from '@/lib/decisions.ts';
import { stepReadinessRequestSchema } from '@/lib/validation.ts';

export const runtime = 'nodejs';

export async function POST(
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
    const parsed = stepReadinessRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid reflection data for readiness check.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const state = await getAppStateForUser(user.id, user.email);
    const step = state.steps.find((s) => s.stepNumber === stepNumber);
    if (!step) {
      return NextResponse.json({ error: 'Step not found.' }, { status: 404 });
    }

    const hasText =
      Object.values(parsed.data.reflection.answers).some((v) => v.trim().length > 0) ||
      parsed.data.reflection.actionNote.trim().length > 0 ||
      parsed.data.reflection.notes.trim().length > 0;
    if (!hasText) {
      return NextResponse.json(
        { error: 'Write a short reflection before checking readiness.' },
        { status: 400 }
      );
    }

    const result = await evaluateStepReadiness({
      step,
      reflection: parsed.data.reflection,
      actionCompleted: Boolean(parsed.data.actionCompleted),
    });

    const progress = await saveStepReadinessForUser(user.id, stepNumber, {
      readinessScore: result.readinessScore,
      readinessLabel: result.readinessLabel,
      readinessConfidence: result.readinessConfidence,
      actionGrounded: result.actionGrounded,
      safetyElevated: result.safetyElevated,
      safetyScore: result.safetyScore,
      readinessCheckedAt: result.checkedAt,
    });

    return NextResponse.json({ progress, assessment: result });
  } catch (err) {
    if (err instanceof DecisionsConfigError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('POST /api/steps/[stepNumber]/readiness failed:', err);
    return NextResponse.json(
      { error: 'Unable to run reflection readiness check.' },
      { status: 502 }
    );
  }
}
