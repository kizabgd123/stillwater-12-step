import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '@/lib/auth-server.ts';
import { createSupportContactForUser, getOrCreateUser } from '@/db/repository.ts';
import { supportContactCreateSchema } from '@/lib/validation.ts';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const decoded = await verifyBearerRequest(request);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = supportContactCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Please enter a name and a valid Google email, Meet link, or phone number.',
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }
    const user = await getOrCreateUser(decoded.uid, decoded.email ?? '');
    const contact = await createSupportContactForUser(user.id, parsed.data);
    return NextResponse.json({ contact }, { status: 201 });
  } catch (err) {
    console.error('POST /api/support/contacts failed:', err);
    return NextResponse.json({ error: 'Could not save trusted contact.' }, { status: 500 });
  }
}
