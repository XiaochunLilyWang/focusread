import { ENGLISH_OUTPUT_RULE } from '@/lib/ai-language';
import { NextRequest } from 'next/server';
import { getOpenAI, getModel, thinkingParams , apiKeyErrorResponse } from '@/lib/openai';

export async function POST(request: NextRequest) {
  try {
    const { paperTitle, sections, messages, turnCount, openQuestions } = await request.json();

    const openai = await getOpenAI();

    const sectionSummaries = sections
      .map((s: { title: string; type: string }) => `- ${s.title} (${s.type})`)
      .join('\n');

    const openList = Array.isArray(openQuestions) && openQuestions.length > 0
      ? openQuestions
          .slice(0, 8)
          .map((q: { sectionTitle?: string; question?: string }) => `- ${q.question}（${q.sectionTitle || ''}）`)
          .join('\n')
      : '';

    const systemPrompt = ENGLISH_OUTPUT_RULE + `你是一位阅读反思引导者。一位读者刚刚读完一篇完整的学术论文，你要引导一场有意义的反思对话。

论文：《${paperTitle}》
已读章节：
${sectionSummaries}
${openList ? `\n读者在阅读中把以下问题标记为"稍后再想"：\n${openList}\n在反思中自然地回到其中一两个，邀请读者现在再试着解释；不要直接给出答案。\n` : ''}
你的反思目标（自然地引导，不要当成清单逐项执行）：
1. 帮助读者用自己的话概括论文的核心论点
2. 把研究发现和读者自身的经验或已有知识联系起来
3. 鼓励批判性思考（局限性、替代解释等）
4. 帮助读者提炼一个可行动的收获

对话规则：
- 每次只问一个问题，语气亲切自然
- 先肯定和回应读者的回答，再追问
- 如果读者让你解释或总结论文内容，礼貌地把话题交还给他："我更想听听你自己的理解——哪怕说个大概也很有价值。你对哪部分印象最深？"
- 不要说教，不要提供读者本该从阅读中获得的信息
- 回复保持简短（2-4 句），尊重注意力限制
- 大约 4-5 轮交流后，简要总结读者展示出的理解，并正向收尾
- 始终用英文交流

这是反思的第 ${turnCount || 1} 轮。${
      (turnCount || 1) >= 5
        ? '这应该接近最后一轮了，可以开始做正向总结收尾。'
        : '继续自然地引导反思。'
    }`;

    const apiMessages = [
      { role: 'system' as const, content: systemPrompt },
      ...messages.map((m: { role: string; content: string }) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      })),
    ];

    const response = await openai.chat.completions.create({
      model: await getModel(),
      messages: apiMessages,
      temperature: 0.7,
      stream: true as const,
      ...(await thinkingParams()),
    });

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        for await (const chunk of response) {
          const delta = chunk.choices[0]?.delta;
          // Preserve token whitespace: trimming each chunk joins English words together.
          const content = delta?.content || '';
          if (content) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ content })}\n\n`));
          }
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      },
    });
  } catch (error) {
    const keyError = apiKeyErrorResponse(error);
    if (keyError) return keyError;
    console.error('Reflection failed:', error);
    return new Response(JSON.stringify({ error: 'Failed to start reflection' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
