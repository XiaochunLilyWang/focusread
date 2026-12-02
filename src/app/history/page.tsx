'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getAllSessions, deleteSession, ReadingSession } from '@/lib/storage';

export default function HistoryPage() {
  const router = useRouter();
  const [sessions, setSessions] = useState<ReadingSession[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setSessions(getAllSessions());
    setLoaded(true);
  }, []);

  const handleDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm('Delete this reading session?')) {
      deleteSession(id);
      setSessions(getAllSessions());
    }
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    
    if (days === 0) {
      return `Today ${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
    } else if (days === 1) {
      return 'Yesterday';
    } else if (days < 7) {
      return `${days} days ago`;
    } else {
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
  };

  const getProgress = (session: ReadingSession) => {
    const total = session.paper.sections.length;
    let completed = 0;
    for (const h of session.sectionHistories) {
      if (h.passed) completed++;
    }
    if (session.phase === 'reflection') completed = total;
    if (session.phase === 'complete') completed = total;
    return { completed, total };
  };

  const getPhaseLabel = (session: ReadingSession) => {
    if (session.phase === 'complete') return 'Completed';
    if (session.phase === 'reflection') return 'Reflecting';
    const { completed } = getProgress(session);
    if (completed === 0) return 'Just started';
    return 'In progress';
  };

  const getPhaseColor = (session: ReadingSession) => {
    if (session.phase === 'complete') return 'bg-green-100 text-green-700';
    if (session.phase === 'reflection') return 'bg-purple-100 text-purple-700';
    const { completed } = getProgress(session);
    if (completed === 0) return 'bg-gray-100 text-gray-600';
    return 'bg-blue-100 text-blue-700';
  };

  return (
    <div className="min-h-screen bg-[#faf9f7]">
      <header className="bg-surface/80 backdrop-blur-md border-b border-border sticky top-0">
        <div className="max-w-4xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button 
                onClick={() => router.push('/')} 
                className="p-2 rounded-lg hover:bg-border/50 transition"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <h1 className="text-xl font-semibold">My Reading</h1>
            </div>
            <span className="text-sm text-muted">{sessions.length} papers</span>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-8">
        {!loaded ? (
          <div className="text-center py-20 text-muted">Loading…</div>
        ) : sessions.length === 0 ? (
          <div className="text-center py-20">
            <div className="text-5xl mb-4">📚</div>
            <h2 className="text-xl font-medium mb-2">No reading sessions yet</h2>
            <p className="text-muted mb-6">Add a paper to start your first reading session.</p>
            <button
              onClick={() => router.push('/')}
              className="px-6 py-3 rounded-xl bg-primary text-white font-medium hover:bg-primary/90 transition"
            >
              Start Reading
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {sessions.map(session => {
              const { completed, total } = getProgress(session);
              const progress = (completed / total) * 100;
              return (
                <div
                  key={session.id}
                  onClick={() => router.push(`/read?sessionId=${session.id}`)}
                  className="bg-surface rounded-2xl border border-border p-6 hover:shadow-md transition cursor-pointer group"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <h3 className="font-medium text-lg mb-1 truncate group-hover:text-primary transition">
                        {session.paper.title}
                      </h3>
                      <p className="text-sm text-muted mb-3">
                        {session.paper.authors} · {session.paper.sections.length} sections
                      </p>
                      <div className="flex items-center gap-3">
                        <div className="flex-1 h-2 bg-border rounded-full overflow-hidden">
                          <div 
                            className="h-full bg-primary rounded-full transition-all"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                        <span className="text-sm text-muted whitespace-nowrap">
                          {completed}/{total}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${getPhaseColor(session)}`}>
                        {getPhaseLabel(session)}
                      </span>
                      <span className="text-xs text-muted">{formatDate(session.updatedAt)}</span>
                      <button
                        onClick={(e) => handleDelete(session.id, e)}
                        className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg hover:bg-red-50 text-muted hover:text-red-500 transition"
                        title="Delete"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
