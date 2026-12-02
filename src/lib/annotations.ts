/**
 * Annotation persistence for PDF reading mode.
 * Stored per-PDF in localStorage, keyed by pdfId.
 */

export type AnnotationType = 'highlight' | 'underline' | 'note' | 'area';

export interface Annotation {
  id: string;
  page: number;
  type: AnnotationType;
  color: string;
  rects: { x: number; y: number; w: number; h: number }[];
  text: string;
  note?: string;  // For 'note' type: the sticky note content
}

export interface PageAnnotations {
  [page: number]: Annotation[];
}

const PREFIX = 'focusread-annotations-';

export function getAnnotations(pdfId: string): PageAnnotations {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(PREFIX + pdfId);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveAnnotations(pdfId: string, annotations: PageAnnotations): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(PREFIX + pdfId, JSON.stringify(annotations));
}

export function addAnnotation(pdfId: string, annotation: Annotation): PageAnnotations {
  const all = getAnnotations(pdfId);
  if (!all[annotation.page]) all[annotation.page] = [];
  all[annotation.page].push(annotation);
  saveAnnotations(pdfId, all);
  return all;
}

export function removeAnnotation(pdfId: string, page: number, annotationId: string): PageAnnotations {
  const all = getAnnotations(pdfId);
  if (all[page]) {
    all[page] = all[page].filter(a => a.id !== annotationId);
    saveAnnotations(pdfId, all);
  }
  return all;
}
