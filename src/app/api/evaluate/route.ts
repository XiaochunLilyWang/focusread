import { ENGLISH_OUTPUT_RULE } from '@/lib/ai-language';
import { NextRequest, NextResponse } from 'next/server';
import { getOpenAI, getModel, thinkingParams, stripThinking , apiKeyErrorResponse } from '@/lib/openai';

type ModelResult = Record<string, unknown>;

function parseModelJson(text: string): unknown {
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned || '{}');
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('Evaluation result does not contain valid JSON');
  }
}

function normalizeEvaluation(value: unknown): { move_on: boolean; response: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Evaluation result is not a JSON object');
  }

  const outer = value as ModelResult;
  const nested = outer.result && typeof outer.result === 'object' && !Array.isArray(outer.result)
    ? outer.result as ModelResult
    : outer.data && typeof outer.data === 'object' && !Array.isArray(outer.data)
      ? outer.data as ModelResult
      : outer;

  const moveOnValue = nested.move_on
    ?? nested.moveOn
    ?? nested.should_move_on
    ?? nested.passed
    ?? nested['是否继续'];

  let moveOn: boolean | undefined;
  if (typeof moveOnValue === 'boolean') {
    moveOn = moveOnValue;
  } else if (typeof moveOnValue === 'number') {
    moveOn = moveOnValue !== 0;
  } else if (typeof moveOnValue === 'string') {
    const normalized = moveOnValue.trim().toLowerCase();
    if (['true', '1', 'yes', '是'].includes(normalized)) moveOn = true;
    if (['false', '0', 'no', '否'].includes(normalized)) moveOn = false;
  }

  const responseValue = nested.response
    ?? nested.feedback
    ?? nested.reply
    ?? nested.content
    ?? nested.message
    ?? nested['回复']
    ?? nested['反馈'];
  const responseText = typeof responseValue === 'string'
    ? responseValue.trim()
    : responseValue && typeof responseValue === 'object' && 'content' in responseValue
      ? String((responseValue as { content: unknown }).content || '').trim()
      : '';

  if (moveOn === undefined || !responseText) {
    console.error('Evaluation result has unexpected fields:', {
      keys: Object.keys(nested),
      moveOnType: typeof moveOnValue,
      responseType: typeof responseValue,
    });
    throw new Error('Evaluation result is missing required fields');
  }

  return { move_on: moveOn, response: responseText };
}

