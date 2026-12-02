export interface PaperSection {
  id: number;
  title: string;
  type: 'abstract' | 'introduction' | 'literature_review' | 'method' | 'finding' | 'conclusion';
  content: string;
  wordCount: number;
}

export interface Paper {
  id: string;
  title: string;
  authors: string;
  abstract: string;
  sections: PaperSection[];
  isPdf?: boolean;       // true = PDF mode (render original pages)
  pdfId?: string;        // IndexedDB key for the PDF blob
  pageCount?: number;    // number of PDF pages
}

export interface Question {
  id: number;
  question: string;
  hint?: string;
}

export interface EvaluationResult {
  passed: boolean;
  score: number;
  feedback: string;
  details: { questionId: number; correct: boolean; comment: string }[];
}

export type ReadingPhase = 'reading' | 'quiz' | 'reflection' | 'complete';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}
