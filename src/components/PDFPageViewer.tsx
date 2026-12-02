'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { Annotation, AnnotationType } from '@/lib/annotations';
import { createPDFDocumentOptions } from '@/lib/pdfjs-config';

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

type Tool = 'note' | 'area';

const TOOL_COLORS: Record<Tool, string> = {
  note: 'rgba(251, 146, 60, 0.9)',
  area: 'rgba(168, 85, 247, 0.2)',
};

// Preset color palettes per annotation type
const COLOR_PRESETS: Record<Tool, string[]> = {
  note: [
    'rgba(251, 146, 60, 0.9)',    // orange
    'rgba(250, 204, 21, 0.9)',    // yellow
    'rgba(74, 222, 128, 0.9)',    // green
    'rgba(96, 165, 250, 0.9)',    // blue
    'rgba(251, 113, 133, 0.9)',   // pink
  ],
  area: [
    'rgba(168, 85, 247, 0.2)',    // purple
    'rgba(250, 204, 21, 0.2)',    // yellow
    'rgba(74, 222, 128, 0.2)',    // green
    'rgba(96, 165, 250, 0.2)',    // blue
    'rgba(251, 113, 133, 0.2)',   // pink
  ],
};

interface PDFPageViewerProps {
  pdfData: ArrayBuffer;
  pageNumber: number;
  annotations: Annotation[];
  onAnnotationsChange: (annotations: Annotation[]) => void;
}

