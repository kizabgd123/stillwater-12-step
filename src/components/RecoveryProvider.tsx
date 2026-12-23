'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  createVaultSetup,
  makePlainEnvelope,
  openEnvelope,
  sealEnvelope,
  unlockVaultWithPassphrase,
} from '@/lib/crypto';
import { auth, authFetch, logOut } from '@/lib/firebase';
import type { RitualKey } from '@/lib/rituals';
import type {
  AiConfigPublic,
  AiContextSnapshot,
  AiModelOption,
  AppState,
  BackupPayload,
  CheckinData,
  CopingStrategy,
  DailyCheckin,
  DailyReflection,
  DailyReflectionData,
  DailyRitualLog,
  Framing,
  Profile,
  StepProgress,
  StepReflectionData,
  SupportCallMethod,
  SupportContact,
  ThemeMode,
  VaultConfig,
} from '@/lib/types';
import { AuthGate } from './AuthGate';

interface AiOnboardingPatch {
  apiKey?: string | null;
  chatModel?: string;
  ttsModel?: string;
  ttsVoice?: string;
  autoPlayAudio?: boolean;
  availableChatModels?: AiModelOption[];
  availableTtsModels?: AiModelOption[];
  modelsFetchedAt?: string | null;
}

interface OnboardingInput {
  displayName: string;
  sobrietyStartDate: string | null;
  framing: Framing;
  theme: ThemeMode;
  passphrase?: string;
  ai?: AiOnboardingPatch;
}

interface RecoveryContextValue {
  state: AppState;
  userEmail: string;
  vaultKey: CryptoKey | null;
  isVaultLocked: boolean;
  isBusy: boolean;
  refreshState: () => Promise<void>;
  signOutUser: () => Promise<void>;
  submitOnboarding: (input: OnboardingInput) => Promise<void>;
  patchProfile: (patch: Partial<Pick<Profile, 'displayName' | 'sobrietyStartDate' | 'framing' | 'theme'>>) => Promise<void>;
  saveAiConfig: (patch: AiOnboardingPatch) => Promise<AiConfigPublic>;
  removeAiApiKey: () => Promise<AiConfigPublic>;
  discoverAiModels: (apiKey?: string) => Promise<{
    chatModels: AiModelOption[];
    ttsModels: AiModelOption[];
    modelsFetchedAt: string;
  }>;
  buildAiContextSnapshot: () => Promise<AiContextSnapshot>;
  saveStepUpdate: (
    stepNumber: number,
    options: {
      reflection?: StepReflectionData;
      actionCompleted?: boolean;
      completed?: boolean;
    }
  ) => Promise<StepProgress>;
  checkStepReadiness: (
    stepNumber: number,
    reflection: StepReflectionData,
    actionCompleted: boolean
  ) => Promise<StepProgress>;
  toggleDailyRitual: (
    ritualDate: string,
    ritualKey: RitualKey,
    completed: boolean
  ) => Promise<DailyRitualLog>;
  createDailyCheckin: (checkinDate: string, data: CheckinData) => Promise<DailyCheckin>;
  deleteDailyCheckin: (id: string) => Promise<void>;
  createDailyReflectionEntry: (
    reflectionDate: string,
    quoteId: string,
    data: DailyReflectionData
  ) => Promise<DailyReflection>;
  updateDailyReflectionEntry: (
    id: string,
    data: DailyReflectionData
  ) => Promise<DailyReflection>;
  deleteDailyReflectionEntry: (id: string) => Promise<void>;
  addSupportContact: (input: {
    name: string;
    relationship: string;
    phone: string;
    email: string;
    callMethod: SupportCallMethod;
    meetUrl: string;
    note: string;
    isPrimary: boolean;
  }) => Promise<SupportContact>;
  updateSupportContact: (
    id: string,
    patch: Partial<
      Pick<
        SupportContact,
        'name' | 'relationship' | 'phone' | 'email' | 'callMethod' | 'meetUrl' | 'note' | 'isPrimary'
      >
    >
  ) => Promise<SupportContact>;
  resetContactVerification: (id: string) => Promise<SupportContact>;
  deleteSupportContact: (id: string) => Promise<void>;
  addCopingStrategy: (input: { title: string; detail: string }) => Promise<CopingStrategy>;
  deleteCopingStrategy: (id: string) => Promise<void>;
  unlockVault: (passphrase: string) => Promise<boolean>;
  lockVault: () => void;
  enableEncryption: (passphrase: string) => Promise<void>;
  changePassphrase: (newPassphrase: string) => Promise<void>;
  disableEncryption: () => Promise<void>;
  importBackupFile: (payload: BackupPayload) => Promise<void>;
  eraseAllData: () => Promise<void>;
}

