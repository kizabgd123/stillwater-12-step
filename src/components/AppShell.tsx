'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BookOpen,
  CalendarHeart,
  Lock,
  MessageCircleHeart,
  Moon,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  TrendingUp,
  Unlock,
  Users,
} from 'lucide-react';
import { useRecovery } from './RecoveryProvider';

const NAV_ITEMS = [
  { href: '/', label: 'Roadmap', icon: BookOpen },
  { href: '/circle', label: 'Circle', icon: Users },
  { href: '/companion', label: 'Companion', icon: MessageCircleHeart },
  { href: '/check-in', label: 'Check-in', icon: CalendarHeart },
  { href: '/progress', label: 'Progress', icon: TrendingUp },
  { href: '/settings', label: 'Privacy', icon: SlidersHorizontal },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { state, isVaultLocked, lockVault, patchProfile } = useRecovery();
  const onboarded = state.profile.onboardingCompleted;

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
              {state.vault.enabled ? 'Local AES-256 encrypted vault' : 'Local-only storage · zero tracking'}
            </span>
          </span>
        </div>
      </footer>

      {onboarded && (
        <nav className="bottom-nav" aria-label="Mobile navigation">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={`bottom-nav-link${isActive(href) ? ' active' : ''}`}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
