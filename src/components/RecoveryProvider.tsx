'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createVaultSetup,
  makePlainEnvelope,
  openEnvelope,
  sealEnvelope,
  unlockVaultWithPassphrase,
} from '@/lib/crypto';
import type {
  AiConfigPublic,
  AiContextSnapshot,
  AiModelOption,
  AppState,
  BackupPayload,
  CheckinData,
  DailyCheckin,
  Framing,
  Profile,
  StepProgress,
  StepReflectionData,
  ThemeMode,
  VaultConfig,
} from '@/lib/types';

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
  vaultKey: CryptoKey | null;
  isVaultLocked: boolean;
  isBusy: boolean;
  refreshState: () => Promise<void>;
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
  createDailyCheckin: (checkinDate: string, data: CheckinData) => Promise<DailyCheckin>;
  deleteDailyCheckin: (id: string) => Promise<void>;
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

export function RecoveryProvider({
  initialState,
  children,
}: {
  initialState: AppState;
  children: React.ReactNode;
}) {
  const [state, setState] = useState<AppState>(initialState);
  const [vaultKey, setVaultKey] = useState<CryptoKey | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const isVaultLocked = state.vault.enabled && vaultKey === null;

  useEffect(() => {
    document.documentElement.dataset.theme = state.profile.theme;
  }, [state.profile.theme]);

  const refreshState = useCallback(async () => {
    const res = await fetch('/api/state', { cache: 'no-store' });
    const next = await expectOk<AppState>(res);
    setState(next);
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
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const { profile } = await expectOk<{ profile: Profile }>(res);
      setState((prev) => ({ ...prev, profile }));
    },
    []
  );

  const saveAiConfig = useCallback(async (patch: AiOnboardingPatch) => {
    const res = await fetch('/api/ai/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const { aiConfig } = await expectOk<{ aiConfig: AiConfigPublic }>(res);
    setState((prev) => ({ ...prev, aiConfig }));
    return aiConfig;
  }, []);

  const removeAiApiKey = useCallback(async () => {
    const res = await fetch('/api/ai/config', { method: 'DELETE' });
    const { aiConfig } = await expectOk<{ aiConfig: AiConfigPublic }>(res);
    setState((prev) => ({ ...prev, aiConfig }));
    return aiConfig;
  }, []);

  const discoverAiModels = useCallback(async (apiKey?: string) => {
    const res = await fetch('/api/ai/models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(apiKey ? { apiKey } : {}),
    });
    const data = await expectOk<{
      chatModels: AiModelOption[];
      ttsModels: AiModelOption[];
      modelsFetchedAt: string;
      aiConfig: AiConfigPublic | null;
    }>(res);
    if (data.aiConfig) {
      setState((prev) => ({ ...prev, aiConfig: data.aiConfig! }));
    }
    return {
      chatModels: data.chatModels,
      ttsModels: data.ttsModels,
      modelsFetchedAt: data.modelsFetchedAt,
    };
  }, []);

  const buildAiContextSnapshot = useCallback(async (): Promise<AiContextSnapshot> => {
    if (isVaultLocked) {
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
  }, [isVaultLocked, state.checkins, state.progress, vaultKey]);

  const saveStepUpdate = useCallback(
    async (
      stepNumber: number,
      options: {
        reflection?: StepReflectionData;
        actionCompleted?: boolean;
        completed?: boolean;
      }
    ) => {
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
      const res = await fetch(`/api/steps/${stepNumber}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const { progress } = await expectOk<{ progress: StepProgress }>(res);
      setState((prev) => ({
        ...prev,
        progress: prev.progress.map((item) =>
          item.stepNumber === progress.stepNumber ? progress : item
        ),
      }));
      return progress;
    },
    [state.vault.enabled, vaultKey]
  );

  const createDailyCheckin = useCallback(
    async (checkinDate: string, data: CheckinData) => {
      if (state.vault.enabled && !vaultKey) {
        throw new Error('Unlock your vault before saving a check-in.');
      }
      const envelope = await sealEnvelope(data, vaultKey);
      const res = await fetch('/api/checkins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          checkinDate,
          envelope,
          signal: { mood: data.mood, urgeLevel: data.urgeLevel },
        }),
      });
      const { checkin } = await expectOk<{ checkin: DailyCheckin }>(res);
      setState((prev) => ({
        ...prev,
        checkins: [checkin, ...prev.checkins].sort((a, b) =>
          b.checkinDate === a.checkinDate
            ? b.createdAt.localeCompare(a.createdAt)
            : b.checkinDate.localeCompare(a.checkinDate)
        ),
      }));
      return checkin;
    },
    [state.vault.enabled, vaultKey]
  );

  const deleteDailyCheckin = useCallback(async (id: string) => {
    const res = await fetch(`/api/checkins/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    await expectOk<{ deleted: boolean }>(res);
    setState((prev) => ({
      ...prev,
      checkins: prev.checkins.filter((item) => item.id !== id),
    }));
  }, []);

  const unlockVault = useCallback(
    async (passphrase: string) => {
      const key = await unlockVaultWithPassphrase(passphrase, state.vault);
      if (!key) return false;
      setVaultKey(key);
      return true;
    },
    [state.vault]
  );

  const lockVault = useCallback(() => {
    setVaultKey(null);
  }, []);

  const rotateToKey = useCallback(
    async (newKey: CryptoKey | null, newVault: Omit<VaultConfig, 'updatedAt'>) => {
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

        const res = await fetch('/api/vault', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            vault: newVault,
            steps: rewrappedSteps,
            checkins: rewrappedCheckins,
          }),
        });
        const next = await expectOk<AppState>(res);
        setVaultKey(newKey);
        setState(next);
      } finally {
        setIsBusy(false);
      }
    },
    [state.checkins, state.progress, state.vault.enabled, vaultKey]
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
      const res = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
      const res = await fetch('/api/reset', { method: 'DELETE' });
      const next = await expectOk<AppState>(res);
      setVaultKey(null);
      setState(next);
    } finally {
      setIsBusy(false);
    }
  }, []);

  return (
    <RecoveryContext.Provider
      value={{
        state,
        vaultKey,
        isVaultLocked,
        isBusy,
        refreshState,
        submitOnboarding,
        patchProfile,
        saveAiConfig,
        removeAiApiKey,
        discoverAiModels,
        buildAiContextSnapshot,
        saveStepUpdate,
        createDailyCheckin,
        deleteDailyCheckin,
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
