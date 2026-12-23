import { NextResponse } from 'next/server';
import { applyStepReviewDecision } from '@/lib/db-circle';
import { reviewDecisionSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = await request.json();
  const parsed = reviewDecisionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid review decision.', issues: parsed.error.issues },
      { status: 400 }
    );
  }
  const review = applyStepReviewDecision({
    reviewId: id,
    decision: parsed.data.decision,
    note: parsed.data.note,
  });
  if (!review) return NextResponse.json({ error: 'Review not found.' }, { status: 404 });
  return NextResponse.json({ review });
}
