import { NextResponse } from 'next/server';
import {
  getPublicSosVerificationByToken,
  resolveSosVerificationByToken,
} from '@/db/repository.ts';
import { sosVerifyDecisionSchema } from '@/lib/validation.ts';

export const runtime = 'nodejs';

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    if (!token || token.length < 16 || token.length > 128) {
      return NextResponse.json({ error: 'Verification link not found.' }, { status: 404 });
    }
    const verification = await getPublicSosVerificationByToken(token);
    if (!verification) {
      return NextResponse.json(
        { error: 'This verification link is invalid or has been replaced.' },
        { status: 404 }
      );
    }
    return NextResponse.json({ verification });
  } catch (err) {
    console.error('GET /api/support/verify/[token] failed:', err);
    return NextResponse.json(
      { error: 'Could not load verification request.' },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    if (!token || token.length < 16 || token.length > 128) {
      return NextResponse.json({ error: 'Verification link not found.' }, { status: 404 });
    }
    const body = await request.json();
    const parsed = sosVerifyDecisionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Please check your response details.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const verification = await resolveSosVerificationByToken(token, parsed.data);
    if (!verification) {
      return NextResponse.json(
        { error: 'This verification link is invalid or has been replaced.' },
        { status: 404 }
      );
    }
    return NextResponse.json({ verification });
  } catch (err) {
    console.error('POST /api/support/verify/[token] failed:', err);
    return NextResponse.json(
      { error: 'Could not save verification response.' },
      { status: 500 }
    );
  }
}
