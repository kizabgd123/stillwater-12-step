import { NextResponse } from 'next/server';
import { createContact, listContacts } from '@/lib/db-circle';
import { contactCreateSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  return NextResponse.json({ contacts: listContacts() }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = contactCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid contact payload.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const contact = createContact(parsed.data);
    return NextResponse.json({ contact }, { status: 201 });
  } catch (err) {
    console.error('POST /api/circle/contacts failed:', err);
    return NextResponse.json({ error: 'Could not save support contact.' }, { status: 500 });
  }
}
