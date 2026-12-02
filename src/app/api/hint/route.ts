import { ENGLISH_OUTPUT_RULE } from '@/lib/ai-language';
import { NextRequest, NextResponse } from 'next/server';
import { getOpenAI, getModel, thinkingParams, stripThinking , apiKeyErrorResponse } from '@/lib/openai';

/**
 * Reader-requested hint for the current question.
 * Points the reader to where in the passage to look, without giving the answer.
 * Returns: { hint: string }
 */
function parseHint(text: string): string {
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned || '{}');
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error('Hint result does not contain valid JSON');
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  }
  const hint = (parsed as { hint?: unknown })?.hint;
  if (typeof hint !== 'string' || !hint.trim()) throw new Error('Hint result is empty');
  return hint.trim();
}

export async function POST(request: NextRequest) {
  try {
    const { sectionTitle, sectionContent, question, previousAnswer } = await request.json();
    if (!question || !sectionContent) {
      return NextResponse.json({ error: 'Missing question or section content' }, { status: 400 });
    }

    const openai = await getOpenAI();

    const systemPrompt = ENGLISH_OUTPUT_RULE + `你是一位阅读伙伴。读者在回答一个关于论文章节的问题时，主动请求了提示。

你的任务：给一个简短的提示，帮读者自己找到答案，而不是替他回答。

提示规则：
- 指明读者应该回到原文的哪个位置（例如某一段、某个关键词或某句话的开头），可以引用原文中不超过 12 个词的短语
- 可以提出一个更小、更具体的思考问题
- 绝对不要直接说出答案或完整解释
- 如果读者之前有回答，先肯定其中对的部分，再指出可以往哪个方向补充
- 1-2 句，语气亲切

以 JSON 格式返回（不要包含任何其他文字）：
{"hint": "你的提示"}`;

    const userContent = `章节：${sectionTitle}\n\n章节内容（供你参考）：\n${sectionContent}\n\n问题：${question}${
      previousAnswer ? `\n\n读者之前的回答：${previousAnswer}` : ''
    }`;

    const response = await openai.chat.completions.create({
      model: await getModel(),
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
      temperature: 0.4,
      response_format: { type: 'json_object' },
      ...(await thinkingParams()),
    });

    const hint = parseHint(stripThinking(response.choices[0].message));
    return NextResponse.json({ hint });
  } catch (error) {
    const keyError = apiKeyErrorResponse(error);
    if (keyError) return keyError;
    console.error('Hint failed:', error);
    return NextResponse.json({ error: 'Failed to generate a hint' }, { status: 500 });
  }
}