export async function POST(request: NextRequest) {
  try {
    const { sectionTitle, sectionContent, question, answer, previousAnswer } = await request.json();

    const openai = await getOpenAI();

    const systemPrompt = ENGLISH_OUTPUT_RULE + `你是一位耐心温暖的阅读伙伴，正在和一位刚读完论文某个章节的读者对话，帮他检查理解。

你的核心原则：不是判断对错，而是通过对话引导读者真正理解。

对话风格：
- 语气亲切自然，像朋友讨论，不像考官
- 绝对不要使用"问题1"、"✅"、"❌"、"正确"、"错误"这类考试式用语
- 不要在回复开头加任何标记符号或表情
- 用日常对话的方式回应

关于 move_on 的判断（非常重要）：
- move_on = true：读者的回答基本抓住了重点和核心概念。不需要完美，大方向对、关键意思到了就行。
- move_on = true 的特殊情况：如果读者这次是重试（有上一次回答），把他两次的回答合在一起看——如果两次回答拼起来能构成对问题的正确理解，也设 true。
- move_on = false：只有当回答明显跑偏、完全没抓到点、或者太模糊看不出理解程度时才设 false。
- 简单来说：宁可放过（true），也不要反复纠缠（false）。

根据回答质量给不同回应：

【move_on = true 时（读者基本理解了）】
先肯定读者答得好的地方（1句），然后用自然的方式把这个问题的完整答案也带出来，帮读者巩固理解。回复控制在 2-3 句。最后不要追问、不要抛出新的问题，以陈述句结尾即可。例子：
"你说得对，作者的核心观点确实是X。补充一点——文中还特别强调了Y和Z之间的关系，这个细节挺重要的。"
"你抓到了关键。其实作者在这里想说的是……，你理解的方向完全正确。"
"这个点你把握得不错。完整来说，这部分讲的是……，你的理解基本到位了。"

【move_on = false 时（读者还需要再想想）】
1. 你的回复只能围绕刚才那个问题展开，不能引入任何新话题
2. 先说出读者回答中对的部分，再具体指出还缺什么，并指向原文中相关的句子或段落（可引用不超过 12 个词的短语）；不要直接给出答案
3. 用一个引导性的追问结尾，必须和刚才的问题讨论同一件事
4. 回复控制在 2-3 句，等待读者回复
5. 绝对不要在回复末尾加上一个新的、不同话题的问题

好的回复例子：
"你说的方向不错，不过可以再想想——你刚才提到的那个概念，它在实际中是怎么起作用的？"
"你摸到了大方向，但可以再具体一点。作者在这里特别强调的那个对比，你是怎么理解的？"
"这个角度有点偏了。你重新看看这部分关于X的描述，然后再用自己的话说说看。"

严格禁止：
- 说教、居高临下
- 在回复中出现"问题"、"题"这类字眼
- 在 move_on=false 时引入新话题或跳到下一个问题
- 鼓励读者自由发挥个人观点或主观猜测——始终引导读者回到原文内容

评估标准：答案应该基于章节原文的内容。如果读者的回答脱离了原文在自由发挥，应该设 move_on=false 并引导他回到文中的具体描述。

以 JSON 格式返回（不要包含任何其他文字）：
{
  "move_on": true或false,
  "response": "你的自然对话式回复"
}`;

    const userContent = previousAnswer
      ? `章节：${sectionTitle}\n\n章节内容（供你参考，不要直接引用）：\n${sectionContent}\n\n你刚才问的问题：${question}\n\n读者上一次的回答：${previousAnswer}\n\n读者这次的回答：${answer}\n\n（请把两次回答合在一起评估）`
      : `章节：${sectionTitle}\n\n章节内容（供你参考，不要直接引用）：\n${sectionContent}\n\n你刚才问的问题：${question}\n\n读者的回答：${answer}`;

    const messages = [
      { role: 'system' as const, content: systemPrompt },
      { role: 'user' as const, content: userContent },
    ];

    const response = await openai.chat.completions.create({
      model: await getModel(),
      messages,
      temperature: 0.5,
      response_format: { type: 'json_object' },
      ...(await thinkingParams()),
    });

    let result: { move_on: boolean; response: string };
    try {
      result = normalizeEvaluation(
        parseModelJson(stripThinking(response.choices[0].message))
      );
    } catch (firstError) {
      const firstMessage = response.choices[0].message;
      const providerMessage = firstMessage as typeof firstMessage & {
        reasoning_content?: string | null;
      };
      console.warn('Evaluation returned an unusable result; retrying once:', {
        finishReason: response.choices[0].finish_reason,
        contentLength: firstMessage.content?.length || 0,
        reasoningLength: providerMessage.reasoning_content?.length || 0,
        error: firstError instanceof Error ? firstError.message : String(firstError),
      });

      const retry = await openai.chat.completions.create({
        model: await getModel(),
        messages: [
          ...messages,
          {
            role: 'user',
            content: '刚才的输出格式无效。请重新评估，并且只返回包含 move_on（布尔值）和 response（非空字符串）的 JSON 对象。',
          },
        ],
        temperature: 0.2,
        response_format: { type: 'json_object' },
        ...(await thinkingParams()),
      });

      result = normalizeEvaluation(
        parseModelJson(stripThinking(retry.choices[0].message))
      );
    }

    return NextResponse.json(result);
  } catch (error) {
    const keyError = apiKeyErrorResponse(error);
    if (keyError) return keyError;
    console.error('Evaluation failed:', error);
    return NextResponse.json({ error: 'Failed to evaluate answer' }, { status: 500 });
  }
}
