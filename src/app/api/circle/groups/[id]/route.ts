import { NextResponse } from 'next/server';
import { deleteGroup, updateGroup } from '@/lib/db-circle';
import { groupPatchSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = await request.json();
  const parsed = groupPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid group update.', issues: parsed.error.issues }, { status: 400 });
  }
  const group = updateGroup(id, parsed.data);
  if (!group) return NextResponse.json({ error: 'Group not found.' }, { status: 404 });
  return NextResponse.json({ group });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const ok = deleteGroup(id);
  if (!ok) return NextResponse.json({ error: 'Group not found.' }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
