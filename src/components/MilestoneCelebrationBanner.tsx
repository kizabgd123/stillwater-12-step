'use client';

import { useMemo, useState } from 'react';
import { ArrowRight, Sparkles, X } from 'lucide-react';
import {
  evaluateMilestones,
  markMilestoneCelebrated,
  readCelebratedMilestoneIds,
  type MilestoneStatus,
} from '@/lib/milestones';
import { getLocalTodayIso } from '@/lib/progression';
import { MilestoneCelebrationModal, MilestoneMedallion } from './MilestoneBadges';
import { useRecovery } from './RecoveryProvider';

export function MilestoneCelebrationBanner() {
  const { state, userEmail } = useRecovery();
  const todayIso = useMemo(() => getLocalTodayIso(), []);
  const summary = useMemo(
    () => evaluateMilestones(state.profile.sobrietyStartDate, todayIso),
    [state.profile.sobrietyStartDate, todayIso]
  );

  const [celebratedIds, setCelebratedIds] = useState<string[]>(() =>
    readCelebratedMilestoneIds(userEmail)
  );
  const [modalItem, setModalItem] = useState<MilestoneStatus | null>(null);

  const highest = summary.highestUnlocked;
  const shouldShowBanner = Boolean(highest && !celebratedIds.includes(highest.milestone.id));

  const handleOpen = () => {
    if (!highest) return;
    setModalItem(highest);
    setCelebratedIds(markMilestoneCelebrated(userEmail, highest.milestone.id));
  };

  const handleDismiss = () => {
    if (!highest) return;
    setCelebratedIds(markMilestoneCelebrated(userEmail, highest.milestone.id));
  };

  return (
    <>
      {shouldShowBanner && highest && (
        <section
          className={`milestone-banner ${highest.milestone.accent} fade-rise`}
          aria-label="Recovery milestone unlocked"
        >
          <div className="milestone-banner-main">
            <MilestoneMedallion
              days={highest.milestone.days}
              accent={highest.milestone.accent}
              unlocked
              size={64}
            />
            <div className="stack-sm" style={{ gap: 4 }}>
              <span className="eyebrow row-gap" style={{ gap: 5 }}>
                <Sparkles size={13} aria-hidden="true" />
                <span>{highest.milestone.tokenLabel} Unlocked</span>
              </span>
              <strong className="font-serif" style={{ fontSize: '1.35rem', lineHeight: 1.25 }}>
                {highest.milestone.title} — {highest.milestone.reflectionTitle}
              </strong>
              <span className="field-hint">{highest.milestone.celebrationNote}</span>
            </div>
          </div>

          <div className="row-gap">
            <button type="button" className="btn btn-primary btn-sm" onClick={handleOpen}>
              <span>Open reflection</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Dismiss milestone banner"
              onClick={handleDismiss}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {modalItem && (
        <MilestoneCelebrationModal item={modalItem} onClose={() => setModalItem(null)} />
      )}
    </>
  );
}
