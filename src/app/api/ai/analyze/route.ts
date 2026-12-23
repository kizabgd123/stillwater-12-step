import { NextResponse } from 'next/server';
import {
  runPulseAnalysis,
  runRiskAnalysis,
  runStepReadinessAnalysis,
  runWeeklyDigestAnalysis,
} from '@/lib/ai-coordinator';
import { getMessagingConfigPublic, getScoreSummary } from '@/lib/db-circle';
import { GeminiApiError } from '@/lib/gemini';
import { dispatchWeeklyDigest, queueDiscreteRiskAlert } from '@/lib/messaging/dispatcher';
import { aiAnalyzeSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = aiAnalyzeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid analysis request.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const msgCfg = getMessagingConfigPublic();
    const score = getScoreSummary();
    const { analysisType, stepNumber, reflection, sendToContacts, context } = parsed.data;

    if (analysisType === 'pulse') {
      const analysis = await runPulseAnalysis(context);
      return NextResponse.json({ analysis, score });
    }

    if (analysisType === 'weekly') {
      const analysis = await runWeeklyDigestAnalysis(context);
      let outbound = [] as Awaited<ReturnType<typeof dispatchWeeklyDigest>>;
      if (sendToContacts) {
        outbound = await dispatchWeeklyDigest({
          headline: analysis.payload.headline,
          summaryText: analysis.payload.summaryText,
          strengths: analysis.payload.strengths,
          watchPoints: analysis.payload.watchPoints,
          sessionTopics: analysis.payload.sessionTopics,
          scoreTotal: score.totalScore,
          meetings7d: score.meetings7d,
          outreach7d: score.outreach7d,
        });
      }
      return NextResponse.json({ analysis, score, outbound });
    }

    if (analysisType === 'step_readiness') {
      if (!stepNumber) {
        return NextResponse.json({ error: 'stepNumber is required for step_readiness.' }, { status: 400 });
      }
      const analysis = await runStepReadinessAnalysis({ stepNumber, reflection });
      return NextResponse.json({ analysis, score });
    }

    const analysis = await runRiskAnalysis({
      urgeThreshold: msgCfg.riskUrgeThreshold,
      urgeConsecutiveDays: msgCfg.riskUrgeConsecutiveDays,
      silenceAlertDays: msgCfg.silenceAlertDays,
      context,
    });
    let queuedAlerts = [] as ReturnType<typeof queueDiscreteRiskAlert>;
    if (sendToContacts && analysis.payload.level === 'high') {
      queuedAlerts = queueDiscreteRiskAlert({
        discreteAlertText: analysis.payload.discreteAlertText,
      });
    }
    return NextResponse.json({ analysis, score, queuedAlerts });
  } catch (err) {
    if (err instanceof GeminiApiError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status >= 400 && err.status < 600 ? err.status : 502 }
      );
    }
    console.error('POST /api/ai/analyze failed:', err);
    return NextResponse.json({ error: 'Could not run AI coordinator analysis.' }, { status: 500 });
  }
}
