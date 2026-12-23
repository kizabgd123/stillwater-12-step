import { NextResponse } from 'next/server';
import { resetAllUserData } from '@/lib/db';

export const runtime = 'nodejs';

export async function DELETE() {
  try {
    const state = resetAllUserData();
    return NextResponse.json(state);
  } catch (err) {
    console.error('DELETE /api/reset failed:', err);
    return NextResponse.json({ error: 'Could not erase local data.' }, { status: 500 });
  }
}
