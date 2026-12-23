import { NextResponse } from 'next/server';
import { deleteContact, updateContact } from '@/lib/db-circle';
import { contactPatchSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = contactPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid contact update.', issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const contact = updateContact(id, parsed.data);
    if (!contact) return NextResponse.json({ error: 'Contact not found.' }, { status: 404 });
    return NextResponse.json({ contact });
  } catch (err) {
    console.error('PATCH /api/circle/contacts/[id] failed:', err);
    return NextResponse.json({ error: 'Could not update contact.' }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const ok = deleteContact(id);
  if (!ok) return NextResponse.json({ error: 'Contact not found.' }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
