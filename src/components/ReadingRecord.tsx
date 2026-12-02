'use client';

import { QACard } from '@/lib/storage';

interface Props {
  paperTitle: string;
  pagesRead: number;
  unit: 'pages' | 'sections';
  cards: QACard[];
  onReadAnother: () => void;
}

const STATUS_LABEL: Record<QACard['status'], string> = {
  explained: 'Explained',
  saved: 'Saved for later',
  open: 'In progress',
};

const STATUS_STYLE: Record<QACard['status'], string> = {
  explained: 'bg-success-light text-success',
  saved: 'bg-accent/15 text-[#8A6A1F]',
  open: 'bg-border text-muted',
};

function toMarkdown(paperTitle: string, cards: QACard[]): string {
  const lines = [`# Q&A cards — ${paperTitle}`, ''];
  cards.forEach((c, i) => {
    lines.push(`## ${i + 1}. ${c.question}`);
    lines.push(`*${c.sectionTitle} · ${STATUS_LABEL[c.status]}${c.hintsUsed ? ` · ${c.hintsUsed} hint${c.hintsUsed > 1 ? 's' : ''}` : ''}*`, '');
    if (c.answers.length > 0) {
      lines.push(`**My explanation:** ${c.answers[c.answers.length - 1]}`, '');
    }
    if (c.feedback) lines.push(`**Companion feedback:** ${c.feedback}`, '');
  });
  return lines.join('\n');
}

/**
 * End-of-reading record: what the reader discussed, explained, and set aside,
 * kept as Q&A cards they can review or download.
 */
export default function ReadingRecord({ paperTitle, pagesRead, unit, cards, onReadAnother }: Props) {
  const ordered = [...cards].sort((a, b) =>
    a.sectionIndex - b.sectionIndex || a.id.localeCompare(b.id, undefined, { numeric: true })
  );
  const explained = cards.filter(c => c.status === 'explained').length;
  const saved = cards.filter(c => c.status === 'saved').length;
  const hints = cards.reduce((n, c) => n + c.hintsUsed, 0);

  const download = () => {
    const blob = new Blob([toMarkdown(paperTitle, ordered)], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `focusread-cards-${paperTitle.slice(0, 40).replace(/[^\w-]+/g, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const stats = [
    { value: cards.length, label: 'ideas discussed' },
    { value: explained, label: 'explained in your words' },
    { value: saved, label: 'saved for later' },
    { value: hints, label: 'hints used' },
  ];

  return (
    <div className="phase-enter" data-testid="reading-record">
      <p className="text-xs font-semibold uppercase tracking-wide text-primary mb-2">Your reading record</p>
      <h2 className="text-2xl font-semibold mb-1">You read all {pagesRead} {unit}</h2>
      <p className="text-sm text-muted mb-6">{paperTitle}</p>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 mb-8">
        {stats.map(s => (
          <div key={s.label} className="rounded-2xl border border-border bg-surface px-4 py-4">
            <div className="text-3xl font-semibold text-foreground">{s.value}</div>
            <div className="text-xs text-muted mt-1">{s.label}</div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold">Q&amp;A cards</h3>
        {cards.length > 0 && (
          <button onClick={download} className="text-sm font-medium text-primary hover:underline">
            Download cards (.md)
          </button>
        )}
      </div>

      {ordered.length === 0 ? (
        <p className="text-sm text-muted mb-8">No discussion questions were recorded for this paper.</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 items-start mb-10">
          {ordered.map(c => (
            <article key={c.id} className="rounded-2xl border border-border bg-surface p-5 shadow-sm flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="truncate text-xs text-muted">{c.sectionTitle}</span>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${STATUS_STYLE[c.status]}`}>
                  {STATUS_LABEL[c.status]}
                </span>
              </div>
              <p className="text-sm font-semibold leading-relaxed mb-3">{c.question}</p>
              {c.answers.length > 0 ? (
                <div className="rounded-xl bg-background px-3 py-2.5 mb-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted mb-1">Your explanation</p>
                  <p className="text-sm leading-relaxed">{c.answers[c.answers.length - 1]}</p>
                </div>
              ) : (
                <p className="text-sm italic text-muted mb-3">Not answered yet. Worth another look.</p>
              )}
              {c.feedback && (
                <p className="text-xs leading-relaxed text-muted line-clamp-4">{c.feedback}</p>
              )}
              {c.hintsUsed > 0 && (
                <p className="mt-auto pt-3 text-[11px] text-muted">{c.hintsUsed} hint{c.hintsUsed > 1 ? 's' : ''} used</p>
              )}
            </article>
          ))}
        </div>
      )}

      <div className="text-center pb-8">
        <button onClick={onReadAnother} className="px-8 py-3 rounded-xl bg-primary text-white font-medium hover:bg-primary/90 transition shadow-sm">
          Read Another Paper
        </button>
      </div>
    </div>
  );
}