export default function PDFPageViewer({
  pdfData,
  pageNumber,
  annotations,
  onAnnotationsChange,
}: PDFPageViewerProps) {
  const [tool, setTool] = useState<Tool>('area');
  const [toolColors, setToolColors] = useState<Record<Tool, string>>({
    note: TOOL_COLORS.note,
    area: TOOL_COLORS.area,
  });
  const [pageWidth, setPageWidth] = useState(0);
  const [pageHeight, setPageHeight] = useState(0);
  const [ready, setReady] = useState(false);
  const [showList, setShowList] = useState(false);
  const [editingNote, setEditingNote] = useState<{ id: string; text: string } | null>(null);

  // Area drawing state
  const [areaRect, setAreaRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const areaStartRef = useRef<{ x: number; y: number } | null>(null);
  const isDrawingArea = useRef(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const pageDivRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  // Load PDF document
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const pdfCopy = new Uint8Array(pdfData).slice();
        const pdf = await pdfjsLib.getDocument(createPDFDocumentOptions(pdfCopy)).promise;
        if (cancelled) return;
        pdfDocRef.current = pdf;
        setReady(true);
      } catch (e) {
        console.error('PDF load error', e);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [pdfData]);

  // Render the page
  useEffect(() => {
    if (!ready || !pdfDocRef.current) return;
    let cancelled = false;

    async function render() {
      const pdf = pdfDocRef.current!;
      const page = await pdf.getPage(pageNumber);
      if (cancelled) return;

      const containerW = containerRef.current?.clientWidth || 700;
      const rawViewport = page.getViewport({ scale: 1 });
      const scale = (containerW - 32) / rawViewport.width;
      const viewport = page.getViewport({ scale });

      setPageWidth(viewport.width);
      setPageHeight(viewport.height);

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d')!;
      // Keep the page's CSS size unchanged, but render extra backing pixels on
      // high-density displays so PDF text and vector graphics stay crisp.
      const outputScale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(viewport.width * outputScale);
      canvas.height = Math.floor(viewport.height * outputScale);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      await page.render({
        canvas,
        canvasContext: ctx,
        viewport,
        transform: outputScale === 1 ? undefined : [outputScale, 0, 0, outputScale, 0, 0],
      }).promise;
      if (cancelled) return;
    }

    render();
    return () => { cancelled = true; };
  }, [ready, pageNumber]);

  // Area drawing: mousedown
  const handleAreaMouseDown = useCallback((e: React.MouseEvent) => {
    if (tool !== 'area') return;
    e.preventDefault();

    const pageDiv = pageDivRef.current;
    if (!pageDiv) return;
    const cRect = pageDiv.getBoundingClientRect();
    const x = e.clientX - cRect.left;
    const y = e.clientY - cRect.top;

    areaStartRef.current = { x, y };
    isDrawingArea.current = true;
    setAreaRect({ x, y, w: 0, h: 0 });
  }, [tool]);

  // Area drawing: mousemove
  const handleAreaMouseMove = useCallback((e: React.MouseEvent) => {
    if (tool !== 'area' || !isDrawingArea.current || !areaStartRef.current) return;

    const pageDiv = pageDivRef.current;
    if (!pageDiv) return;
    const cRect = pageDiv.getBoundingClientRect();
    const cx = Math.max(0, Math.min(e.clientX - cRect.left, pageWidth));
    const cy = Math.max(0, Math.min(e.clientY - cRect.top, pageHeight));
    const sx = areaStartRef.current.x;
    const sy = areaStartRef.current.y;

    setAreaRect({
      x: Math.min(sx, cx),
      y: Math.min(sy, cy),
      w: Math.abs(cx - sx),
      h: Math.abs(cy - sy),
    });
  }, [tool, pageWidth, pageHeight]);

  // Area drawing: mouseup → create annotation
  const handleAreaMouseUp = useCallback(() => {
    if (tool !== 'area' || !isDrawingArea.current || !areaRect) return;

    isDrawingArea.current = false;
    areaStartRef.current = null;

    // Minimum size threshold (10px in either dimension)
    if (areaRect.w < 10 || areaRect.h < 10) {
      setAreaRect(null);
      return;
    }

    const annotation: Annotation = {
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      page: pageNumber,
      type: 'area',
      color: toolColors.area,
      rects: [{
        x: areaRect.x / pageWidth,
        y: areaRect.y / pageHeight,
        w: areaRect.w / pageWidth,
        h: areaRect.h / pageHeight,
      }],
      text: '',
    };

    onAnnotationsChange([...annotations, annotation]);
    setAreaRect(null);
  }, [tool, areaRect, annotations, onAnnotationsChange, pageNumber, pageWidth, pageHeight, toolColors.area]);

  // Global mouseup to cancel area drawing
  useEffect(() => {
    const handler = () => {
      if (isDrawingArea.current) {
        isDrawingArea.current = false;
        areaStartRef.current = null;
        setAreaRect(null);
      }
    };
    window.addEventListener('mouseup', handler);
    return () => window.removeEventListener('mouseup', handler);
  }, []);

  // Handle click → place note
  const handlePageClick = useCallback((e: React.MouseEvent) => {
    if (tool !== 'note') return;

    const pageDiv = pageDivRef.current;
    if (!pageDiv) return;
    const cRect = pageDiv.getBoundingClientRect();

    const x = (e.clientX - cRect.left) / pageWidth;
    const y = (e.clientY - cRect.top) / pageHeight;

    // Create note with a tiny rect at click position
    const noteId = `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const annotation: Annotation = {
      id: noteId,
      page: pageNumber,
      type: 'note',
      color: toolColors.note,
      rects: [{ x: Math.max(0, x - 0.01), y: Math.max(0, y - 0.01), w: 0.02, h: 0.02 }],
      text: '',
      note: '',
    };

    onAnnotationsChange([...annotations, annotation]);
    // Open editor for the new note
    setEditingNote({ id: noteId, text: '' });
  }, [tool, annotations, onAnnotationsChange, pageNumber, pageWidth, pageHeight, toolColors.note]);

  const removeAnnotation = (id: string) => {
    onAnnotationsChange(annotations.filter(a => a.id !== id));
  };

  const saveNoteText = () => {
    if (!editingNote) return;
    onAnnotationsChange(
      annotations.map(a =>
        a.id === editingNote.id ? { ...a, note: editingNote.text } : a
      )
    );
    setEditingNote(null);
  };

  const typeLabels: Record<AnnotationType, string> = {
    highlight: 'Highlight',
    underline: 'Underline',
    note: 'Note',
    area: 'Area highlight',
  };

  const toolLabels: Record<Tool, string> = {
    note: 'Note',
    area: 'Area highlight',
  };

  const toolIcons: Record<Tool, React.ReactNode> = {
    note: (
      <svg className="w-3.5 h-3.5 text-orange-500" fill="currentColor" viewBox="0 0 20 20">
        <path d="M4 4a2 2 0 012-2h8a2 2 0 012 2v12l-6-6H6a2 2 0 01-2-2V4z" />
      </svg>
    ),
    area: (
      <svg className="w-3.5 h-3.5 text-purple-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
        <rect x="3" y="3" width="18" height="18" rx="2" strokeDasharray="4 2" />
      </svg>
    ),
  };

  const activeStyles: Record<Tool, string> = {
    note: 'bg-orange-100 text-orange-800 ring-2 ring-orange-400',
    area: 'bg-purple-100 text-purple-800 ring-2 ring-purple-400',
  };

  const cursorClass = 'cursor-crosshair';

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="shrink-0 flex items-center gap-2 px-4 py-2 bg-surface border-b border-border flex-wrap">
        <span className="text-xs text-muted mr-1">Annotate:</span>
        {(['area', 'note'] as Tool[]).map(t => (
          <button
            key={t}
            onClick={() => setTool(t)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              tool === t ? activeStyles[t] : 'hover:bg-background text-muted'
            }`}
          >
            {toolIcons[t]}
            {toolLabels[t]}
          </button>
        ))}
        {/* Color presets for active annotation tool */}
        <div className="flex items-center gap-1 ml-1 pl-2 border-l border-border/50">
          {COLOR_PRESETS[tool].map((c, i) => (
            <button
              key={i}
              onClick={() => setToolColors(prev => ({ ...prev, [tool]: c }))}
              className={`w-4 h-4 rounded-full border-2 transition-all ${
                toolColors[tool] === c ? 'border-foreground scale-125' : 'border-transparent hover:border-muted'
              }`}
              style={{ backgroundColor: c }}
              title={`Color ${i + 1}`}
            />
          ))}
        </div>
        <div className="flex-1" />
        <button
          onClick={() => setShowList(!showList)}
          className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
            showList ? 'bg-primary/10 text-primary ring-1 ring-primary/30' : 'hover:bg-background text-muted'
          }`}
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
          </svg>
          Annotations {annotations.length > 0 && `(${annotations.length})`}
        </button>
      </div>

      {/* Annotation list panel */}
      {showList && annotations.length > 0 && (
        <div className="shrink-0 max-h-36 overflow-y-auto border-b border-border bg-background/80 px-4 py-2 space-y-1.5">
          {annotations.map(ann => (
            <div key={ann.id} className="flex items-start gap-2 text-xs group">
              <span className={`mt-0.5 w-2.5 h-2.5 rounded-sm shrink-0 ${
                ann.type === 'highlight' ? 'bg-yellow-300' :
                ann.type === 'underline' ? 'bg-blue-400' :
                ann.type === 'area' ? 'bg-purple-400' :
                'bg-orange-400'
              }`} />
              <div className="flex-1 min-w-0">
                <span className="text-muted text-[10px]">{typeLabels[ann.type]}</span>
                {ann.text && (
                  <p className="text-foreground truncate">{ann.text.slice(0, 60)}</p>
                )}
                {ann.note && (
                  <p className="text-primary/70 italic truncate">📝 {ann.note.slice(0, 40)}</p>
                )}
              </div>
              <div className="shrink-0 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
                {ann.type === 'note' && (
                  <button
                    onClick={() => setEditingNote({ id: ann.id, text: ann.note || '' })}
                    className="text-[10px] text-primary hover:underline"
                  >
                    Edit
                  </button>
                )}
                <button
                  onClick={() => removeAnnotation(ann.id)}
                  className="text-[10px] text-red-400 hover:text-red-600"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {showList && annotations.length === 0 && (
        <div className="shrink-0 border-b border-border bg-background/80 px-4 py-3 text-xs text-muted text-center">
          No annotations on this page
        </div>
      )}

      {/* PDF page */}
      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto bg-gray-100 p-4 flex items-start justify-center"
        onMouseUp={handleAreaMouseUp}
        onMouseMove={tool === 'area' ? handleAreaMouseMove : undefined}
      >
        {!ready && (
          <div className="text-muted text-sm">Loading PDF…</div>
        )}
        {ready && (
          <div
            ref={pageDivRef}
            className={`relative bg-white shadow-lg ${cursorClass}`}
            style={{ width: pageWidth, height: pageHeight }}
            onMouseDown={handleAreaMouseDown}
            onClick={handlePageClick}
          >
            <canvas ref={canvasRef} className="block" />
            {/* Annotation overlay */}
            <div
              className="absolute top-0 left-0 pointer-events-none"
              style={{ width: pageWidth, height: pageHeight }}
            >
              {annotations.map(ann =>
                ann.type === 'note' ? (
                  // Note: render as sticky note icon
                  <div
                    key={ann.id}
                    className="absolute pointer-events-auto cursor-pointer group"
                    style={{
                      left: ann.rects[0].x * pageWidth - 8,
                      top: ann.rects[0].y * pageHeight - 20,
                    }}
                    title={ann.note || 'Click to edit note'}
                  >
                    <div className="relative">
                      <svg className="w-5 h-5 text-orange-400 drop-shadow-sm" fill="currentColor" viewBox="0 0 20 20">
                        <path d="M4 4a2 2 0 012-2h8a2 2 0 012 2v12l-6-6H6a2 2 0 01-2-2V4z" />
                      </svg>
                      {/* Tooltip on hover */}
                      {ann.note && (
                        <div className="absolute left-6 top-0 hidden group-hover:block bg-yellow-50 border border-yellow-200 rounded-lg px-3 py-2 text-xs text-foreground max-w-48 shadow-md z-10">
                          {ann.note}
                        </div>
                      )}
                      {/* Actions on hover */}
                      <div className="absolute -top-4 left-5 hidden group-hover:flex items-center gap-1 bg-white border border-border rounded-full px-1.5 py-0.5 shadow-sm z-10">
                        <button
                          onClick={(e) => { e.stopPropagation(); setEditingNote({ id: ann.id, text: ann.note || '' }); }}
                          className="text-[9px] text-primary hover:underline"
                        >
                          Edit
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); removeAnnotation(ann.id); }}
                          className="text-[9px] text-red-400 hover:text-red-600"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  // Keep rendering legacy text highlights/underlines alongside area highlights.
                  ann.rects.map((r, ri) => (
                    <div
                      key={`${ann.id}-${ri}`}
                      className="absolute pointer-events-auto cursor-pointer group"
                      style={{
                        left: r.x * pageWidth,
                        top: r.y * pageHeight,
                        width: r.w * pageWidth,
                        height: r.h * pageHeight,
                        backgroundColor: ann.type === 'underline' ? 'transparent' : ann.color,
                        borderBottom: ann.type === 'underline' ? `2px solid ${ann.color}` : 'none',
                      }}
                      title={ann.text ? ann.text.slice(0, 60) : typeLabels[ann.type]}
                    >
                      <button
                        onClick={(e) => { e.stopPropagation(); removeAnnotation(ann.id); }}
                        className="absolute -top-5 left-0 hidden group-hover:block bg-white border border-border rounded-full w-4 h-4 text-[8px] leading-none flex items-center justify-center shadow-sm hover:bg-red-50 hover:text-red-500"
                      >
                        ×
                      </button>
                    </div>
                  ))
                )
              )}

              {/* Area drawing preview */}
              {areaRect && areaRect.w > 0 && areaRect.h > 0 && (
                <div
                  className="absolute pointer-events-none"
                  style={{
                    left: areaRect.x,
                    top: areaRect.y,
                    width: areaRect.w,
                    height: areaRect.h,
                    backgroundColor: toolColors.area,
                  }}
                />
              )}
            </div>
          </div>
        )}
      </div>

      {/* Note editing popup */}
      {editingNote && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30">
          <div className="bg-yellow-50 rounded-2xl shadow-xl w-full max-w-sm mx-4 p-5 border border-yellow-200">
            <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
              <svg className="w-4 h-4 text-orange-400" fill="currentColor" viewBox="0 0 20 20">
                <path d="M4 4a2 2 0 012-2h8a2 2 0 012 2v12l-6-6H6a2 2 0 01-2-2V4z" />
              </svg>
              Edit Note
            </h3>
            <textarea
              value={editingNote.text}
              onChange={e => setEditingNote({ ...editingNote, text: e.target.value })}
              placeholder="Write your thoughts…"
              className="w-full h-32 px-3 py-2 rounded-lg border border-yellow-300 bg-white text-sm leading-relaxed resize-none focus:outline-none focus:ring-2 focus:ring-orange-300"
              autoFocus
            />
            <div className="flex items-center justify-end gap-2 mt-3">
              <button
                onClick={() => setEditingNote(null)}
                className="px-4 py-1.5 text-xs text-muted hover:text-foreground transition"
              >
                Cancel
              </button>
              <button
                onClick={saveNoteText}
                className="px-4 py-1.5 rounded-lg bg-orange-400 text-white text-xs font-medium hover:bg-orange-500 transition"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
