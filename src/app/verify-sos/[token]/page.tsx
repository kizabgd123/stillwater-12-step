import { VerifySosClient } from '@/components/VerifySosClient';

export const dynamic = 'force-dynamic';

export default async function VerifySosPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <VerifySosClient token={token} />;
}
