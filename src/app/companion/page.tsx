import { CompanionView } from '@/components/CompanionView';

export const dynamic = 'force-dynamic';

export default async function CompanionPage({
  searchParams,
}: {
  searchParams: Promise<{ step?: string }>;
}) {
  const { step } = await searchParams;
  const parsed = step ? Number(step) : null;
  const stepContext =
    parsed && Number.isInteger(parsed) && parsed >= 1 && parsed <= 12 ? parsed : null;
  return <CompanionView stepContext={stepContext} />;
}
