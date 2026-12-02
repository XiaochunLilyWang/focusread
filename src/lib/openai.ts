import OpenAI from 'openai';

let client: OpenAI | null = null;

export function getOpenAI(): OpenAI {
  if (!client) {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error('OPENAI_API_KEY is not set. Copy .env.example to .env.local, add your own API key, and restart the dev server.');
    }
    const baseURL = process.env.OPENAI_BASE_URL || undefined;
    client = new OpenAI({ apiKey, baseURL });
  }
  return client;
}

export const MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

/**
 * 是否关闭深度思考（reasoning / thinking）。
 * 默认关闭（DISABLE_THINKING=true）。
 * 如果使用的是 o 系列等无法关闭思考的模型，可设为 false 不发送该参数。
 */
const DISABLE_THINKING = (process.env.DISABLE_THINKING ?? 'true') !== 'false';

/**
 * DeepSeek V4 默认开启思考模式。它的 OpenAI Chat Completions 请求体
 * 使用 thinking.type=disabled 关闭思考，而不是 Qwen 风格的
 * enable_thinking=false。
 */
export function thinkingParams(): Record<string, unknown> {
  if (!DISABLE_THINKING) return {};
  return { thinking: { type: 'disabled' } };
}

/**
 * 兜底：从模型回复中剥离思考过程。
 * 有些模型即使收到关闭参数，仍可能把思考放进 reasoning_content
 * 或 <think>...</think> 标签，这里统一清理，只保留最终答案。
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
