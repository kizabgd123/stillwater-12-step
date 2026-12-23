import { notFound } from 'next/navigation';
import { StepWorkspace } from '@/components/StepWorkspace';

export const dynamic = 'force-dynamic';

export default async function StepPage({
  params,
}: {
  params: Promise<{ stepNumber: string }>;
}) {
  const { stepNumber: raw } = await params;
  const stepNumber = Number(raw);
  if (!Number.isInteger(stepNumber) || stepNumber < 1 || stepNumber > 12) {
    notFound();
  }
  return <StepWorkspace stepNumber={stepNumber} />;
}
