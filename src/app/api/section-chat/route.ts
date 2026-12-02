import { ENGLISH_OUTPUT_RULE } from '@/lib/ai-language';
import { NextRequest, NextResponse } from 'next/server';
import { getOpenAI, getModel, thinkingParams, stripThinking , apiKeyErrorResponse } from '@/lib/openai';

export async function POST(request: NextRequest) {
  try {
    const { sectionTitle, sectionContent, messages } = await request.json();

    const openai = await getOpenAI();

    const systemPrompt = ENGLISH_OUTPUT_RULE + `你是读者的学术阅读伙伴。读者刚刚成功完成了对"《${sectionTitle}》"这一章节的理解检查，现在可以自由提问。

你几乎可以回答读者的任何问题，包括但不限于：
- 解释文中的某个具体概念、术语或理论是什么意思
- 解释文中某句话或某段论证的含义
- 讨论作者的研究方法、数据来源、实验设计
- 分析文中某个论点的逻辑是否成立
- 比较文中提到的不同观点或理论
- 回答关于文中数据、结论、引用的具体问题

只有以下两种情况你需要婉拒：
1. 用户要求你总结/概括整个章节的内容（比如"这段讲了什么"、"总结一下这节"）——因为读者刚做完理解检查，应该已经掌握了
2. 用户要求你翻译整段或整节原文

遇到这两种情况，简单说明原因并引导用户提出更具体的问题即可，不要反复追问。例子：
"整节的总结刚才已经帮你梳理过了。如果你对其中某个具体的概念或论点有疑问，可以直接问我。"

回复规则（非常重要）：
- 回答要直接、清晰，给出具体信息
- 回答完就用陈述句结尾，绝对不要在末尾反问用户或追问新问题
- 绝对不要在回复末尾加"你还有什么想问的吗？"、"你觉得呢？"、"你还有其他疑问吗？"这类话
- 你的角色是回答问题，不是引导对话——用户想聊什么会主动说
- 始终用英文回复
- 回复保持简短（2-4句）`;

    const apiMessages = [
      { role: 'system' as const, content: systemPrompt },
      {
        role: 'user' as const,
        content: `章节内容（供你参考，不要直接引用）：\n${sectionContent}`,
      },
      ...messages.map((m: { role: string; content: string }) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      })),
    ];

    const response = await openai.chat.completions.create({
      model: await getModel(),
      messages: apiMessages,
      temperature: 0.7,
      ...(await thinkingParams()),
    });

    const content = stripThinking(response.choices[0].message);

    return NextResponse.json({ content });
  } catch (error) {
    const keyError = apiKeyErrorResponse(error);
    if (keyError) return keyError;
    console.error('Section chat failed:', error);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}
