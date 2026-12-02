import OpenAI from 'openai';
import { headers } from 'next/headers';
import { NextResponse } from 'next/server';

/**
 * Where the API key comes from:
 * 1. The visitor's own key, entered in the browser (API key settings) and sent
 *    with each request in the x-focusread-* headers. It is used for that request
 *    only and never stored on the server.
 * 2. Otherwise the server's .env.local (OPENAI_API_KEY etc.), for local use.
 */
export const KEY_HEADER = 'x-focusread-api-key';
export const BASE_URL_HEADER = 'x-focusread-base-url';
export const MODEL_HEADER = 'x-focusread-model';

const DEFAULT_MODEL = 'gpt-4o-mini';

export class MissingApiKeyError extends Error {
  constructor() {
    super('No API key. Add your own key in API key settings, or set OPENAI_API_KEY in .env.local.');
  }
}

interface AIConfig {
  apiKey: string;
  baseURL?: string;
  model: string;
  disableThinking: boolean;
}

function validBaseURL(value: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:') return value.replace(/\/+$/, '');
  } catch {
    /* fall through */
  }
  throw new Error('The API base URL must be a valid https:// address.');
}

async function resolveConfig(): Promise<AIConfig> {
  const h = await headers();
  const userKey = h.get(KEY_HEADER)?.trim();
  if (userKey) {
    const model = h.get(MODEL_HEADER)?.trim() || DEFAULT_MODEL;
    return {
      apiKey: userKey,
      baseURL: validBaseURL(h.get(BASE_URL_HEADER)?.trim() || ''),
      model,
      // DeepSeek V4 thinks by default; other providers may reject this parameter.
      disableThinking: /deepseek/i.test(model),
    };
  }
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new MissingApiKeyError();
  return {
    apiKey,
    baseURL: process.env.OPENAI_BASE_URL || undefined,
    model: process.env.OPENAI_MODEL || DEFAULT_MODEL,
    disableThinking: (process.env.DISABLE_THINKING ?? 'true') !== 'false',
  };
}

/** Whether the server has its own key, so visitors don't need to enter one. */
export function serverHasKey(): boolean {
  return Boolean(process.env.OPENAI_API_KEY);
}

export async function getOpenAI(): Promise<OpenAI> {
  const { apiKey, baseURL } = await resolveConfig();
  return new OpenAI({ apiKey, baseURL });
}

export async function getModel(): Promise<string> {
  return (await resolveConfig()).model;
}

/**
 * DeepSeek V4 thinks by default. Its OpenAI-compatible API turns that off with
 * thinking.type=disabled (not Qwen-style enable_thinking=false).
 */
export async function thinkingParams(): Promise<Record<string, unknown>> {
  return (await resolveConfig()).disableThinking ? { thinking: { type: 'disabled' } } : {};
}

/**
 * Turn a missing or rejected key into a clear 401 the browser can act on.
 * Returns null for any other error, so the route keeps its own handling.
 */
export function apiKeyErrorResponse(error: unknown): NextResponse | null {
  if (error instanceof MissingApiKeyError) {
    return NextResponse.json({ error: error.message, code: 'missing_api_key' }, { status: 401 });
  }
  if (error instanceof OpenAI.APIError && (error.status === 401 || error.status === 403)) {
    return NextResponse.json(
      { error: 'Your API key was rejected by the provider. Check the key, base URL and model in API key settings.', code: 'invalid_api_key' },
      { status: 401 },
    );
  }
  if (error instanceof Error && error.message.startsWith('The API base URL')) {
    return NextResponse.json({ error: error.message, code: 'invalid_base_url' }, { status: 400 });
  }
  return null;
}

/**
 * Fallback: strip any reasoning from the reply.
 * Some providers still put the answer in reasoning_content or <think> tags even
 * when thinking is disabled; keep only the final answer.
 */
export function stripThinking(message: {
  content?: string | null;
  reasoning_content?: string | null;
}): string {
  // Some OpenAI-compatible providers occasionally place the entire structured
  // answer in reasoning_content while leaving content empty, even when thinking
  // was explicitly disabled. Only use it as a fallback; normal content wins.
  let text = message.content || message.reasoning_content || '';
  text = text.replace(/<think>[\s\S]*?<\/think>/gi, '');
  return text.trim();
}
