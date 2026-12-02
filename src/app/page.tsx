'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { getAllSessions, ReadingSession } from '@/lib/storage';
import { Paper, PaperSection } from '@/lib/types';
import * as pdfjsLib from 'pdfjs-dist';
import { storePDF } from '@/lib/pdf-storage';
import { createPDFDocumentOptions } from '@/lib/pdfjs-config';

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

type SectionType = PaperSection['type'];

interface SectionDraft {
  title: string;
  type: SectionType;
  content: string;
}

const SECTION_TYPES: { value: SectionType; label: string }[] = [
  { value: 'abstract', label: 'Abstract' },
  { value: 'introduction', label: 'Introduction' },
  { value: 'literature_review', label: 'Literature Review' },
  { value: 'method', label: 'Methods' },
  { value: 'finding', label: 'Findings' },
  { value: 'conclusion', label: 'Conclusion' },
];

export default function HomePage() {
  const router = useRouter();
  const [recentSessions, setRecentSessions] = useState<ReadingSession[]>([]);

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [paperTitle, setPaperTitle] = useState('');
  const [paperAuthors, setPaperAuthors] = useState('');
  const [sectionCount, setSectionCount] = useState(3);
  const [sections, setSections] = useState<SectionDraft[]>([
    { title: 'Introduction', type: 'introduction', content: '' },
    { title: 'Methods', type: 'method', content: '' },
    { title: 'Conclusion', type: 'conclusion', content: '' },
  ]);
  const [activeSectionIdx, setActiveSectionIdx] = useState(0);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setRecentSessions(getAllSessions().slice(0, 3));
  }, []);

  const handleUseSample = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/split', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: '' }),
      });
      const data = await res.json();
      sessionStorage.setItem('focusread-paper', JSON.stringify(data.paper));
      router.push('/read');
    } catch {
      alert('Could not process the paper. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handlePdfUpload = () => {
    fileInputRef.current?.click();
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setLoading(true);
    setUploadStatus('Reading your PDF…');

    try {
      const arrayBuffer = await file.arrayBuffer();
      const uint8 = new Uint8Array(arrayBuffer);

      // Store PDF bytes in IndexedDB FIRST (structured clone copies data immediately,
      // before pdf.js has a chance to transfer/detach the buffer)
      const pdfId = `pdf-${Date.now()}`;
      await storePDF(pdfId, uint8);

      // Now load PDF for text extraction — use a copy since pdf.js may detach it
      const pdfCopy = uint8.slice();
      const pdf = await pdfjsLib.getDocument(createPDFDocumentOptions(pdfCopy)).promise;
      const numPages = pdf.numPages;

      // Extract text from each page
      const pageTexts: string[] = [];
      for (let i = 1; i <= numPages; i++) {
        setUploadStatus(`Reading page ${i} of ${numPages}…`);
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        const items: { str: string; y: number }[] = [];
        for (const item of textContent.items) {
          if (!('str' in item) || !item.str) continue;
          const tx = item.transform;
          items.push({ str: item.str, y: tx[5] });
        }
        // Sort by Y descending (PDF coords: bottom-up) then concatenate
        items.sort((a, b) => b.y - a.y);
        const pageText = items.map(it => it.str).join(' ');
        pageTexts.push(pageText);
      }

      // Create Paper with one section per page
      const sections: PaperSection[] = pageTexts.map((text, i) => ({
        id: i,
        title: `Page ${i + 1}`,
        type: 'literature_review' as SectionType,
        content: text.trim(),
        wordCount: text.trim().split(/\s+/).length,
      }));

      const paper: Paper = {
        id: `pdf-${Date.now()}`,
        title: file.name.replace(/\.pdf$/i, ''),
        authors: '',
        abstract: '',
        sections,
        isPdf: true,
        pdfId,
        pageCount: numPages,
      };

      sessionStorage.setItem('focusread-paper', JSON.stringify(paper));
      router.push('/read');
    } catch (err) {
      console.error('PDF processing error:', err);
      alert('Could not read this PDF. Please check the file and try again.');
    } finally {
      setLoading(false);
      setUploadStatus('');
    }
  };

  const openModal = () => {
    setPaperTitle('');
    setPaperAuthors('');
    setSectionCount(3);
    setSections([
      { title: 'Introduction', type: 'introduction', content: '' },
      { title: 'Methods', type: 'method', content: '' },
      { title: 'Conclusion', type: 'conclusion', content: '' },
    ]);
    setActiveSectionIdx(0);
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
  };

  const updateSectionCount = (newCount: number) => {
    const clamped = Math.max(1, Math.min(15, newCount));
    setSectionCount(clamped);
    setSections(prev => {
      if (clamped > prev.length) {
        return [...prev, ...Array.from({ length: clamped - prev.length }, (_, i) => ({
          title: `Section ${prev.length + i + 1}`,
          type: 'literature_review' as SectionType,
          content: '',
        }))];
      }
      return prev.slice(0, clamped);
    });
  };

  const updateSection = (idx: number, field: keyof SectionDraft, value: string) => {
    setSections(prev => prev.map((s, i) => i === idx ? { ...s, [field]: value } : s));
  };

  const reorderSection = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    setSections(prev => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy;
    });
    // Keep activeSectionIdx tracking the same section after reorder
    setActiveSectionIdx(prev => {
      if (prev === fromIdx) return toIdx;
      if (fromIdx < prev && toIdx >= prev) return prev - 1;
      if (fromIdx > prev && toIdx <= prev) return prev + 1;
      return prev;
    });
  };

  const handleDragStart = (idx: number) => {
    setDragIdx(idx);
  };

  const handleDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    setDragOverIdx(idx);
  };

  const handleDrop = (idx: number) => {
    if (dragIdx !== null && dragIdx !== idx) {
      reorderSection(dragIdx, idx);
    }
    setDragIdx(null);
    setDragOverIdx(null);
  };

  const handleDragEnd = () => {
    setDragIdx(null);
    setDragOverIdx(null);
  };

  const allSectionsFilled = sections.every(s => s.content.trim().length >= 20);

  const startReading = () => {
    const emptyIdx = sections.findIndex(s => s.content.trim().length < 20);
    if (emptyIdx !== -1) {
      alert(`Section ${emptyIdx + 1} (${sections[emptyIdx].title}) is too short. Please enter at least 20 characters.`);
      return;
    }

    const paper: Paper = {
      id: `custom-${Date.now()}`,
      title: paperTitle.trim(),
      authors: paperAuthors.trim() || 'Unknown author',
      abstract: '',
      sections: sections.map((s, i) => ({
        id: i,
        title: s.title.trim(),
        type: s.type,
        content: s.content.trim(),
        wordCount: s.content.trim().split(/\s+/).length,
      })),
    };

    sessionStorage.setItem('focusread-paper', JSON.stringify(paper));
    setShowModal(false);
    router.push('/read');
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    if (days === 0) return 'Today';
    if (days === 1) return 'Yesterday';
    if (days < 7) return `${days} days ago`;
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  return (
    <main className="flex-1 flex flex-col px-4 py-8">
      {/* Top nav */}
      <nav className="flex justify-end mb-4">
        <button
          onClick={() => router.push('/history')}
          className="flex items-center gap-2 px-4 py-2 rounded-lg hover:bg-surface transition text-sm"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
          </svg>
          My Reading
        </button>
      </nav>

      <div className="flex-1 flex items-center justify-center">
        <div className="w-full max-w-2xl">
          {/* Hero */}
          <div className="text-center mb-12">
            <div className="flex justify-center mb-6">
              <img src="/images/pagepick-icon.png" alt="FocusRead" className="w-28 h-auto" />
            </div>
            <h1 className="font-heading text-4xl font-bold tracking-tight mb-3">FocusRead</h1>
            <p className="text-lg text-muted max-w-md mx-auto leading-relaxed">
              Build understanding, one page at a time.
            </p>
            <p className="text-sm text-muted/70 mt-2 max-w-lg mx-auto">
              Read closely, explain ideas in your own words, and reflect with an AI reading companion.
            </p>
          </div>

          {/* Action cards */}
          <div className="grid grid-cols-2 gap-4 mb-4">
            {/* Hidden file input for PDF upload */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf"
              onChange={handleFileSelected}
              className="hidden"
            />

            {/* PDF upload */}
            <button
              onClick={handlePdfUpload}
              disabled={loading}
              className="group bg-surface rounded-2xl border border-border p-6 text-left hover:shadow-md hover:border-primary/30 transition disabled:opacity-50"
            >
              <div className="w-12 h-12 rounded-xl bg-red-50 flex items-center justify-center mb-4">
                <svg className="w-6 h-6 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
              </div>
              <h3 className="font-semibold mb-1">Upload PDF</h3>
              <p className="text-sm text-muted">Read and annotate the original PDF, one page at a time.</p>
              {loading && uploadStatus && (
                <span className="inline-block mt-2 text-xs text-primary">{uploadStatus}</span>
              )}
            </button>

            {/* Manual paste */}
            <button
              onClick={openModal}
              className="group bg-surface rounded-2xl border border-border p-6 text-left hover:shadow-md hover:border-primary/30 transition"
            >
              <div className="w-12 h-12 rounded-xl bg-blue-50 flex items-center justify-center mb-4">
                <svg className="w-6 h-6 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <h3 className="font-semibold mb-1">Paste Text</h3>
              <p className="text-sm text-muted">Organize your paper into sections and paste the text.</p>
            </button>
          </div>

          {/* Sample paper */}
          <button
            onClick={handleUseSample}
            disabled={loading}
            className="w-full py-3.5 rounded-xl border border-dashed border-border text-muted text-sm font-medium hover:bg-surface hover:border-primary/30 disabled:opacity-40 transition"
          >
            {loading ? 'Loading…' : 'Try a sample paper →'}
          </button>

          {/* Recent sessions */}
          {recentSessions.length > 0 && (
            <div className="mt-8">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-medium text-muted">Recent Reading</h2>
                <button
                  onClick={() => router.push('/history')}
                  className="text-xs text-primary hover:underline"
                >
                  View all
                </button>
              </div>
              <div className="space-y-2">
                {recentSessions.map(session => {
                  const total = session.paper.sections.length;
                  const completed = session.sectionHistories.filter(h => h.passed).length;
                  const progress = (completed / total) * 100;
                  return (
                    <div
                      key={session.id}
                      onClick={() => router.push(`/read?sessionId=${session.id}`)}
                      className="bg-surface rounded-xl border border-border p-4 hover:shadow-sm transition cursor-pointer flex items-center gap-4"
                    >
                      <div className="flex-1 min-w-0">
                        <h3 className="text-sm font-medium truncate">{session.paper.title}</h3>
                        <div className="flex items-center gap-2 mt-1">
                          <div className="flex-1 h-1.5 bg-border rounded-full overflow-hidden max-w-32">
                            <div 
                              className="h-full bg-primary rounded-full"
                              style={{ width: `${progress}%` }}
                            />
                          </div>
                          <span className="text-xs text-muted">{completed}/{total}</span>
                        </div>
                      </div>
                      <span className="text-xs text-muted shrink-0">{formatDate(session.updatedAt)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* How it works */}
          <div className="grid grid-cols-3 gap-4 mt-10">
            {[
              { step: '1', title: 'Read Closely', desc: 'Focus on one page or section at a time.' },
              { step: '2', title: 'Check Understanding', desc: 'Explain the ideas in your own words.' },
              { step: '3', title: 'Reflect', desc: 'Connect the ideas and identify what is still unclear.' },
            ].map((item) => (
              <div key={item.step} className="text-center p-4">
                <div className="w-8 h-8 rounded-full bg-primary-light text-primary text-sm font-bold flex items-center justify-center mx-auto mb-2">
                  {item.step}
                </div>
                <h3 className="text-sm font-semibold mb-1">{item.title}</h3>
                <p className="text-xs text-muted">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ========== Modal ========== */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={closeModal} />
          <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-4xl max-h-[85vh] flex flex-col mx-4 overflow-hidden">
            {/* Modal header */}
            <div className="shrink-0 px-6 py-4 border-b border-border flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold">Add Your Paper</h2>
                <p className="text-xs text-muted mt-0.5">Set up sections on the left, then paste their text on the right.</p>
              </div>
              <button onClick={closeModal} className="p-2 rounded-lg hover:bg-border/50 transition">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Modal body: left-right split */}
            <div className="flex-1 flex overflow-hidden">
              {/* Left panel: structure */}
              <div className="w-72 shrink-0 border-r border-border overflow-y-auto p-5 space-y-5 bg-background/50">
                {/* Paper info */}
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">Paper title</label>
                  <input
                    value={paperTitle}
                    onChange={e => setPaperTitle(e.target.value)}
                    placeholder="Enter the paper title"
                    className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">Authors (optional)</label>
                  <input
                    value={paperAuthors}
                    onChange={e => setPaperAuthors(e.target.value)}
                    placeholder="Alex Smith, Jamie Lee, et al."
                    className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition"
                  />
                </div>

                {/* Section count */}
                <div>
                  <label className="block text-xs font-medium text-muted mb-1.5">Number of sections</label>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => updateSectionCount(sectionCount - 1)}
                      disabled={sectionCount <= 1}
                      className="w-7 h-7 rounded-md border border-border flex items-center justify-center hover:bg-surface disabled:opacity-30 transition text-sm"
                    >
                      −
                    </button>
                    <span className="text-sm font-semibold w-5 text-center">{sectionCount}</span>
                    <button
                      onClick={() => updateSectionCount(sectionCount + 1)}
                      disabled={sectionCount >= 15}
                      className="w-7 h-7 rounded-md border border-border flex items-center justify-center hover:bg-surface disabled:opacity-30 transition text-sm"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Section list */}
                <div>
                  <label className="block text-xs font-medium text-muted mb-1.5">Sections <span className="font-normal text-muted/70">(drag to reorder)</span></label>
                  <div className="space-y-1">
                    {sections.map((s, i) => (
                      <div
                        key={`section-${i}-${s.title}`}
                        draggable
                        onDragStart={() => handleDragStart(i)}
                        onDragOver={(e) => handleDragOver(e, i)}
                        onDrop={() => handleDrop(i)}
                        onDragEnd={handleDragEnd}
                        onClick={() => setActiveSectionIdx(i)}
                        className={`group flex items-center gap-2 px-2 py-2 rounded-lg text-sm cursor-grab active:cursor-grabbing transition select-none ${
                          i === activeSectionIdx
                            ? 'bg-primary text-white shadow-sm'
                            : 'hover:bg-surface'
                        } ${
                          dragIdx !== null && dragOverIdx === i && dragIdx !== i
                            ? 'ring-2 ring-primary/40'
                            : ''
                        } ${
                          dragIdx === i ? 'opacity-40' : 'opacity-100'
                        }`}
                      >
                        {/* Drag handle */}
                        <svg className={`w-3.5 h-3.5 shrink-0 ${i === activeSectionIdx ? 'text-white/50' : 'text-muted/40'}`} fill="currentColor" viewBox="0 0 24 24">
                          <circle cx="9" cy="6" r="1.5" /><circle cx="15" cy="6" r="1.5" />
                          <circle cx="9" cy="12" r="1.5" /><circle cx="15" cy="12" r="1.5" />
                          <circle cx="9" cy="18" r="1.5" /><circle cx="15" cy="18" r="1.5" />
                        </svg>
                        {/* Status dot */}
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          s.content.trim().length >= 20
                            ? i === activeSectionIdx ? 'bg-white' : 'bg-green-400'
                            : i === activeSectionIdx ? 'bg-white/50' : 'bg-border'
                        }`} />
                        <span className="truncate flex-1">{s.title || `Section ${i + 1}`}</span>
                        <span className={`text-xs shrink-0 ${
                          i === activeSectionIdx ? 'text-white/70' : 'text-muted'
                        }`}>
                          {s.content.trim().length > 0 ? `${s.content.trim().length} characters` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right panel: content paste */}
              <div className="flex-1 flex flex-col overflow-hidden p-5">
                {/* Section meta: name + type */}
                <div className="shrink-0 flex items-center gap-3 mb-4">
                  <input
                    value={sections[activeSectionIdx]?.title || ''}
                    onChange={e => updateSection(activeSectionIdx, 'title', e.target.value)}
                    placeholder="Section title"
                    className="flex-1 px-4 py-2 rounded-lg border border-border bg-background text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition"
                  />
                  <select
                    value={sections[activeSectionIdx]?.type || 'literature_review'}
                    onChange={e => updateSection(activeSectionIdx, 'type', e.target.value)}
                    className="px-3 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition"
                  >
                    {SECTION_TYPES.map(t => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>

                {/* Textarea */}
                <div className="flex-1 flex flex-col min-h-0">
                  <textarea
                    value={sections[activeSectionIdx]?.content || ''}
                    onChange={e => updateSection(activeSectionIdx, 'content', e.target.value)}
                    placeholder={`Paste the text for ${sections[activeSectionIdx]?.title || `Section ${activeSectionIdx + 1}`} here…`}
                    className="flex-1 w-full px-4 py-3 rounded-xl border border-border bg-background resize-none text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition"
                  />
                  <div className="shrink-0 flex items-center justify-between mt-2">
                    <span className="text-xs text-muted">
                      {(sections[activeSectionIdx]?.content || '').trim().length} characters
                      {(sections[activeSectionIdx]?.content || '').trim().length > 0 && (sections[activeSectionIdx]?.content || '').trim().length < 20 && ' (at least 20 characters)'}
                    </span>
                    {/* Section navigation */}
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setActiveSectionIdx(Math.max(0, activeSectionIdx - 1))}
                        disabled={activeSectionIdx === 0}
                        className="px-3 py-1 text-xs rounded-lg border border-border hover:bg-background disabled:opacity-30 transition"
                      >
                        ← Previous
                      </button>
                      <span className="text-xs text-muted">{activeSectionIdx + 1} / {sections.length}</span>
                      <button
                        onClick={() => setActiveSectionIdx(Math.min(sections.length - 1, activeSectionIdx + 1))}
                        disabled={activeSectionIdx === sections.length - 1}
                        className="px-3 py-1 text-xs rounded-lg border border-border hover:bg-background disabled:opacity-30 transition"
                      >
                        Next →
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal footer */}
            <div className="shrink-0 px-6 py-4 border-t border-border flex items-center justify-between">
              <button onClick={closeModal} className="px-4 py-2 text-sm text-muted hover:text-foreground transition">
                Cancel
              </button>
              <button
                onClick={startReading}
                disabled={!paperTitle.trim() || !allSectionsFilled}
                className="px-6 py-2.5 rounded-xl bg-primary text-white text-sm font-medium hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed transition"
              >
                Start Reading
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
