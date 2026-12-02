'use client';

import { apiFetch } from '@/lib/api-settings';
import { useState, useEffect, useRef, useCallback, useMemo, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Paper, Question, ChatMessage, ReadingPhase } from '@/lib/types';
import { createSession, getSession, updateSession, updateSectionHistory, QACard, ReviewLaterItem } from '@/lib/storage';
import ReadingRecord from '@/components/ReadingRecord';
import PDFPageViewer from '@/components/PDFPageViewer';
import { getPDF } from '@/lib/pdf-storage';
import { Annotation, PageAnnotations, getAnnotations, saveAnnotations } from '@/lib/annotations';
import * as pdfjsLib from 'pdfjs-dist';
import { createPDFDocumentOptions } from '@/lib/pdfjs-config';

type QuizMode = 'asking' | 'passed';

function ReadPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [paper, setPaper] = useState<Paper | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [currentSection, setCurrentSection] = useState(0);
  const [phase, setPhase] = useState<ReadingPhase>('reading');

  // Quiz state
  const [quizQuestions, setQuizQuestions] = useState<Question[]>([]);
  const [quizIdx, setQuizIdx] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [quizMode, setQuizMode] = useState<QuizMode>('asking');
  const [consecutiveWrongs, setConsecutiveWrongs] = useState(0);
  const [lastAnswer, setLastAnswer] = useState('');
  // Every discussed question becomes a Q&A card; saved ones return in reflection
  const [qaCards, setQaCards] = useState<QACard[]>([]);

  // Chat state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [freeQAMessages, setFreeQAMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [reflectionTurns, setReflectionTurns] = useState(0);

  // PDF mode state
  const [pdfData, setPdfData] = useState<ArrayBuffer | null>(null);
  const [allAnnotations, setAllAnnotations] = useState<PageAnnotations>({});

  const chatEndRef = useRef<HTMLDivElement>(null);
  const initDoneRef = useRef(false);

  // Initialize: either resume existing session or start new one
  useEffect(() => {
    // Guard against React Strict Mode double-invoking this effect
    if (initDoneRef.current) return;

    const resumeId = searchParams.get('sessionId');
    
    if (resumeId) {
      // Resume existing session
      const session = getSession(resumeId);
      if (!session) {
        router.replace('/history');
        return;
      }
      initDoneRef.current = true;
      setSessionId(session.id);
      setPaper(session.paper);
      setCurrentSection(session.currentSection);
      setPhase(session.phase);
      setQaCards(session.qaCards || []);
      // Restore chat for current section
      const history = session.sectionHistories[session.currentSection];
      if (history) {
        const allMsgs: ChatMessage[] = [
          ...history.quizMessages,
          ...history.freeQAMessages,
        ];
        setChatMessages(allMsgs);
        setFreeQAMessages(history.freeQAMessages);
        setCorrectCount(history.correctCount);
        setQuizQuestions(history.quizQuestions || []);
        setQuizIdx(history.quizIdx || 0);
        setConsecutiveWrongs(history.consecutiveWrongs || 0);
        setLastAnswer(history.lastAnswer || '');
        if (history.passed) {
          setQuizMode('passed');
        }
      }
      if (session.phase === 'reflection' || session.phase === 'complete') {
        setChatMessages(session.reflectionMessages);
      }
    } else {
      // Start new session from sessionStorage
      const stored = sessionStorage.getItem('focusread-paper');
      if (!stored) { router.replace('/'); return; }
      initDoneRef.current = true;
      const paperData = JSON.parse(stored);
      setPaper(paperData);
      const newSession = createSession(paperData);
      setSessionId(newSession.id);
      sessionStorage.removeItem('focusread-paper');
    }
  }, [router, searchParams]);

  // Load PDF data from IndexedDB when paper is set and isPdf
  useEffect(() => {
    if (!paper?.isPdf || !paper?.pdfId) return;
    let cancelled = false;
    getPDF(paper.pdfId).then(data => {
      if (cancelled || !data) return;
      // Convert Uint8Array to ArrayBuffer for PDFPageViewer
      const buf = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
      if (!cancelled) setPdfData(buf);
    });
    // Load annotations
    setAllAnnotations(getAnnotations(paper.pdfId));
    return () => { cancelled = true; };
  }, [paper]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  // Auto-save: save session progress whenever key state changes
  useEffect(() => {
    if (!sessionId || !paper) return;
    updateSession(sessionId, {
      currentSection,
      phase,
      lastReadTitle: paper.sections[currentSection]?.title || '',
    });
  }, [sessionId, paper, currentSection, phase]);

  // Auto-save: save chat messages for current section
  useEffect(() => {
    if (!sessionId) return;
    const quizOnly = chatMessages.filter(m => 
      !freeQAMessages.some(fm => fm === m)
    );
    updateSectionHistory(sessionId, currentSection, {
      quizMessages: quizOnly,
      freeQAMessages,
      correctCount,
      passed: quizMode === 'passed',
      quizQuestions,
      quizIdx,
      consecutiveWrongs,
      lastAnswer,
    });
  }, [sessionId, currentSection, chatMessages, freeQAMessages, correctCount, quizMode, quizQuestions, quizIdx, consecutiveWrongs, lastAnswer]);

  // Auto-save: Q&A cards
  useEffect(() => {
    if (!sessionId) return;
    updateSession(sessionId, { qaCards });
  }, [sessionId, qaCards]);

  // Auto-save: reflection messages
  useEffect(() => {
    if (!sessionId || phase !== 'reflection') return;
    updateSession(sessionId, { reflectionMessages: chatMessages });
  }, [sessionId, phase, chatMessages]);

  // Annotation handler for PDF mode
  const handleAnnotationsChange = useCallback((newAnnotations: Annotation[]) => {
    setAllAnnotations(prev => {
      const updated = { ...prev, [currentSection]: newAnnotations };
      if (paper?.pdfId) saveAnnotations(paper.pdfId, updated);
      return updated;
    });
  }, [currentSection, paper]);

  const section = paper?.sections[currentSection];
  const totalSections = paper?.sections.length || 0;
  const doneSections = (phase === 'reflection' || phase === 'complete') ? totalSections : currentSection;
  const progress = totalSections > 0 ? (doneSections / totalSections) * 100 : 0;

  // Questions the reader saved for later; the reflection brings them back
  const reviewLater: ReviewLaterItem[] = useMemo(() => qaCards
    .filter(c => c.status === 'saved')
    .map(c => ({ sectionTitle: c.sectionTitle, question: c.question })), [qaCards]);

  // Create or update the Q&A card for one question on the current page
  const updateCard = useCallback((qIdx: number, question: string, change: (card: QACard) => QACard) => {
    if (!section) return;
    const id = `${currentSection}-${qIdx}`;
    setQaCards(prev => {
      const existing = prev.find(c => c.id === id);
      const base: QACard = existing || {
        id, sectionIndex: currentSection, sectionTitle: section.title, question,
        answers: [], feedback: '', status: 'open', hintsUsed: 0,
      };
      const next = change(base);
      return existing ? prev.map(c => (c.id === id ? next : c)) : [...prev, next];
    });
  }, [section, currentSection]);

  // Wrap up the discussion for this page: a short recap, then the reader
  // can ask follow-ups or move on. There is no score threshold to clear.
  const finishDiscussion = useCallback((lead: ChatMessage[], sectionData: typeof section) => {
    setQuizMode('passed');
    setChatMessages(prev => [
      ...prev,
      ...lead,
      { role: 'assistant', content: 'Putting together the key ideas…' },
    ]);
    apiFetch('/api/section-summary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sectionTitle: sectionData!.title, sectionContent: sectionData!.content }),
    })
      .then(r => r.json())
      .then(data => {
        const summary = data.content || 'That wraps up this page. Ask a follow-up or continue whenever you are ready.';
        setChatMessages(prev => {
          const msgs = [...prev];
          msgs[msgs.length - 1] = { role: 'assistant', content: summary };
          return msgs;
        });
      })
      .catch(() => {
        setChatMessages(prev => {
          const msgs = [...prev];
          msgs[msgs.length - 1] = { role: 'assistant', content: 'That wraps up this page. Ask a follow-up or continue whenever you are ready.' };
          return msgs;
        });
      });
  }, []);

  // Helper: move to the next question, or wrap up when none are left
  const advanceDiscussion = useCallback((lead: ChatMessage[], currentQuizIdx: number, questions: Question[], sectionData: typeof section) => {
    const nextIdx = currentQuizIdx + 1;
    const nextQ = questions[nextIdx];
    setConsecutiveWrongs(0);
    setLastAnswer('');
    if (nextQ) {
      setQuizIdx(nextIdx);
      setChatMessages(prev => [...prev, ...lead, { role: 'assistant', content: nextQ.question }]);
    } else {
      finishDiscussion(lead, sectionData);
    }
  }, [finishDiscussion]);

  // Reader sets a question aside; it comes back during reflection
  const saveForLater = useCallback(() => {
    if (!section) return;
    const q = quizQuestions[quizIdx];
    if (q) {
      updateCard(quizIdx, q.question, card => ({ ...card, status: 'saved' }));
    }
    advanceDiscussion(
      [{ role: 'assistant', content: 'Saved for later. We will come back to it when you reflect on the whole paper.' }],
      quizIdx, quizQuestions, section,
    );
  }, [section, quizIdx, quizQuestions, advanceDiscussion, updateCard]);

  // Reader asks for a nudge: points to the passage without giving the answer
  const requestHint = useCallback(async () => {
    if (!section || aiBusy) return;
    const q = quizQuestions[quizIdx];
    if (!q) return;
    setAiBusy(true);
    try {
      const res = await apiFetch('/api/hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sectionTitle: section.title, sectionContent: section.content, question: q.question, previousAnswer: lastAnswer || undefined }),
      });
      const data = await res.json();
      if (!res.ok || typeof data.hint !== 'string' || !data.hint.trim()) {
        throw new Error(data.error || `Hint request failed (${res.status})`);
      }
      setChatMessages(prev => [...prev, { role: 'assistant', content: `Hint: ${data.hint.trim()}` }]);
      updateCard(quizIdx, q.question, card => ({ ...card, hintsUsed: card.hintsUsed + 1 }));
    } catch (err) {
      setChatMessages(prev => [...prev, { role: 'assistant', content: `Could not get a hint: ${err instanceof Error ? err.message : 'Network request failed'}.` }]);
    } finally {
      setAiBusy(false);
    }
  }, [section, aiBusy, quizQuestions, quizIdx, lastAnswer, updateCard]);

  // ========== Quiz flow ==========

  const startQuiz = useCallback(async () => {
    if (!section) return;
    setPhase('quiz');
    setAiBusy(true);
    setCorrectCount(0);
    setQuizIdx(0);
    setQuizMode('asking');
    setConsecutiveWrongs(0);
    setLastAnswer('');
    setFreeQAMessages([]);
    setChatMessages([]);

    try {
      // Existing reading sessions may still contain text extracted before CJK
      // font maps were enabled. Re-extract the current PDF page just in time so
      // the AI always receives the same Chinese content the reader can see.
      let sectionForAnalysis = section;
      if (paper?.isPdf && pdfData) {
        const pdfCopy = new Uint8Array(pdfData.slice(0));
        const loadingTask = pdfjsLib.getDocument(createPDFDocumentOptions(pdfCopy));
        const pdf = await loadingTask.promise;
        try {
          const page = await pdf.getPage(currentSection + 1);
          const textContent = await page.getTextContent();
          const freshContent = textContent.items
            .filter((item): item is typeof item & { str: string } => 'str' in item && Boolean(item.str))
            .map(item => item.str)
            .join(' ')
            .trim();

          if (!freshContent) {
            throw new Error('No readable text was found on this page');
          }

          sectionForAnalysis = {
            ...section,
            content: freshContent,
            wordCount: freshContent.split(/\s+/).length,
          };

          if (freshContent !== section.content) {
            const updatedSections = paper.sections.map((item, index) =>
              index === currentSection ? sectionForAnalysis : item
            );
            const updatedPaper = { ...paper, sections: updatedSections };
            setPaper(updatedPaper);
            if (sessionId) updateSession(sessionId, { paper: updatedPaper });
          }
        } finally {
          await loadingTask.destroy();
        }
      }

      const res = await apiFetch('/api/check-and-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sectionTitle: sectionForAnalysis.title,
          sectionContent: sectionForAnalysis.content,
          sectionType: sectionForAnalysis.type,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || `AI request failed (${res.status})`);
      }

      if (typeof data.needsQuiz !== 'boolean') {
        throw new Error('The AI did not return a usable analysis');
      }

      if (!data.needsQuiz) {
        // LLM says this page doesn't need quiz — auto-skip
        const reason = data.skipReason || 'This page does not need a comprehension check';
        setChatMessages([{ role: 'assistant', content: `${reason}. You can continue.` }]);
        setQuizMode('passed');
        return;
      }

      const qs: Question[] = data.questions || [];
      if (qs.length === 0) {
        throw new Error('The AI did not return any discussion questions');
      }
      setQuizQuestions(qs);
      setChatMessages([{ role: 'assistant', content: qs[0].question }]);
    } catch (error) {
      console.error('[startQuiz] 分析失败:', error);
      const detail = error instanceof Error ? error.message : 'Unknown error';
      setChatMessages([{ role: 'assistant', content: `Could not analyze this page: ${detail}. Select “Ready to Discuss” to retry.` }]);
      setPhase('reading');
    } finally {
      setAiBusy(false);
    }
  }, [section, paper, pdfData, currentSection, sessionId]);

  // Answer evaluation with natural conversational flow
  const submitQuizAnswer = useCallback(async () => {
    const answer = chatInput.trim();
    if (!answer || aiBusy || !section) return;
    setChatInput('');
    setChatMessages(prev => [...prev, { role: 'user', content: answer }]);
    setAiBusy(true);

    const questionText = quizQuestions[quizIdx]?.question || [...chatMessages]
      .reverse()
      .find(message =>
        message.role === 'assistant' &&
        !message.content.startsWith('Something went wrong: ') &&
        !message.content.startsWith('Could not analyze this page: ')
      )?.content;

    if (!questionText) {
      setChatMessages(prev => [...prev, {
        role: 'assistant',
        content: 'This discussion could not be restored. Reopen the reading session and select “Ready to Discuss”.',
      }]);
      setPhase('reading');
      setAiBusy(false);
      return;
    }

    const prevAns = consecutiveWrongs > 0 ? lastAnswer : undefined;
    try {
      const res = await apiFetch('/api/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sectionTitle: section.title, sectionContent: section.content, question: questionText, answer, previousAnswer: prevAns }),
      });
      const result = await res.json();

      if (!res.ok) {
        throw new Error(result.error || `AI feedback request failed (${res.status})`);
      }
      if (typeof result.move_on !== 'boolean' || typeof result.response !== 'string' || !result.response.trim()) {
        throw new Error('The AI did not return usable feedback');
      }

      setLastAnswer(answer);
      const feedback: string = result.response.trim();
      updateCard(quizIdx, questionText, card => ({
        ...card,
        answers: [...card.answers, answer],
        feedback,
        status: result.move_on ? 'explained' : card.status,
      }));

      if (result.move_on) {
        // Idea is in place — move to the next question
        setCorrectCount(prev => prev + 1);
        advanceDiscussion([{ role: 'assistant', content: feedback }], quizIdx, quizQuestions, section);
      } else {
        // Needs more thought — stay on same question
        const newWrongs = consecutiveWrongs + 1;
        setConsecutiveWrongs(newWrongs);
        setChatMessages(prev => [...prev, { role: 'assistant', content: feedback }]);
      }
    } catch (err) {
      console.error('[submitQuizAnswer] 错误:', err);
      setChatMessages(prev => [...prev, { role: 'assistant', content: `Something went wrong: ${err instanceof Error ? err.message : 'Network request failed'}. Please try your answer again.` }]);
    } finally {
      setAiBusy(false);
    }
  }, [chatInput, aiBusy, section, quizQuestions, quizIdx, consecutiveWrongs, lastAnswer, advanceDiscussion, chatMessages, updateCard]);

  // Free Q&A after passing
  const sendFreeQA = useCallback(async () => {
    const text = chatInput.trim();
    if (!text || aiBusy || !section) return;
    setChatInput('');

    const newFreeQA: ChatMessage[] = [...freeQAMessages, { role: 'user', content: text }];
    setFreeQAMessages(newFreeQA);
    setChatMessages(prev => [...prev, { role: 'user', content: text }]);
    setAiBusy(true);

    try {
      const res = await apiFetch('/api/section-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sectionTitle: section.title, sectionContent: section.content, messages: newFreeQA }),
      });
      const data = await res.json();
      const reply = data.content || 'I could not answer that. Try rephrasing your question.';
      setFreeQAMessages([...newFreeQA, { role: 'assistant', content: reply }]);
      setChatMessages(prev => [...prev, { role: 'assistant', content: reply }]);
    } catch {
      setChatMessages(prev => [...prev, { role: 'assistant', content: 'Something went wrong. Please try again.' }]);
    } finally {
      setAiBusy(false);
    }
  }, [chatInput, aiBusy, section, freeQAMessages]);

  // Move to next section
  const proceed = () => {
    if (currentSection < totalSections - 1) {
      setCurrentSection(prev => prev + 1);
      setPhase('reading');
      setQuizQuestions([]);
      setQuizIdx(0);
      setCorrectCount(0);
      setQuizMode('asking');
      setConsecutiveWrongs(0);
      setLastAnswer('');
      setChatMessages([]);
      setFreeQAMessages([]);
    } else {
      setPhase('reflection');
      startReflection();
    }
  };

  // ========== Reflection flow ==========

  const streamReflect = useCallback(
    async (messages: ChatMessage[], turn: number) => {
      setAiBusy(true);
      try {
        const res = await apiFetch('/api/reflect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            paperTitle: paper?.title,
            sections: paper?.sections.map(s => ({ title: s.title, type: s.type })),
            openQuestions: reviewLater,
            messages,
            turnCount: turn,
          }),
        });
        if (!res.ok || !res.body) throw new Error('Could not start reflection');
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let aiMsg = '';
        let pending = '';
        while (true) {
          const { done, value } = await reader.read();
          pending += decoder.decode(value, { stream: !done });
          const lines = pending.split('\n');
          pending = lines.pop() || '';
          for (const line of lines) {
            if (line.startsWith('data: ') && line !== 'data: [DONE]') {
              const d = JSON.parse(line.slice(6));
              if (typeof d.content === 'string') aiMsg += d.content;
              setChatMessages([...messages, { role: 'assistant', content: aiMsg }]);
            }
          }
          if (done) break;
        }
      } catch {
        setChatMessages(prev => [...prev, { role: 'assistant', content: 'Something went wrong. Please send your message again.' }]);
      } finally {
        setAiBusy(false);
      }
    },
    [paper, reviewLater]
  );

  const startReflection = useCallback(() => {
    setChatMessages([]);
    setFreeQAMessages([]);
    const opener: ChatMessage[] = [{ role: 'user', content: 'I have finished reading the paper and am ready to reflect.' }];
    streamReflect(opener, 1);
    setReflectionTurns(1);
  }, [streamReflect]);

  const sendReflectionMessage = () => {
    const text = chatInput.trim();
    if (!text || aiBusy) return;
    setChatInput('');
    const newMsgs: ChatMessage[] = [...chatMessages, { role: 'user', content: text }];
    setChatMessages(newMsgs);
    const nextTurn = reflectionTurns + 1;
    setReflectionTurns(nextTurn);
    streamReflect(newMsgs, nextTurn);
  };

  // ========== Chat input routing ==========

  const handleSend = () => {
    if (phase === 'quiz' && quizMode === 'asking') submitQuizAnswer();
    else if (phase === 'quiz' && quizMode === 'passed') sendFreeQA();
    else if (phase === 'reflection') sendReflectionMessage();
  };

  const inputDisabled =
    aiBusy ||
    phase === 'reading' ||
    phase === 'complete';

  const inputPlaceholder =
    phase === 'quiz' && quizMode === 'asking'
      ? 'Explain it in your own words…'
      : phase === 'quiz' && quizMode === 'passed'
      ? 'Ask about an idea from the text…'
      : phase === 'reflection'
      ? 'Share your thoughts…'
      : phase === 'complete'
      ? 'Reading complete'
      : 'Read first, then start the discussion';

  if (!paper) return null;

  const typeLabels: Record<string, string> = {
    abstract: 'Abstract', introduction: 'Introduction', literature_review: 'Literature Review',
    method: 'Methods', finding: 'Findings', conclusion: 'Conclusion',
  };
  const typeColors: Record<string, string> = {
    abstract: 'bg-cyan-100 text-cyan-700', introduction: 'bg-blue-100 text-blue-700', literature_review: 'bg-purple-100 text-purple-700',
    method: 'bg-amber-100 text-amber-700', finding: 'bg-green-100 text-green-700',
    conclusion: 'bg-rose-100 text-rose-700',
  };

  const sidebarHint =
    phase === 'reading'
      ? 'When you are ready, discuss what you have read.'
      : phase === 'quiz' && quizMode === 'passed'
      ? 'Discussion complete. Ask a follow-up or continue.'
      : phase === 'quiz' && quizQuestions.length > 0
      ? `Idea ${quizIdx + 1} of ${quizQuestions.length}`
      : phase === 'reflection'
      ? 'Reflect on the ideas and what remains unclear.'
      : '';

  // Reader controls while a question is open
  const hasOpenQuestion = phase === 'quiz' && quizMode === 'asking' && quizQuestions.length > 0 && !aiBusy;

  // Page goal: every idea on this page is either explained or saved for later
  const ideaStates = quizQuestions.map((_, i) => {
    const card = qaCards.find(c => c.id === `${currentSection}-${i}`);
    if (card?.status === 'explained') return 'explained';
    if (card?.status === 'saved') return 'saved';
    return i === quizIdx && quizMode === 'asking' ? 'current' : 'todo';
  });
  const explainedHere = ideaStates.filter(st => st === 'explained').length;
  const savedHere = ideaStates.filter(st => st === 'saved').length;
  const showPageGoal = phase === 'reading' || phase === 'quiz';
  const nextLabel = currentSection < totalSections - 1
    ? (paper.isPdf ? 'Next page →' : 'Next section →')
    : 'Start Reflection →';

  return (
    <div className="flex min-h-screen flex-col md:h-screen md:overflow-hidden">
      {/* Top bar */}
      <header className="shrink-0 bg-surface/80 backdrop-blur-md border-b border-border">
        <div className="px-6 py-3">
          <div className="flex items-center justify-between mb-2">
            <h1 className="text-sm font-medium truncate max-w-[55%]">{paper.title}</h1>
            <span className="text-xs text-muted">
              {phase === 'reflection' ? 'Reflect' : phase === 'complete' ? 'Completed' : paper.isPdf ? `Page ${currentSection + 1} of ${totalSections}` : `Section ${currentSection + 1} of ${totalSections}`}
            </span>
          </div>
          <div className="h-1.5 bg-border rounded-full overflow-hidden">
            <div className="h-full bg-primary rounded-full progress-fill" style={{ width: `${phase === 'complete' ? 100 : progress}%` }} />
          </div>
        </div>
      </header>

      {/* Two-column body */}
      <div className="flex flex-1 flex-col md:flex-row md:overflow-hidden">
        {/* Left: reading content */}
        <main className="flex h-[55vh] shrink-0 flex-col overflow-hidden md:h-auto md:flex-1">
          {/* PDF mode */}
          {paper.isPdf && pdfData && (phase === 'reading' || phase === 'quiz') && (
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="flex-1 min-h-0">
                <PDFPageViewer
                  pdfData={pdfData}
                  pageNumber={currentSection + 1}
                  annotations={allAnnotations[currentSection] || []}
                  onAnnotationsChange={handleAnnotationsChange}
                />
              </div>
              {/* Bottom button */}
              {phase === 'reading' && (
                <div className="shrink-0 flex justify-center py-3 bg-surface border-t border-border">
                  <button onClick={startQuiz} className="px-8 py-2.5 rounded-xl bg-primary text-white font-medium hover:bg-primary/90 transition shadow-sm text-sm">
                    Ready to Discuss
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Text mode or PDF reflection/complete */}
          {(!paper.isPdf || phase === 'reflection' || phase === 'complete') && (
            <div className="flex-1 overflow-y-auto">
              <div className="max-w-3xl mx-auto px-4 py-5 md:px-8 md:py-8">
                {(!paper.isPdf) && (phase === 'reading' || phase === 'quiz') && section && (
                  <div className="phase-enter">
                    <div className="flex items-center gap-3 mb-6">
                      <span className={`px-3 py-1 rounded-full text-xs font-medium ${typeColors[section.type]}`}>
                        {typeLabels[section.type]}
                      </span>
                      <h2 className="text-xl font-semibold">{section.title}</h2>
                    </div>
                    <div className="reading-content bg-surface rounded-2xl border border-border p-5 md:p-8 shadow-sm">
                      {section.content.split('\n\n').map((para, i) => (<p key={i}>{para}</p>))}
                    </div>
                  </div>
                )}

                {phase === 'complete' && (
                  <ReadingRecord
                    paperTitle={paper.title}
                    pagesRead={totalSections}
                    unit={paper.isPdf ? 'pages' : 'sections'}
                    cards={qaCards}
                    onReadAnother={() => router.push('/')}
                  />
                )}

                {phase === 'reflection' && (
                  <div className="phase-enter">
                    <h2 className="text-xl font-semibold mb-6">
                      Paper Overview
                    </h2>
                    {paper.sections.map((s) => (
                      <div key={s.id} className="mb-8">
                        <div className="flex items-center gap-3 mb-3">
                          <span className={`px-3 py-1 rounded-full text-xs font-medium ${
                            paper.isPdf ? 'bg-gray-100 text-gray-600' : typeColors[s.type]
                          }`}>
                            {paper.isPdf ? s.title : typeLabels[s.type]}
                          </span>
                          {!paper.isPdf && <h3 className="text-lg font-medium">{s.title}</h3>}
                        </div>
                        {s.content && (
                          <div className="reading-content bg-surface rounded-2xl border border-border p-6 shadow-sm">
                            {s.content.split('\n\n').map((para, i) => (<p key={i}>{para}</p>))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>

        {/* Right: AI sidebar */}
        <aside className="flex h-[60vh] w-full shrink-0 flex-col border-t border-border bg-surface md:h-auto md:w-[380px] md:border-l md:border-t-0">
          <div className="shrink-0 px-5 py-4 border-b border-border">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-primary" />
              <h3 className="font-semibold text-sm">AI Reading Companion</h3>
            </div>
            {sidebarHint && <p className="text-xs text-muted mt-1.5">{sidebarHint}</p>}
            {showPageGoal && (
              <div className="mt-3 rounded-xl bg-primary-light px-3 py-2.5" data-testid="page-goal">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-primary">
                    {quizMode === 'passed' && phase === 'quiz' ? 'Page goal complete ✓' : 'Page goal'}
                  </span>
                  {ideaStates.length > 0 && (
                    <span className="flex items-center gap-1.5" aria-label={`${explainedHere} explained, ${savedHere} saved for later, ${ideaStates.length} ideas on this page`}>
                      {ideaStates.map((st, i) => (
                        <span
                          key={i}
                          className={`h-2.5 w-2.5 rounded-full ${
                            st === 'explained' ? 'bg-success'
                            : st === 'saved' ? 'bg-accent'
                            : st === 'current' ? 'border-2 border-primary bg-surface'
                            : 'bg-border'
                          }`}
                        />
                      ))}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-foreground">
                  {ideaStates.length > 0
                    ? `Explain ${ideaStates.length} key ideas in your own words. ${explainedHere} explained${savedHere ? ` · ${savedHere} saved for later` : ''}.`
                    : 'Read this page, then explain its key ideas in your own words.'}
                </p>
              </div>
            )}
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {chatMessages.length === 0 && phase === 'reading' && (
              <div className="text-center text-sm text-muted py-10">
                Focus on the text on the left.<br />When you are ready, we can discuss the ideas.
              </div>
            )}

            {chatMessages.map((msg, i) => (
              <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${msg.role === 'user' ? 'chat-bubble-user' : 'chat-bubble-ai'}`}>
                  {msg.content}
                </div>
              </div>
            ))}

            {aiBusy && (
              <div className="flex justify-start">
                <div className="chat-bubble-ai px-4 py-3 text-sm text-muted animate-pulse">Thinking…</div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Actions + input */}
          <div className="shrink-0 px-5 py-4 border-t border-border">
            {/* Text reading needs the same discussion entry point as PDF reading. */}
            {phase === 'reading' && !paper.isPdf && (
              <button onClick={startQuiz} disabled={aiBusy} className="w-full mb-3 px-6 py-3 rounded-xl bg-primary text-white font-medium hover:bg-primary/90 disabled:opacity-50 transition">
                Ready to Discuss
              </button>
            )}
            {phase === 'quiz' && quizMode === 'asking' && !aiBusy && chatMessages.some(message => message.content.startsWith('Could not analyze this page: ')) && (
              <button onClick={startQuiz} className="w-full mb-3 px-6 py-3 rounded-xl bg-primary text-white font-medium hover:bg-primary/90 transition">
                Retry Discussion
              </button>
            )}
            {/* Continue once the discussion has wrapped up */}
            {phase === 'quiz' && quizMode === 'passed' && (
              <div className="mb-3">
                <button onClick={proceed} className="w-full px-6 py-3 rounded-xl bg-success text-white font-medium hover:bg-success/90 transition">
                  {nextLabel}
                </button>
              </div>
            )}

            {/* Reader-controlled options while a question is open */}
            {hasOpenQuestion && (
              <div className="mb-3 flex gap-2">
                <button onClick={requestHint} className="flex-1 whitespace-nowrap px-2 py-2 rounded-xl border border-border text-sm font-medium text-foreground hover:bg-background transition">
                  Hint
                </button>
                <button onClick={saveForLater} className="flex-1 whitespace-nowrap px-2 py-2 rounded-xl border border-border text-sm font-medium text-foreground hover:bg-background transition">
                  Save for later
                </button>
              </div>
            )}

            {/* Reflection complete */}
            {phase === 'reflection' && reflectionTurns >= 5 && !aiBusy && (
              <div className="mb-3">
                <button onClick={() => setPhase('complete')} className="w-full px-6 py-3 rounded-xl bg-success text-white font-medium hover:bg-success/90 transition">
                  Finish Reading ✓
                </button>
              </div>
            )}

            {/* Chat input */}
            <div className="flex gap-2">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
                placeholder={inputPlaceholder}
                disabled={inputDisabled}
                className="flex-1 px-4 py-2.5 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition disabled:opacity-50"
              />
              <button onClick={handleSend} disabled={inputDisabled || !chatInput.trim()} className="px-4 py-2.5 rounded-xl bg-primary text-white text-sm font-medium hover:bg-primary/90 disabled:opacity-40 transition">
                Send
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function ReadPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center h-screen">Loading…</div>}>
      <ReadPageInner />
    </Suspense>
  );
}
