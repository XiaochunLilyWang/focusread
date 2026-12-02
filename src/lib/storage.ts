import { Paper, PaperSection, ReadingPhase, ChatMessage, Question } from './types';

// 每个章节的对话记录
export interface SectionHistory {
  sectionId: number;
  quizMessages: ChatMessage[];      // quiz阶段的对话
  freeQAMessages: ChatMessage[];    // 讨论结束后自由问答的对话
  passed: boolean;                   // 本页讨论是否已结束
  correctCount: number;              // 已讨论的话题数量
  quizQuestions?: Question[];        // 恢复会话时保留当前问题列表
  quizIdx?: number;                  // 当前问题位置
  consecutiveWrongs?: number;        // 当前问题连续尝试次数
  lastAnswer?: string;               // 上一次回答，用于合并评估
}

// 读者标记为稍后复习的问题（发送给反思环节）
export interface ReviewLaterItem {
  sectionTitle: string;
  question: string;
}

// 问答卡片：记录每个讨论过的问题，读完后汇总成读者的学习记录
export type QACardStatus = 'open' | 'explained' | 'saved';
export interface QACard {
  id: string;                // `${sectionIndex}-${questionIndex}`
  sectionIndex: number;
  sectionTitle: string;
  question: string;
  answers: string[];         // 读者用自己的话写的每一次回答
  feedback: string;          // AI 最近一次反馈
  status: QACardStatus;      // explained = 讲清楚了；saved = 稍后再想；open = 还在讨论
  hintsUsed: number;
}

// 一次阅读会话
export interface ReadingSession {
  id: string;
  paper: Paper;
  currentSection: number;           // 当前所在章节索引
  phase: ReadingPhase;
  sectionHistories: SectionHistory[]; // 各章节历史
  reflectionMessages: ChatMessage[]; // 反思阶段对话
  qaCards?: QACard[];                // 问答卡片；status 为 saved 的问题会在反思时回顾
  createdAt: string;
  updatedAt: string;
  lastReadTitle: string;             // 最后阅读到的章节标题
}

const STORAGE_KEY = 'focusread-sessions';

// 获取所有会话列表
export function getAllSessions(): ReadingSession[] {
  if (typeof window === 'undefined') return [];
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    if (!data) return [];
    return JSON.parse(data) as ReadingSession[];
  } catch {
    return [];
  }
}

// 保存会话列表
function saveAllSessions(sessions: ReadingSession[]): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
}

// 获取单个会话
export function getSession(id: string): ReadingSession | null {
  const sessions = getAllSessions();
  return sessions.find(s => s.id === id) || null;
}

// 创建新会话
export function createSession(paper: Paper): ReadingSession {
  const session: ReadingSession = {
    id: `session-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    paper,
    currentSection: 0,
    phase: 'reading',
    sectionHistories: paper.sections.map(s => ({
      sectionId: s.id,
      quizMessages: [],
      freeQAMessages: [],
      passed: false,
      correctCount: 0,
      quizQuestions: [],
      quizIdx: 0,
      consecutiveWrongs: 0,
      lastAnswer: '',
    })),
    reflectionMessages: [],
    qaCards: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    lastReadTitle: paper.sections[0]?.title || '',
  };
  const sessions = getAllSessions();
  sessions.unshift(session);
  saveAllSessions(sessions);
  return session;
}

// 更新会话
export function updateSession(id: string, updates: Partial<ReadingSession>): void {
  const sessions = getAllSessions();
  const idx = sessions.findIndex(s => s.id === id);
  if (idx === -1) return;
  sessions[idx] = {
    ...sessions[idx],
    ...updates,
    updatedAt: new Date().toISOString(),
  };
  saveAllSessions(sessions);
}

// 更新某个章节的历史
export function updateSectionHistory(
  sessionId: string,
  sectionIdx: number,
  history: Partial<SectionHistory>
): void {
  const sessions = getAllSessions();
  const sIdx = sessions.findIndex(s => s.id === sessionId);
  if (sIdx === -1) return;
  const session = sessions[sIdx];
  if (!session.sectionHistories[sectionIdx]) return;
  session.sectionHistories[sectionIdx] = {
    ...session.sectionHistories[sectionIdx],
    ...history,
  };
  session.updatedAt = new Date().toISOString();
  saveAllSessions(sessions);
}

// 删除会话
export function deleteSession(id: string): void {
  const sessions = getAllSessions().filter(s => s.id !== id);
  saveAllSessions(sessions);
}
