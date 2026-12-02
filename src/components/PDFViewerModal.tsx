'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { createPDFDocumentOptions } from '@/lib/pdfjs-config';

// Set worker for client-side PDF.js
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

type SectionType = 'abstract' | 'introduction' | 'literature_review' | 'method' | 'finding' | 'conclusion';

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

/**
 * Clean selected text from PDF artifacts:
 * - Page numbers (standalone numbers, "Page X", "- X -")
 * - Short header/footer lines
 * - Excessive blank lines
 */
function cleanSelectedText(text: string): string {
  const lines = text.split('\n');
  const cleaned = lines.filter(line => {
    const trimmed = line.trim();
    if (trimmed.length === 0) return true; // keep for now, collapse later
    // Remove standalone page numbers: "1", "12", "- 5 -"
    if (/^[-\s]*\d{1,4}[-\s]*$/.test(trimmed)) return false;
    // Remove "Page X" style
    if (/^(page|p\.?)\s*\d+$/i.test(trimmed)) return false;
    // Remove very short lines that are likely markers (< 4 chars, all digits/punctuation)
    if (trimmed.length < 4 && /^[\d\s\W]+$/.test(trimmed)) return false;
    // Remove "Vol. X", "No. X", "ISSN..." style metadata
    if (/^(vol|no|issn|doi)\b/i.test(trimmed) && trimmed.length < 30) return false;
    return true;
  });

  // Collapse multiple blank lines into one
  return cleaned
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

interface PDFViewerModalProps {
  file: File;
  onClose: () => void;
  onStartReading: (title: string, authors: string, sections: SectionDraft[]) => void;
}

export default function PDFViewerModal({ file, onClose, onStartReading }: PDFViewerModalProps) {
  const [pdfTitle, setPdfTitle] = useState(file.name.replace(/\.pdf$/i, ''));
  const [pdfAuthors, setPdfAuthors] = useState('');
  const [sections, setSections] = useState<SectionDraft[]>([]);
  const [activeSectionIdx, setActiveSectionIdx] = useState(0);
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [renderError, setRenderError] = useState('');
  const [selectionToast, setSelectionToast] = useState('');

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  const textLayerRefs = useRef<(HTMLDivElement | null)[]>([]);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load and render PDF
  useEffect(() => {
    let cancelled = false;

    async function loadPDF() {
      try {
        const arrayBuffer = await file.arrayBuffer();
        const uint8Array = new Uint8Array(arrayBuffer);

        const loadingTask = pdfjsLib.getDocument(createPDFDocumentOptions(uint8Array));
        const pdf = await loadingTask.promise;

        if (cancelled) return;
        pdfDocRef.current = pdf;
        setLoading(false);

        // Render each page
        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          if (cancelled) return;

          const page = await pdf.getPage(pageNum);
          const scale = 1.2;
          const viewport = page.getViewport({ scale });

          // Render canvas
          const canvas = canvasRefs.current[pageNum - 1];
          if (!canvas) continue;

          const context = canvas.getContext('2d');
          if (!context) continue;

          canvas.height = viewport.height;
          canvas.width = viewport.width;

          await page.render({
            canvas,
            canvasContext: context,
            viewport: viewport,
          }).promise;

          // Render text layer — sorted by reading order (top-to-bottom, left-to-right)
          const textLayerDiv = textLayerRefs.current[pageNum - 1];
          if (!textLayerDiv) continue;

          const textContent = await page.getTextContent();

          // Clear previous text layer
          textLayerDiv.innerHTML = '';
          textLayerDiv.style.width = `${viewport.width}px`;
          textLayerDiv.style.height = `${viewport.height}px`;

          // Collect text items with viewport positions
          const textItems: { str: string; x: number; y: number; height: number; width: number }[] = [];
          for (const item of textContent.items) {
            if (!('str' in item) || !item.str) continue;
            const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
            const height = Math.abs(item.transform[3]) * scale || (item.height || 1) * scale;
            const width = item.width ? item.width * scale : 0;
            textItems.push({
              str: item.str,
              x: tx[4],
              y: tx[5], // viewport coords: top-to-bottom
              height,
              width,
            });
          }

          // Sort by reading order: Y ascending (top first), then X ascending (left first)
          // Items on the same line (Y within height threshold) are grouped by X
          const lineThreshold = 3;
          const sorted = [...textItems].sort((a, b) => {
            const yDiff = a.y - b.y;
            if (Math.abs(yDiff) > lineThreshold) return yDiff;
            return a.x - b.x;
          });

          // Render sorted text items
          for (const item of sorted) {
            const span = document.createElement('span');
            span.textContent = item.str;
            span.style.position = 'absolute';
            span.style.left = `${item.x}px`;
            span.style.top = `${item.y - item.height}px`;
            span.style.fontSize = `${item.height}px`;
            span.style.fontFamily = 'sans-serif';
            span.style.color = 'transparent';
            span.style.whiteSpace = 'pre';
            span.style.userSelect = 'text';
            span.style.cursor = 'text';
            if (item.width > 0) {
              span.style.width = `${item.width}px`;
              span.style.display = 'inline-block';
            }
            textLayerDiv.appendChild(span);
          }
        }
      } catch (error) {
        console.error('PDF render error:', error);
        if (!cancelled) {
          setRenderError('Could not display this PDF. Please try again.');
          setLoading(false);
        }
      }
    }

    loadPDF();
    return () => { cancelled = true; };
  }, [file]);

  // Handle text selection — clean & append to active section
  const handleSelectionEnd = useCallback(() => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;

    const rawText = selection.toString().trim();
    if (rawText.length < 5) return;

    // Clean the selected text (remove page numbers, footnotes, etc.)
    const cleaned = cleanSelectedText(rawText);
    if (cleaned.length < 5) return;

    // Append to active section
    setSections(prev => {
      const copy = [...prev];
      if (!copy[activeSectionIdx]) return prev;

      const existing = copy[activeSectionIdx].content;
      const separator = existing ? '\n\n' : '';
      copy[activeSectionIdx] = {
        ...copy[activeSectionIdx],
        content: existing + separator + cleaned,
      };
      return copy;
    });

    // Show toast feedback
    const sectionName = sections[activeSectionIdx]?.title || 'Current section';
    setSelectionToast(`Added to ${sectionName}`);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setSelectionToast(''), 2000);

    // Clear selection
    selection.removeAllRanges();
  }, [activeSectionIdx, sections]);

  useEffect(() => {
    document.addEventListener('mouseup', handleSelectionEnd);
    return () => document.removeEventListener('mouseup', handleSelectionEnd);
  }, [handleSelectionEnd]);

  // Section management
  const addSection = () => {
    const newIdx = sections.length;
    setSections(prev => [...prev, {
      title: `Section ${prev.length + 1}`,
      type: 'literature_review',
      content: '',
    }]);
    setActiveSectionIdx(newIdx);
  };

  const removeSection = (idx: number) => {
    setSections(prev => {
      const copy = prev.filter((_, i) => i !== idx);
      return copy;
    });
    setActiveSectionIdx(prev => {
      if (prev >= sections.length - 1) return Math.max(0, sections.length - 2);
      if (prev > idx) return prev - 1;
      return prev;
    });
    if (expandedIdx === idx) setExpandedIdx(null);
    else if (expandedIdx !== null && expandedIdx > idx) setExpandedIdx(expandedIdx - 1);
  };

  const updateSection = (idx: number, field: keyof SectionDraft, value: string) => {
    setSections(prev => prev.map((s, i) => i === idx ? { ...s, [field]: value } : s));
  };

  const clearSectionContent = (idx: number) => {
    setSections(prev => prev.map((s, i) => i === idx ? { ...s, content: '' } : s));
  };

  const canStart = sections.length >= 2 && sections.every(s => s.content.trim().length >= 20 && s.title.trim());

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-surface rounded-2xl shadow-2xl w-full max-w-6xl max-h-[90vh] flex flex-col mx-4 overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-6 py-3 border-b border-border flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Select Sections from Your PDF</h2>
            <p className="text-xs text-muted mt-0.5">Select text in the PDF to add it to the current section. You can select more than once.</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-border/50 transition">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left panel: sections */}
          <div className="w-80 shrink-0 border-r border-border overflow-y-auto p-4 space-y-3 bg-background/50">
            {/* Paper info */}
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Paper title</label>
              <input
                value={pdfTitle}
                onChange={e => setPdfTitle(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-border bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Authors (optional)</label>
              <input
                value={pdfAuthors}
                onChange={e => setPdfAuthors(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-border bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>

            {/* Section list */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-medium text-muted">Sections</label>
                <button onClick={addSection} className="text-xs text-primary hover:underline">+ Add Section</button>
              </div>
              <div className="space-y-2">
                {sections.map((s, i) => {
                  const isActive = i === activeSectionIdx;
                  const isExpanded = expandedIdx === i;
                  const charCount = s.content.trim().length;
                  return (
                    <div
                      key={i}
                      className={`rounded-lg border transition ${
                        isActive
                          ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                          : 'border-border hover:bg-surface'
                      }`}
                    >
                      {/* Row 1: title + type + actions */}
                      <div className="flex items-center gap-1.5 p-2.5 pb-1.5">
                        {/* Active indicator + select */}
                        <button
                          onClick={() => { setActiveSectionIdx(i); }}
                          className="flex items-center gap-1.5 flex-1 min-w-0"
                        >
                          <span className={`w-2 h-2 rounded-full shrink-0 ${
                            charCount >= 20 ? 'bg-green-400' : charCount > 0 ? 'bg-amber-400' : 'bg-border'
                          }`} />
                          <span className="text-sm font-medium truncate">{s.title || `Section ${i + 1}`}</span>
                          <span className="text-[10px] text-muted shrink-0">{charCount} characters</span>
                        </button>
                        <select
                          value={s.type}
                          onChange={e => updateSection(i, 'type', e.target.value)}
                          className="px-1.5 py-0.5 rounded border border-border bg-background text-[11px] focus:outline-none shrink-0"
                        >
                          {SECTION_TYPES.map(t => (
                            <option key={t.value} value={t.value}>{t.label}</option>
                          ))}
                        </select>
                        <button
                          onClick={() => removeSection(i)}
                          className="p-1 rounded hover:bg-red-50 text-muted hover:text-red-500 transition shrink-0"
                        >
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      </div>

                      {/* Row 2: title edit + expand toggle */}
                      <div className="px-2.5 pb-1.5 flex items-center gap-2">
                        <input
                          value={s.title}
                          onChange={e => updateSection(i, 'title', e.target.value)}
                          onClick={() => setActiveSectionIdx(i)}
                          placeholder="Section title"
                          className="flex-1 px-2 py-0.5 rounded border border-border bg-background text-xs focus:outline-none focus:ring-1 focus:ring-primary/30"
                        />
                        <button
                          onClick={() => {
                            setExpandedIdx(isExpanded ? null : i);
                            setActiveSectionIdx(i);
                          }}
                          className="text-[10px] text-primary hover:underline shrink-0 px-1"
                        >
                          {isExpanded ? 'Collapse' : 'Edit text'}
                        </button>
                      </div>

                      {/* Row 3: preview or expanded editor */}
                      {isExpanded ? (
                        <div className="px-2.5 pb-2.5">
                          <textarea
                            value={s.content}
                            onChange={e => updateSection(i, 'content', e.target.value)}
                            placeholder="Select text from the PDF on the right, or edit it here…"
                            className="w-full h-48 px-3 py-2 rounded-lg border border-border bg-background text-xs leading-relaxed resize-y focus:outline-none focus:ring-1 focus:ring-primary/30"
                            autoFocus
                          />
                          <div className="flex items-center justify-between mt-1">
                            <span className="text-[10px] text-muted">{s.content.length} characters</span>
                            {s.content && (
                              <button
                                onClick={() => clearSectionContent(i)}
                                className="text-[10px] text-red-400 hover:text-red-600"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div
                          className="px-2.5 pb-2 cursor-pointer"
                          onClick={() => { setActiveSectionIdx(i); setExpandedIdx(i); }}
                        >
                          <div className="text-[11px] text-muted line-clamp-2 min-h-[1.5rem] bg-background/60 rounded px-2 py-1">
                            {charCount > 0 ? (
                              <span className="text-foreground/70">{s.content.trim().slice(0, 80)}{charCount > 80 ? '…' : ''}</span>
                            ) : (
                              <span className="italic text-muted/60">Click to expand and edit</span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                {sections.length === 0 && (
                  <p className="text-xs text-muted text-center py-4">Click “+ Add Section” to begin</p>
                )}
              </div>
            </div>
          </div>

          {/* Right panel: PDF viewer */}
          <div
            ref={containerRef}
            className="flex-1 overflow-y-auto bg-gray-100 relative"
            onMouseUp={handleSelectionEnd}
          >
            {loading && (
              <div className="flex items-center justify-center h-full">
                <div className="text-muted">Loading PDF…</div>
              </div>
            )}
            {renderError && (
              <div className="flex items-center justify-center h-full">
                <div className="text-red-500">{renderError}</div>
              </div>
            )}
            {!loading && !renderError && pdfDocRef.current && (
              <div className="p-4 space-y-4">
                {Array.from({ length: pdfDocRef.current.numPages }, (_, i) => (
                  <div key={i} className="relative bg-white shadow-md mx-auto" style={{ maxWidth: 'fit-content' }}>
                    <canvas
                      ref={el => { canvasRefs.current[i] = el; }}
                      className="block"
                    />
                    <div
                      ref={el => { textLayerRefs.current[i] = el; }}
                      className="absolute top-0 left-0 overflow-hidden"
                      style={{ lineHeight: 1 }}
                    />
                  </div>
                ))}
              </div>
            )}

            {/* Selection toast */}
            {selectionToast && (
              <div className="sticky bottom-4 left-1/2 -translate-x-1/2 w-fit mx-auto bg-green-600 text-white text-sm px-4 py-2 rounded-xl shadow-lg z-50">
                {selectionToast}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="shrink-0 px-6 py-3 border-t border-border flex items-center justify-between">
          <div className="text-xs text-muted">
            {sections.filter(s => s.content.trim().length >= 20).length}/{sections.length} sections ready
          </div>
          <div className="flex items-center gap-3">
            <button onClick={onClose} className="px-4 py-2 text-sm text-muted hover:text-foreground transition">
              Cancel
            </button>
            <button
              onClick={() => onStartReading(pdfTitle, pdfAuthors, sections)}
              disabled={!canStart}
              className="px-6 py-2.5 rounded-xl bg-primary text-white text-sm font-medium hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              Start Reading
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
