'use client';

import { useRecovery } from '@/components/RecoveryProvider';
import { OnboardingFlow } from '@/components/OnboardingFlow';
import { RoadmapDashboard } from '@/components/RoadmapDashboard';

export default function HomePage() {
  const { state } = useRecovery();
  if (!state.profile.onboardingCompleted) {
    return <OnboardingFlow />;
  }
  return <RoadmapDashboard />;
}