const RecoveryContext = createContext<RecoveryContextValue | null>(null);

async function expectOk<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = 'Something went wrong.';
    try {
      const data = await res.json();
      if (typeof data?.error === 'string') message = data.error;
    } catch {
      // ignore parse errors
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

function upsertRitual(list: DailyRitualLog[], next: DailyRitualLog): DailyRitualLog[] {
  const idx = list.findIndex(
    (item) => item.ritualDate === next.ritualDate && item.ritualKey === next.ritualKey
  );
  if (idx >= 0) {
    const copy = list.slice();
    copy[idx] = next;
    return copy;
  }
  return [next, ...list];
}

export function RecoveryProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isPublicVerifyRoute = Boolean(pathname?.startsWith('/verify-sos'));
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [state, setState] = useState<AppState | null>(null);
  const [loadError, setLoadError] = useState('');
  const [vaultKey, setVaultKey] = useState<CryptoKey | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const loadAccountState = useCallback(async () => {
    setLoadError('');
    try {
      const res = await authFetch('/api/state', { cache: 'no-store' });
      const next = await expectOk<AppState>(res);
      setState(next);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load your account data right now.'
      );
    }
  }, []);

  useEffect(() => {
    if (isPublicVerifyRoute) return;
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setState(null);
        setVaultKey(null);
        setLoadError('');
        return;
      }
      void loadAccountState();
    });
    return () => unsubscribe();
  }, [isPublicVerifyRoute, loadAccountState]);

  useEffect(() => {
    if (state) {
      document.documentElement.dataset.theme = state.profile.theme;
    }
  }, [state]);

  const isVaultLocked = Boolean(state?.vault.enabled && vaultKey === null);

  const refreshState = useCallback(async () => {
    const res = await authFetch('/api/state', { cache: 'no-store' });
    const next = await expectOk<AppState>(res);
    setState(next);
  }, []);

  const signOutUser = useCallback(async () => {
    await logOut();
    setState(null);
    setVaultKey(null);
    setLoadError('');
  }, []);

  const submitOnboarding = useCallback(async (input: OnboardingInput) => {
    setIsBusy(true);
    try {
      let key: CryptoKey | null = null;
      let vaultPayload: Omit<VaultConfig, 'updatedAt'> | undefined;
      if (input.passphrase && input.passphrase.trim().length > 0) {
        const setup = await createVaultSetup(input.passphrase);
        key = setup.key;
        vaultPayload = setup.vaultConfig;
      }
      const res = await authFetch('/api/onboarding', {
        method: 'POST',
        body: JSON.stringify({
          displayName: input.displayName,
          sobrietyStartDate: input.sobrietyStartDate,
          framing: input.framing,
          theme: input.theme,
          disclaimerAccepted: true,
          vault: vaultPayload,
          ai: input.ai,
        }),
      });
      const next = await expectOk<AppState>(res);
      setVaultKey(key);
      setState(next);
    } finally {
      setIsBusy(false);
    }
  }, []);

  const patchProfile = useCallback(
    async (
      patch: Partial<Pick<Profile, 'displayName' | 'sobrietyStartDate' | 'framing' | 'theme'>>
    ) => {
      const res = await authFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      const { profile } = await expectOk<{ profile: Profile }>(res);
      setState((prev) => (prev ? { ...prev, profile } : prev));
    },
    []
  );

  const saveAiConfig = useCallback(async (patch: AiOnboardingPatch) => {
    const res = await authFetch('/api/ai/config', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    const { aiConfig } = await expectOk<{ aiConfig: AiConfigPublic }>(res);
    setState((prev) => (prev ? { ...prev, aiConfig } : prev));
    return aiConfig;
  }, []);

  const removeAiApiKey = useCallback(async () => {
    const res = await authFetch('/api/ai/config', { method: 'DELETE' });
    const { aiConfig } = await expectOk<{ aiConfig: AiConfigPublic }>(res);
    setState((prev) => (prev ? { ...prev, aiConfig } : prev));
    return aiConfig;
  }, []);

  const discoverAiModels = useCallback(async (apiKey?: string) => {
    const res = await authFetch('/api/ai/models', {
      method: 'POST',
      body: JSON.stringify(apiKey ? { apiKey } : {}),
    });
    const data = await expectOk<{
      chatModels: AiModelOption[];
      ttsModels: AiModelOption[];
      modelsFetchedAt: string;
      aiConfig: AiConfigPublic | null;
    }>(res);
    if (data.aiConfig) {
      setState((prev) => (prev ? { ...prev, aiConfig: data.aiConfig! } : prev));
    }
    return {
      chatModels: data.chatModels,
      ttsModels: data.ttsModels,
      modelsFetchedAt: data.modelsFetchedAt,
    };
  }, []);

  const buildAiContextSnapshot = useCallback(async (): Promise<AiContextSnapshot> => {
    if (!state || isVaultLocked) {
      return {
        stepReflections: [],
        checkins: [],
        vaultLocked: true,
      };
    }

    const stepReflections: AiContextSnapshot['stepReflections'] = [];
    for (const item of state.progress) {
      if (!item.reflectionEnvelope) continue;
      const plain = await openEnvelope<StepReflectionData>(item.reflectionEnvelope, vaultKey);
      if (plain) {
        stepReflections.push({
          stepNumber: item.stepNumber,
          answers: plain.answers,
          actionNote: plain.actionNote,
          notes: plain.notes,
        });
      }
    }

    const checkins: AiContextSnapshot['checkins'] = [];
    for (const item of state.checkins.slice(0, 14)) {
      const plain = await openEnvelope<CheckinData>(item.envelope, vaultKey);
      if (plain) {
        checkins.push({
          checkinDate: item.checkinDate,
          ...plain,
        });
      }
    }

    return {
      stepReflections,
      checkins,
      vaultLocked: false,
    };
  }, [isVaultLocked, state, vaultKey]);

  const saveStepUpdate = useCallback(
    async (
      stepNumber: number,
      options: {
        reflection?: StepReflectionData;
        actionCompleted?: boolean;
        completed?: boolean;
      }
    ) => {
      if (!state) throw new Error('Account not loaded yet.');
      if (options.reflection && state.vault.enabled && !vaultKey) {
        throw new Error('Unlock your vault before saving encrypted reflections.');
      }
      const payload: Record<string, unknown> = {};
      if (options.reflection !== undefined) {
        payload.reflectionEnvelope = await sealEnvelope(options.reflection, vaultKey);
      }
      if (options.actionCompleted !== undefined) {
        payload.actionCompleted = options.actionCompleted;
      }
      if (options.completed !== undefined) {
        payload.completed = options.completed;
      }
      const res = await authFetch(`/api/steps/${stepNumber}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      const { progress } = await expectOk<{ progress: StepProgress }>(res);
      setState((prev) =>
        prev
          ? {
              ...prev,
              progress: prev.progress.map((item) =>
                item.stepNumber === progress.stepNumber ? progress : item
              ),
            }
          : prev
      );
      return progress;
    },
    [state, vaultKey]
  );

  const checkStepReadiness = useCallback(
    async (stepNumber: number, reflection: StepReflectionData, actionCompleted: boolean) => {
      const res = await authFetch(`/api/steps/${stepNumber}/readiness`, {
        method: 'POST',
        body: JSON.stringify({ reflection, actionCompleted }),
      });
      const { progress } = await expectOk<{ progress: StepProgress }>(res);
      setState((prev) =>
        prev
          ? {
              ...prev,
              progress: prev.progress.map((item) =>
                item.stepNumber === progress.stepNumber ? progress : item
              ),
            }
          : prev
      );
      return progress;
    },
    []
  );

  const toggleDailyRitual = useCallback(
    async (ritualDate: string, ritualKey: RitualKey, completed: boolean) => {
      const res = await authFetch('/api/rituals', {
        method: 'POST',
        body: JSON.stringify({ ritualDate, ritualKey, completed }),
      });
      const { ritual } = await expectOk<{ ritual: DailyRitualLog }>(res);
      setState((prev) =>
        prev ? { ...prev, rituals: upsertRitual(prev.rituals, ritual) } : prev
      );
      return ritual;
    },
    []
  );

  const createDailyCheckin = useCallback(
    async (checkinDate: string, data: CheckinData) => {
      if (!state) throw new Error('Account not loaded yet.');
      if (state.vault.enabled && !vaultKey) {
        throw new Error('Unlock your vault before saving a check-in.');
      }
      const envelope = await sealEnvelope(data, vaultKey);
      const res = await authFetch('/api/checkins', {
        method: 'POST',
        body: JSON.stringify({ checkinDate, envelope }),
      });
      const { checkin } = await expectOk<{ checkin: DailyCheckin }>(res);
      const syncedRitual: DailyRitualLog = {
        id: `sync-checkin-${checkinDate}`,
        ritualDate: checkinDate,
        ritualKey: 'daily_checkin',
        completed: true,
        completedAt: checkin.createdAt,
      };
      setState((prev) =>
        prev
          ? {
              ...prev,
              checkins: [checkin, ...prev.checkins].sort((a, b) =>
                b.checkinDate === a.checkinDate
                  ? b.createdAt.localeCompare(a.createdAt)
                  : b.checkinDate.localeCompare(a.checkinDate)
              ),
              rituals: upsertRitual(prev.rituals, syncedRitual),
            }
          : prev
      );
      return checkin;
    },
    [state, vaultKey]
  );

  const deleteDailyCheckin = useCallback(async (id: string) => {
    const res = await authFetch(`/api/checkins/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    await expectOk<{ deleted: boolean }>(res);
    setState((prev) =>
      prev ? { ...prev, checkins: prev.checkins.filter((item) => item.id !== id) } : prev
    );
  }, []);

  const createDailyReflectionEntry = useCallback(
    async (reflectionDate: string, quoteId: string, data: DailyReflectionData) => {
      if (!state) throw new Error('Account not loaded yet.');
      if (state.vault.enabled && !vaultKey) {
        throw new Error('Unlock your vault before saving a morning reflection.');
      }
      const envelope = await sealEnvelope(data, vaultKey);
      const res = await authFetch('/api/reflections', {
        method: 'POST',
        body: JSON.stringify({ reflectionDate, quoteId, envelope }),
      });
      const { reflection } = await expectOk<{ reflection: DailyReflection }>(res);
      const syncedRitual: DailyRitualLog = {
        id: `sync-reflection-${reflectionDate}`,
        ritualDate: reflectionDate,
        ritualKey: 'daily_reflection',
        completed: true,
        completedAt: reflection.createdAt,
      };
      setState((prev) =>
        prev
          ? {
              ...prev,
              reflections: [reflection, ...prev.reflections].sort((a, b) =>
                b.reflectionDate === a.reflectionDate
                  ? b.createdAt.localeCompare(a.createdAt)
                  : b.reflectionDate.localeCompare(a.reflectionDate)
              ),
              rituals: upsertRitual(prev.rituals, syncedRitual),
            }
          : prev
      );
      return reflection;
    },
    [state, vaultKey]
  );

  const updateDailyReflectionEntry = useCallback(
    async (id: string, data: DailyReflectionData) => {
      if (!state) throw new Error('Account not loaded yet.');
      if (state.vault.enabled && !vaultKey) {
        throw new Error('Unlock your vault before updating a morning reflection.');
      }
      const envelope = await sealEnvelope(data, vaultKey);
      const res = await authFetch(`/api/reflections/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ envelope }),
      });
      const { reflection } = await expectOk<{ reflection: DailyReflection }>(res);
      setState((prev) =>
        prev
          ? {
              ...prev,
              reflections: prev.reflections.map((item) =>
                item.id === reflection.id ? reflection : item
              ),
            }
          : prev
      );
      return reflection;
    },
    [state, vaultKey]
  );

  const deleteDailyReflectionEntry = useCallback(async (id: string) => {
    const res = await authFetch(`/api/reflections/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    await expectOk<{ deleted: boolean }>(res);
    setState((prev) =>
      prev
        ? { ...prev, reflections: prev.reflections.filter((item) => item.id !== id) }
        : prev
    );
  }, []);

  const addSupportContact = useCallback(
    async (input: {
      name: string;
      relationship: string;
      phone: string;
      email: string;
      callMethod: SupportCallMethod;
      meetUrl: string;
      note: string;
      isPrimary: boolean;
    }) => {
      const res = await authFetch('/api/support/contacts', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      const { contact } = await expectOk<{ contact: SupportContact }>(res);
      setState((prev) => {
        if (!prev) return prev;
        const base = input.isPrimary
          ? prev.supportContacts.map((c) => ({ ...c, isPrimary: false }))
          : prev.supportContacts;
        const next = [...base, contact].sort((a, b) =>
          Number(b.isPrimary) - Number(a.isPrimary) || a.createdAt.localeCompare(b.createdAt)
        );
        return { ...prev, supportContacts: next };
      });
      return contact;
    },
    []
  );

  const updateSupportContact = useCallback(
    async (
      id: string,
      patch: Partial<
        Pick<
          SupportContact,
          'name' | 'relationship' | 'phone' | 'email' | 'callMethod' | 'meetUrl' | 'note' | 'isPrimary'
        >
      >
    ) => {
      const res = await authFetch(`/api/support/contacts/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      const { contact } = await expectOk<{ contact: SupportContact }>(res);
      setState((prev) => {
        if (!prev) return prev;
        const next = prev.supportContacts
          .map((c) => {
            if (c.id === contact.id) return contact;
            if (patch.isPrimary === true) return { ...c, isPrimary: false };
            return c;
          })
          .sort((a, b) =>
            Number(b.isPrimary) - Number(a.isPrimary) || a.createdAt.localeCompare(b.createdAt)
          );
        return { ...prev, supportContacts: next };
      });
      return contact;
    },
    []
  );

  const resetContactVerification = useCallback(async (id: string) => {
    const res = await authFetch(
      `/api/support/contacts/${encodeURIComponent(id)}/verify-reset`,
      { method: 'POST' }
    );
    const { contact } = await expectOk<{ contact: SupportContact }>(res);
    setState((prev) =>
      prev
        ? {
            ...prev,
            supportContacts: prev.supportContacts.map((c) =>
              c.id === contact.id ? contact : c
            ),
          }
        : prev
    );
    return contact;
  }, []);

  const deleteSupportContact = useCallback(async (id: string) => {
    const res = await authFetch(`/api/support/contacts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    await expectOk<{ deleted: boolean }>(res);
    setState((prev) =>
      prev
        ? {
            ...prev,
            supportContacts: prev.supportContacts.filter((c) => c.id !== id),
          }
        : prev
    );
  }, []);

  const addCopingStrategy = useCallback(async (input: { title: string; detail: string }) => {
    const res = await authFetch('/api/support/coping', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    const { strategy } = await expectOk<{ strategy: CopingStrategy }>(res);
    setState((prev) =>
      prev ? { ...prev, copingStrategies: [...prev.copingStrategies, strategy] } : prev
    );
    return strategy;
  }, []);

  const deleteCopingStrategy = useCallback(async (id: string) => {
    const res = await authFetch(`/api/support/coping/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    await expectOk<{ deleted: boolean }>(res);
    setState((prev) =>
      prev
        ? {
            ...prev,
            copingStrategies: prev.copingStrategies.filter((s) => s.id !== id),
          }
        : prev
    );
  }, []);

  const unlockVault = useCallback(
    async (passphrase: string) => {
      if (!state) return false;
      const key = await unlockVaultWithPassphrase(passphrase, state.vault);
      if (!key) return false;
      setVaultKey(key);
      return true;
    },
    [state]
  );

  const lockVault = useCallback(() => {
    setVaultKey(null);
  }, []);

  const rotateToKey = useCallback(
    async (newKey: CryptoKey | null, newVault: Omit<VaultConfig, 'updatedAt'>) => {
      if (!state) throw new Error('Account not loaded yet.');
      if (state.vault.enabled && !vaultKey) {
        throw new Error('Unlock your vault first.');
      }
      setIsBusy(true);
      try {
        const rewrappedSteps = await Promise.all(
          state.progress.map(async (item) => {
            if (!item.reflectionEnvelope) {
              return { stepNumber: item.stepNumber, reflectionEnvelope: null };
            }
            const plain = await openEnvelope<StepReflectionData>(
              item.reflectionEnvelope,
              vaultKey
            );
            if (!plain) {
              return { stepNumber: item.stepNumber, reflectionEnvelope: null };
            }
            return {
              stepNumber: item.stepNumber,
              reflectionEnvelope: newKey
                ? await sealEnvelope(plain, newKey)
                : makePlainEnvelope(plain),
            };
          })
        );

        const rewrappedCheckins = await Promise.all(
          state.checkins.map(async (item) => {
            const plain = await openEnvelope<CheckinData>(item.envelope, vaultKey);
            if (!plain) {
              throw new Error('Unable to decrypt an existing check-in record.');
            }
            return {
              id: item.id,
              envelope: newKey
                ? await sealEnvelope(plain, newKey)
                : makePlainEnvelope(plain),
            };
          })
        );

        const rewrappedReflections = await Promise.all(
          state.reflections.map(async (item) => {
            const plain = await openEnvelope<DailyReflectionData>(item.envelope, vaultKey);
            if (!plain) {
              throw new Error('Unable to decrypt an existing morning reflection.');
            }
            return {
              id: item.id,
              envelope: newKey
                ? await sealEnvelope(plain, newKey)
                : makePlainEnvelope(plain),
            };
          })
        );

        const res = await authFetch('/api/vault', {
          method: 'POST',
          body: JSON.stringify({
            vault: newVault,
            steps: rewrappedSteps,
            checkins: rewrappedCheckins,
            reflections: rewrappedReflections,
          }),
        });
        const next = await expectOk<AppState>(res);
        setVaultKey(newKey);
        setState(next);
      } finally {
        setIsBusy(false);
      }
    },
    [state, vaultKey]
  );

  const enableEncryption = useCallback(
    async (passphrase: string) => {
      const setup = await createVaultSetup(passphrase);
      await rotateToKey(setup.key, setup.vaultConfig);
    },
    [rotateToKey]
  );

  const changePassphrase = useCallback(
    async (newPassphrase: string) => {
      const setup = await createVaultSetup(newPassphrase);
      await rotateToKey(setup.key, setup.vaultConfig);
    },
    [rotateToKey]
  );

  const disableEncryption = useCallback(async () => {
    await rotateToKey(null, {
      enabled: false,
      salt: null,
      iterations: null,
      verifierIv: null,
      verifierCiphertext: null,
    });
  }, [rotateToKey]);

  const importBackupFile = useCallback(async (payload: BackupPayload) => {
    setIsBusy(true);
    try {
      const res = await authFetch('/api/import', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const next = await expectOk<AppState>(res);
      setVaultKey(null);
      setState(next);
    } finally {
      setIsBusy(false);
    }
  }, []);

  const eraseAllData = useCallback(async () => {
    setIsBusy(true);
    try {
      const res = await authFetch('/api/reset', { method: 'DELETE' });
      const next = await expectOk<AppState>(res);
      setVaultKey(null);
      setState(next);
    } finally {
      setIsBusy(false);
    }
  }, []);

  if (isPublicVerifyRoute) {
    return <>{children}</>;
  }

  if (!authReady) {
    return <AuthGate mode="loading" />;
  }

  if (!user) {
    return <AuthGate mode="signed_out" />;
  }

  if (state === null) {
    if (loadError) {
      return (
        <AuthGate
          mode="error"
          errorMessage={loadError}
          onRetry={() => {
            void loadAccountState();
          }}
        />
      );
    }
    return <AuthGate mode="loading" />;
  }

  const userEmail = state.userEmail || user.email || '';

  return (
    <RecoveryContext.Provider
      value={{
        state,
        userEmail,
        vaultKey,
        isVaultLocked,
        isBusy,
        refreshState,
        signOutUser,
        submitOnboarding,
        patchProfile,
        saveAiConfig,
        removeAiApiKey,
        discoverAiModels,
        buildAiContextSnapshot,
        saveStepUpdate,
        checkStepReadiness,
        toggleDailyRitual,
        createDailyCheckin,
        deleteDailyCheckin,
        createDailyReflectionEntry,
        updateDailyReflectionEntry,
        deleteDailyReflectionEntry,
        addSupportContact,
        updateSupportContact,
        resetContactVerification,
        deleteSupportContact,
        addCopingStrategy,
        deleteCopingStrategy,
        unlockVault,
        lockVault,
        enableEncryption,
        changePassphrase,
        disableEncryption,
        importBackupFile,
        eraseAllData,
      }}
    >
      {children}
    </RecoveryContext.Provider>
  );
}

export function useRecovery(): RecoveryContextValue {
  const ctx = useContext(RecoveryContext);
  if (!ctx) {
    throw new Error('useRecovery must be used inside RecoveryProvider.');
  }
  return ctx;
}
