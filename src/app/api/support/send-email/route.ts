import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import {
  getAppStateForUser,
  getOrCreateUser,
  getSupportContactForUser,
} from '@/db/repository.ts';
import { buildSosEmailMessage, resolveSafeOrigin } from '@/lib/sos.ts';
import { sosSendEmailSchema } from '@/lib/validation.ts';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const gmailToken = request.headers.get('X-Gmail-Access-Token')?.trim() || '';
  if (!gmailToken) {
    return NextResponse.json(
      {
        error: 'Please connect Gmail permission to send direct SOS messages.',
        code: 'GMAIL_AUTH_REQUIRED',
      },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();
    const parsed = sosSendEmailSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Please check the SOS message details.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const contact = await getSupportContactForUser(user.id, parsed.data.contactId);
    if (!contact) {
      return NextResponse.json({ error: 'Support contact not found.' }, { status: 404 });
    }

    const cleanEmail = contact.email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return NextResponse.json(
        { error: 'Add a valid Google email address on this contact first.' },
        { status: 400 }
      );
    }

    const state = await getAppStateForUser(user.id, decoded.email ?? '');
    const senderName =
      state.profile.displayName?.trim() ||
      decoded.email?.split('@')[0] ||
      'Someone on Stillwater';

    const safeOrigin =
      resolveSafeOrigin(parsed.data.origin) ||
      resolveSafeOrigin(request.headers.get('origin') ?? undefined) ||
      resolveSafeOrigin(process.env.APP_URL) ||
      '';

    const verifyUrl =
      safeOrigin && contact.verificationToken
        ? `${safeOrigin}/verify-sos/${contact.verificationToken}`
        : undefined;

    if (parsed.data.mode === 'verification' && !verifyUrl) {
      return NextResponse.json(
        { error: 'Could not construct verification link. Please refresh and try again.' },
        { status: 400 }
      );
    }

    const message = buildSosEmailMessage({
      mode: parsed.data.mode,
      toEmail: cleanEmail,
      contactName: contact.name,
      senderName,
      meetUrl: contact.meetUrl,
      verifyUrl:
        parsed.data.mode === 'verification' || contact.verificationStatus !== 'verified'
          ? verifyUrl
          : undefined,
      note: parsed.data.note,
    });

    const gmailRes = await fetch(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${gmailToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ raw: message.raw }),
      }
    );

    if (gmailRes.status === 401 || gmailRes.status === 403) {
      return NextResponse.json(
        {
          error: 'Gmail permission expired or was not granted. Please reconnect Gmail and try again.',
          code: 'GMAIL_AUTH_REQUIRED',
        },
        { status: 401 }
      );
    }

    if (!gmailRes.ok) {
      const errBody = await gmailRes.text();
      console.error('Gmail send failed:', gmailRes.status, errBody);
      return NextResponse.json(
        { error: 'Gmail could not send the message right now. Please try again.' },
        { status: 502 }
      );
    }

    const data = (await gmailRes.json()) as { id?: string };
    return NextResponse.json({
      sent: true,
      messageId: data.id ?? null,
      to: cleanEmail,
      mode: parsed.data.mode,
    });
  } catch (err) {
    console.error('POST /api/support/send-email failed:', err);
    return NextResponse.json(
      { error: 'Could not send SOS message.' },
      { status: 500 }
    );
  }
}
