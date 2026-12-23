'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BookOpen,
  CalendarHeart,
  Lock,
  LogOut,
  MapPin,
  MessageCircleHeart,
  Moon,
  PhoneCall,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Sunrise,
  TrendingUp,
  Unlock,
  Wind,
} from 'lucide-react';
import { BreathingModal } from './BreathingWidget';
import { SosDrawer } from './SosDrawer';
import { useRecovery } from './RecoveryProvider';

const NAV_ITEMS = [
  { href: '/', label: 'Roadmap', shortLabel: 'Steps', icon: BookOpen },
  { href: '/reflections', label: 'Reflections', shortLabel: 'Reflect', icon: Sunrise },
  { href: '/companion', label: 'Companion', shortLabel: 'Chat', icon: MessageCircleHeart },
  { href: '/check-in', label: 'Check-in', shortLabel: 'Check-in', icon: CalendarHeart },
  { href: '/support-map', label: 'Places', shortLabel: 'Places', icon: MapPin },
  { href: '/progress', label: 'Progress', shortLabel: 'Progress', icon: TrendingUp },
  { href: '/settings', label: 'Privacy', shortLabel: 'Privacy', icon: SlidersHorizontal },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname?.startsWith('/verify-sos')) {
    return <>{children}</>;
  }
  return <AuthenticatedAppShell pathname={pathname}>{children}</AuthenticatedAppShell>;
}

function AuthenticatedAppShell({
  pathname,
  children,
}: {
  pathname: string;
  children: React.ReactNode;
}) {
  const { state, userEmail, isVaultLocked, lockVault, patchProfile, signOutUser } = useRecovery();
  const [breathingOpen, setBreathingOpen] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const onboarded = state.profile.onboardingCompleted;

  useEffect(() => {
    const win = window as Window & { gm_authFailure?: () => void };
    const prevAuthFailure = win.gm_authFailure;
    win.gm_authFailure = () => {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      if (typeof prevAuthFailure === 'function') prevAuthFailure();
    };

    const origError = console.error;
    console.error = (...args: unknown[]) => {
      origError.apply(console, args);
      const msg = args.map((a) => String(a)).join(' ');
      if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    };

    const handleQuota = () => setMapsQuotaExceeded(true);
    const handleOpenSos = () => setSosOpen(true);
    const handleOpenBreathing = () => setBreathingOpen(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    window.addEventListener('stillwater:open-sos', handleOpenSos);
    window.addEventListener('stillwater:open-breathing', handleOpenBreathing);

    return () => {
      window.removeEventListener('gmp-quota-exceeded', handleQuota);
      window.removeEventListener('stillwater:open-sos', handleOpenSos);
      window.removeEventListener('stillwater:open-breathing', handleOpenBreathing);
      win.gm_authFailure = prevAuthFailure;
      console.error = origError;
    };
  }, []);

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/' || pathname.startsWith('/steps/');
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const toggleTheme = () => {
    const next = state.profile.theme === 'dark' ? 'light' : 'dark';
    void patchProfile({ theme: next });
  };

  return (
    <div className="app-shell">
      {mapsQuotaExceeded && (
        <div className="gmp-quota-banner" role="alert">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <header className="top-bar">
        <Link href="/" className="brand-mark" aria-label="Stillwater home">
          <span className="brand-dot" aria-hidden="true" />
          <span>Stillwater</span>
        </Link>

        {onboarded && (
          <nav className="top-nav" aria-label="Primary navigation">
            {NAV_ITEMS.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                className={`nav-link${isActive(href) ? ' active' : ''}`}
              >
                {label}
              </Link>
            ))}
          </nav>
        )}

        <div className="top-actions">
          <button
            type="button"
            className="vault-pill sos-top-btn"
            onClick={() => setSosOpen(true)}
            aria-label="Open SOS support and call panel"
            title="Call support & SOS toolkit"
          >
            <PhoneCall size={14} aria-hidden="true" />
            <span>SOS</span>
          </button>
          <button
            type="button"
            className="vault-pill breathe-pill"
            onClick={() => setBreathingOpen(true)}
            aria-label="Open guided breathing exercise"
            title="Guided 4-7-8 & box breathing"
          >
            <Wind size={14} aria-hidden="true" />
            <span className="breathe-pill-label">Breathe</span>
          </button>
          {state.vault.enabled && (
            isVaultLocked ? (
              <Link href="/settings" className="vault-pill locked" title="Vault is locked">
                <Lock size={14} aria-hidden="true" />
                <span>Locked</span>
              </Link>
            ) : (
              <button
                type="button"
                className="vault-pill unlocked"
                onClick={lockVault}
                title="Lock your encrypted reflections"
              >
                <Unlock size={14} aria-hidden="true" />
                <span>Lock</span>
              </button>
            )
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            aria-label={state.profile.theme === 'dark' ? 'Switch to light paper theme' : 'Switch to calm dusk theme'}
            title={state.profile.theme === 'dark' ? 'Morning Paper theme' : 'Calm Dusk theme'}
          >
            {state.profile.theme === 'dark' ? (
              <Sun size={16} aria-hidden="true" />
            ) : (
              <Moon size={16} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              void signOutUser();
            }}
            aria-label="Sign out"
            title={userEmail ? `Sign out (${userEmail})` : 'Sign out'}
          >
            <LogOut size={15} aria-hidden="true" />
          </button>
        </div>
      </header>

      <main className="main-container">{children}</main>

      <footer className="app-footer">
        <div className="footer-inner">
          <span>
            Self-help companion inspired by the 12-Step model — not medical advice or professional therapy.
          </span>
          <span className="privacy-badge">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>
              {state.vault.enabled ? 'Private account · AES-256 vault' : 'Private account · zero tracking'}
            </span>
          </span>
        </div>
      </footer>

      {onboarded && (
        <nav className="bottom-nav" aria-label="Mobile navigation">
          {NAV_ITEMS.map(({ href, label, shortLabel, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={`bottom-nav-link${isActive(href) ? ' active' : ''}`}
              aria-label={label}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{shortLabel}</span>
            </Link>
          ))}
        </nav>
      )}
      {breathingOpen && (
        <BreathingModal onClose={() => setBreathingOpen(false)} />
      )}
      {sosOpen && (
        <SosDrawer
          onClose={() => setSosOpen(false)}
          onOpenBreathing={() => setBreathingOpen(true)}
        />
      )}
    </div>
  );
}
