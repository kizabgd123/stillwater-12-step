'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookMarked,
  Check,
  ChevronDown,
  ChevronUp,
  Pencil,
  RefreshCw,
  Search,
  Sunrise,
  Trash2,
} from 'lucide-react';
import { openEnvelope } from '@/lib/crypto';
import {
  filterQuotes,
  getNextQuote,
  getQuoteById,
  getQuoteOfTheDay,
  type DailyQuote,
} from '@/lib/daily-quotes';
import { getMilestoneAsQuote, getMilestoneByQuoteId } from '@/lib/milestones';
import { getLocalTodayIso } from '@/lib/progression';
import type { DailyReflectionData, QuoteCategory } from '@/lib/types';
import { useRecovery } from './RecoveryProvider';
import { UnlockCard } from './UnlockCard';

type CategoryFilter = 'all' | QuoteCategory;

function formatWordCount(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '0 words';
  const count = trimmed.split(/\s+/).length;
  return `${count} ${count === 1 ? 'word' : 'words'}`;
}

export function ReflectionsView() {
  const {
    state,
    vaultKey,
    isVaultLocked,
    createDailyReflectionEntry,
    updateDailyReflectionEntry,
    deleteDailyReflectionEntry,
  } = useRecovery();

  const todayIso = useMemo(() => getLocalTodayIso(), []);
  const [reflectionDate, setReflectionDate] = useState(todayIso);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [activeQuote, setActiveQuote] = useState<DailyQuote>(() =>
    getQuoteOfTheDay(getLocalTodayIso(), 'all')
  );
  const [showLibrary, setShowLibrary] = useState(false);

  const [response, setResponse] = useState('');
  const [morningIntention, setMorningIntention] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [error, setError] = useState('');

  const [archiveFilter, setArchiveFilter] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [decryptedMap, setDecryptedMap] = useState<Record<string, DailyReflectionData>>({});

  useEffect(() => {
    let cancelled = false;
    async function loadReflections() {
      const next: Record<string, DailyReflectionData> = {};
      for (const item of state.reflections) {
        if (!item.envelope.encrypted) {
          next[item.id] = item.envelope.data;
        } else if (vaultKey) {
          try {
            const plain = await openEnvelope<DailyReflectionData>(item.envelope, vaultKey);
            if (plain) next[item.id] = plain;
          } catch {
            // keep undecrypted entry hidden
          }
        }
      }
      if (!cancelled) {
        setDecryptedMap(next);
      }
    }
    void loadReflections();
    return () => {
      cancelled = true;
    };
  }, [state.reflections, vaultKey]);

  const dailyDefaultQuote = useMemo(
    () => getQuoteOfTheDay(reflectionDate, categoryFilter),
    [reflectionDate, categoryFilter]
  );

  const libraryQuotes = useMemo(() => filterQuotes(categoryFilter), [categoryFilter]);

  const handleCategoryChange = (next: CategoryFilter) => {
    setCategoryFilter(next);
    if (!editingId) {
      setActiveQuote(getQuoteOfTheDay(reflectionDate, next));
    }
  };

  const handleDateChange = (nextDate: string) => {
    setReflectionDate(nextDate);
    if (!editingId) {
      setActiveQuote(getQuoteOfTheDay(nextDate, categoryFilter));
    }
  };

  const handleNextQuote = () => {
    setActiveQuote((prev) => getNextQuote(prev.id, categoryFilter));
  };

  const handleSelectQuote = (quote: DailyQuote) => {
    setActiveQuote(quote);
    setShowLibrary(false);
  };

  const handleResetDailyQuote = () => {
    setActiveQuote(dailyDefaultQuote);
  };

  const handleStartEdit = (id: string) => {
    const entry = state.reflections.find((r) => r.id === id);
    const data = decryptedMap[id];
    if (!entry || !data) return;

    setEditingId(id);
    setReflectionDate(entry.reflectionDate);
    setResponse(data.response);
    setMorningIntention(data.morningIntention);
    const matched = getQuoteById(entry.quoteId) ?? getMilestoneAsQuote(entry.quoteId);
    setActiveQuote(
      matched ?? {
        id: entry.quoteId,
        category: data.quoteCategory,
        theme: data.quoteCategory === 'stoic' ? 'Stoic' : 'Recovery',
        text: data.quoteText,
        author: data.quoteAuthor,
        source: 'Saved reflection',
        prompt: data.prompt,
      }
    );
    setSavedNotice('');
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setReflectionDate(todayIso);
    setActiveQuote(getQuoteOfTheDay(todayIso, categoryFilter));
    setResponse('');
    setMorningIntention('');
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSavedNotice('');

    if (!response.trim() && !morningIntention.trim()) {
      setError('Write a few words of reflection or a morning intention before saving.');
      return;
    }

    setSaving(true);
    const payload: DailyReflectionData = {
      quoteText: activeQuote.text,
      quoteAuthor: activeQuote.author,
      quoteCategory: activeQuote.category,
      prompt: activeQuote.prompt,
      response: response.trim(),
      morningIntention: morningIntention.trim(),
    };

    try {
      if (editingId) {
        await updateDailyReflectionEntry(editingId, payload);
        setEditingId(null);
        setSavedNotice('Morning reflection updated.');
      } else {
        await createDailyReflectionEntry(reflectionDate, activeQuote.id, payload);
        setSavedNotice(
          `Morning reflection saved${state.vault.enabled ? ' and encrypted locally' : ' locally'}.`
        );
      }
      setResponse('');
      setMorningIntention('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save reflection.');
    } finally {
      setSaving(false);
    }
  };

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.reflections.filter((entry) => {
      const data = decryptedMap[entry.id];
      if (!data) return false;
      if (archiveFilter !== 'all' && data.quoteCategory !== archiveFilter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.reflectionDate.includes(q) ||
        data.quoteText.toLowerCase().includes(q) ||
        data.quoteAuthor.toLowerCase().includes(q) ||
        data.response.toLowerCase().includes(q) ||
        data.morningIntention.toLowerCase().includes(q)
      );
    });
  }, [archiveFilter, decryptedMap, searchQuery, state.reflections]);

  const isDailyReading = activeQuote.id === dailyDefaultQuote.id;

  if (isVaultLocked) {
    return (
      <div className="main-narrow fade-rise">
        <div className="stack-sm" style={{ marginBottom: 18 }}>
          <span className="eyebrow">Morning Ritual</span>
          <h1 className="hero-heading">Daily Reflections</h1>
        </div>
        <UnlockCard
          heading="Unlock to read or write reflections"
          description="Your morning quote reflections and intentions are encrypted inside your local vault."
        />
      </div>
    );
  }

  return (
    <div className="main-narrow stack-lg fade-rise">
      <div className="row-between" style={{ alignItems: 'flex-end' }}>
        <div className="stack-sm">
          <span className="eyebrow row-gap" style={{ gap: 6 }}>
            <Sunrise size={14} aria-hidden="true" />
            <span>Morning Ritual</span>
          </span>
          <h1 className="hero-heading">Daily Reflections</h1>
          <p style={{ color: 'var(--ink-secondary)', maxWidth: '52ch' }}>
            Start the morning with one steady thought from Stoic philosophy or 12-Step recovery
            tradition, and put a few honest lines on paper.
          </p>
        </div>

        <div className="segmented" role="tablist" aria-label="Quote tradition filter">
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'stoic', label: 'Stoic' },
              { key: 'recovery', label: 'Recovery' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.key}
              type="button"
              role="tab"
              aria-selected={categoryFilter === opt.key}
              className={`segmented-btn${categoryFilter === opt.key ? ' active' : ''}`}
              onClick={() => handleCategoryChange(opt.key)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="sheet stack-lg">
        <div className="row-between">
          <div className="row-gap">
            <label className="field-hint" htmlFor="reflection-date" style={{ fontWeight: 700 }}>
              Date
            </label>
            <input
              id="reflection-date"
              type="date"
              className="input input-sm"
              style={{ width: 'auto' }}
              value={reflectionDate}
              disabled={Boolean(editingId)}
              onChange={(e) => handleDateChange(e.target.value)}
              required
            />
          </div>

          <div className="row-gap">
            <span
              className={`pill ${activeQuote.category === 'stoic' ? 'pill-amber' : 'pill-sage'}`}
            >
              {activeQuote.category === 'stoic' ? 'Stoic' : 'Recovery'} · {activeQuote.theme}
            </span>
            {isDailyReading && !editingId && (
              <span className="field-hint">Today’s reading</span>
            )}
          </div>
        </div>

        <div className={`reflection-quote-frame ${activeQuote.category}`}>
          <blockquote className="reflection-quote-text">“{activeQuote.text}”</blockquote>
          <div className="reflection-attribution">
            <strong>{activeQuote.author}</strong>
            <span> — {activeQuote.source}</span>
          </div>
        </div>

        {!editingId && (
          <div className="row-gap">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleNextQuote}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>Another quote</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setShowLibrary((v) => !v)}
              aria-expanded={showLibrary}
            >
              <BookMarked size={14} aria-hidden="true" />
              <span>Browse library ({libraryQuotes.length})</span>
              {showLibrary ? (
                <ChevronUp size={14} aria-hidden="true" />
              ) : (
                <ChevronDown size={14} aria-hidden="true" />
              )}
            </button>
            {!isDailyReading && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleResetDailyQuote}
              >
                Return to daily reading
              </button>
            )}
          </div>
        )}

        {showLibrary && !editingId && (
          <div className="quote-library" aria-label="Quote library">
            {libraryQuotes.map((quote) => (
              <button
                key={quote.id}
                type="button"
                className={`quote-library-item${quote.id === activeQuote.id ? ' active' : ''}`}
                onClick={() => handleSelectQuote(quote)}
              >
                <div className="row-between" style={{ gap: 8 }}>
                  <span
                    className={`pill ${quote.category === 'stoic' ? 'pill-amber' : 'pill-sage'}`}
                  >
                    {quote.category === 'stoic' ? 'Stoic' : 'Recovery'} · {quote.theme}
                  </span>
                  <span className="field-hint">{quote.author}</span>
                </div>
                <span className="quote-library-preview">“{quote.text}”</span>
              </button>
            ))}
          </div>
        )}

        <div className="reflection-divider" />

        {editingId && (
          <div className="callout callout-amber row-between">
            <span>Editing saved reflection from {reflectionDate}.</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleCancelEdit}>
              Cancel edit
            </button>
          </div>
        )}

        <div className="field">
          <label htmlFor="reflection-response" className="reflection-prompt">
            {activeQuote.prompt}
          </label>
          <textarea
            id="reflection-response"
            className="textarea"
            style={{ minHeight: 168 }}
            value={response}
            onChange={(e) => setResponse(e.target.value)}
            placeholder="Write freely without editing yourself. A few honest sentences are enough…"
            maxLength={12000}
          />
          <div className="row-between">
            <span className="field-hint">
              {state.vault.enabled
                ? 'Stored encrypted (AES-256-GCM)'
                : 'Stored privately on this device'}
            </span>
            <span className="field-hint">{formatWordCount(response)}</span>
          </div>
        </div>

        <label className="field">
          <span className="field-label">One intention to carry into today (optional)</span>
          <input
            type="text"
            className="input"
            value={morningIntention}
            onChange={(e) => setMorningIntention(e.target.value)}
            placeholder="Speak gently, pause before replying, call a friend at noon…"
            maxLength={2000}
          />
        </label>

        {error && <p className="callout callout-danger">{error}</p>}
        {savedNotice && (
          <div className="callout callout-sage row-between">
            <span className="row-gap">
              <Check size={16} aria-hidden="true" />
              <span>{savedNotice}</span>
            </span>
            <Link
              href="/check-in"
              className="row-gap"
              style={{ gap: 5, color: 'var(--accent)', fontWeight: 700, fontSize: '0.9rem' }}
            >
              <span>Daily Check-in</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        )}

        <div className="row-between">
          <span className="field-hint">
            {state.reflections.length}{' '}
            {state.reflections.length === 1 ? 'reflection' : 'reflections'} in your journal
          </span>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : editingId ? 'Update reflection' : 'Save reflection'}
          </button>
        </div>
      </form>

      <section className="stack-md" aria-label="Reflection journal history">
        <div className="row-between">
          <h2 className="font-serif" style={{ fontSize: '1.6rem' }}>
            Journal entries
          </h2>

          {state.reflections.length > 0 && (
            <div className="segmented" role="tablist" aria-label="Filter journal entries">
              {(
                [
                  { key: 'all', label: 'All' },
                  { key: 'stoic', label: 'Stoic' },
                  { key: 'recovery', label: 'Recovery' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  role="tab"
                  aria-selected={archiveFilter === opt.key}
                  className={`segmented-btn${archiveFilter === opt.key ? ' active' : ''}`}
                  onClick={() => setArchiveFilter(opt.key)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {state.reflections.length > 0 && (
          <div className="reflection-search-wrap">
            <Search size={16} aria-hidden="true" className="reflection-search-icon" />
            <input
              type="search"
              className="input reflection-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search quotes, authors, or your reflections…"
              aria-label="Search journal entries"
            />
          </div>
        )}

        {state.reflections.length === 0 ? (
          <div className="callout">
            No morning reflections yet. Begin with today’s reading above whenever you have a quiet
            minute.
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="callout">No entries match your current filter or search.</div>
        ) : (
          <div className="stack-sm">
            {filteredEntries.map((entry) => {
              const data = decryptedMap[entry.id];
              if (!data) return null;
              return (
                <article key={entry.id} className="card stack-sm">
                  <div className="row-between">
                    <div className="row-gap">
                      <strong>{entry.reflectionDate}</strong>
                      {(() => {
                        const ms = getMilestoneByQuoteId(entry.quoteId);
                        if (ms) {
                          return (
                            <span
                              className={`pill ${ms.accent === 'amber' ? 'pill-amber' : 'pill-sage'}`}
                            >
                              Milestone · {ms.days} Days
                            </span>
                          );
                        }
                        return (
                          <span
                            className={`pill ${data.quoteCategory === 'stoic' ? 'pill-amber' : 'pill-sage'}`}
                          >
                            {data.quoteCategory === 'stoic' ? 'Stoic' : 'Recovery'}
                          </span>
                        );
                      })()}
                    </div>
                    <div className="row-gap" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Edit reflection from ${entry.reflectionDate}`}
                        title="Edit reflection"
                        onClick={() => handleStartEdit(entry.id)}
                      >
                        <Pencil size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Delete reflection from ${entry.reflectionDate}`}
                        title="Delete reflection"
                        onClick={() => {
                          if (editingId === entry.id) handleCancelEdit();
                          void deleteDailyReflectionEntry(entry.id);
                        }}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <p className="reflection-entry-quote">
                    “{data.quoteText}” <span>— {data.quoteAuthor}</span>
                  </p>

                  {data.response && (
                    <p style={{ color: 'var(--ink)', whiteSpace: 'pre-wrap' }}>{data.response}</p>
                  )}

                  {data.morningIntention && (
                    <p className="reflection-entry-intention">
                      <strong>Intention:</strong> {data.morningIntention}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
