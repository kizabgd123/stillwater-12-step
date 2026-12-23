import { NextResponse } from 'next/server';
import { runStepReadinessAnalysis } from '@/lib/ai-coordinator';
import { getAppState, updateStepProgress } from '@/lib/db';
import {
  createStepReview,
  getMessagingConfigPublic,
  getScoreSummary,
} from '@/lib/db-circle';
import { GeminiApiError } from '@/lib/gemini';
import { dispatchStepReviewRequest } from '@/lib/messaging/dispatcher';
import { isStepUnlocked } from '@/lib/progression';
import { stepSubmitSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(
  request: Request,
  context: { params: Promise<{ stepNumber: string }> }
) {
  try {
    const { stepNumber: raw } = await context.params;
    const stepNumber = Number(raw);
    if (!Number.isInteger(stepNumber) || stepNumber < 1 || stepNumber > 12) {
      return NextResponse.json({ error: 'Step must be between 1 and 12.' }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    const parsed = stepSubmitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid submission payload.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const state = getAppState();
    const step = state.steps.find((s) => s.stepNumber === stepNumber);
    if (!step) return NextResponse.json({ error: 'Step not found.' }, { status: 404 });

    if (!isStepUnlocked(stepNumber, state.progress)) {
      return NextResponse.json(
        { error: `Step ${stepNumber} is still locked until Step ${stepNumber - 1} is approved.` },
        { status: 409 }
      );
    }

    if (parsed.data.selfOverride) {
      const progress = updateStepProgress(stepNumber, { completed: true, selfOverride: true });
      return NextResponse.json({ progress, selfOverride: true });
    }

    const msgCfg = getMessagingConfigPublic();
    const score = getScoreSummary();
    if (
      msgCfg.minScoreForSubmit > 0 &&
      !parsed.data.bypassScoreCheck &&
      score.totalScore < msgCfg.minScoreForSubmit
    ) {
      return NextResponse.json(
        {
          error: `Current weekly Rhythm Score is ${score.totalScore}/100 (minimum ${msgCfg.minScoreForSubmit} required before submitting). Log a check-in, meeting, or outreach first.`,
        },
        { status: 409 }
      );
    }

    const analysis = await runStepReadinessAnalysis({
      stepNumber,
      reflection: parsed.data.reflection,
    });

    if (analysis.payload.verdict === 'needs_work') {
      const review = createStepReview({
        stepNumber,
        status: 'needs_work',
        reviewerContactId: parsed.data.reviewerContactId ?? null,
        aiSummary: analysis.payload.feedbackForUser,
        aiDepthScore: analysis.payload.depthScore,
        aiFollowUpQuestions: analysis.payload.followUpQuestions,
        scoreAtSubmission: score.totalScore,
      });
      return NextResponse.json({ review, analysis, outbound: [] });
    }

    const review = createStepReview({
      stepNumber,
      status: 'pending_therapist',
      reviewerContactId: parsed.data.reviewerContactId ?? null,
      aiSummary: analysis.payload.therapistSummary,
      aiDepthScore: analysis.payload.depthScore,
      aiFollowUpQuestions: analysis.payload.followUpQuestions,
      scoreAtSubmission: score.totalScore,
    });

    const outbound = await dispatchStepReviewRequest({
      reviewId: review.id,
      stepNumber,
      principle: step.principle,
      scoreTotal: score.totalScore,
      meetings7d: score.meetings7d,
      outreach7d: score.outreach7d,
      avgUrge7d: score.avgUrge7d,
      aiSummary: analysis.payload.therapistSummary,
      reviewerContactId: parsed.data.reviewerContactId ?? null,
    });

    return NextResponse.json({ review, analysis, outbound }, { status: 201 });
  } catch (err) {
    if (err instanceof GeminiApiError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status >= 400 && err.status < 600 ? err.status : 502 }
      );
    }
    console.error('POST /api/steps/[stepNumber]/submit failed:', err);
    return NextResponse.json({ error: 'Could not submit step for review.' }, { status: 500 });
  }
}
