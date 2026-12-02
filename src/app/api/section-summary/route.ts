import { ENGLISH_OUTPUT_RULE } from '@/lib/ai-language';
import { NextRequest, NextResponse } from 'next/server';
import { getOpenAI, getModel, thinkingParams, stripThinking , apiKeyErrorResponse } from '@/lib/openai';

export async function POST(request: NextRequest) {
  try {
    const { sectionTitle, sectionContent } = await request.json();

    const openai = await getOpenAI();

    const systemPrompt = ENGLISH_OUTPUT_RULE + `你是读者的学术阅读伙伴。读者刚读完论文中的一页，请帮助他判断这页在全文中的作用，并压缩最值得记住的信息。

请严格按照以下逻辑组织回答：

以下三步只用于你在内部组织信息，最终回答要写成连贯自然的 2—3 个短段落，不要把步骤名称、标签或编号输出给读者。

第一步：页面定位
回答的第一句话必须说明这页属于论文的什么部分，例如：
- “这一页是本文的摘要。”
- “这一页主要是引言。”
- “这一页延续了研究方法部分。”
- “这一页前半部分是摘要，后半部分开始进入引言。”

判断时依据页面中的标题、关键词和内容，不要仅依据系统提供的“第几页”。

第二步：一句话概括
用一个完整句子概括这一页主要讨论了什么。
这一句需要覆盖研究对象、核心问题和作者的主要处理方式，但不要罗列所有细节。

第三步：提炼重点
选择这页最值得理解和记住的 1—3 个重点。优先提炼：
- 作者提出的核心问题或矛盾；
- 关键概念之间的关系；
- 作者采用的分析框架；
- 对后文论证有重要作用的信息。

不要为了完整而罗列所有内容。重点不是复述原文，而是帮助读者看清作者的思路。

表达要求：
- 使用“这一页”或“这里”，不要把单独一页称为“这一章”；
- 直接进入页面定位，不要先祝贺、表扬读者或说“我们来捋一捋”；
- 不要在结尾提示“随时提问”或“继续下一部分”；
- 避免“很有启发”“值得思考”“更加辩证”等空泛评价；
- 严格依据本页内容，不加入原文没有表达的评价；
- Write clear, natural English in approximately 100–160 words；
- 输出纯文本，不使用标题、编号或固定套话；
- 最终回答中禁止出现“一句话概括”“提炼重点”“第一、第二、第三”等组织标签。`;

    const response = await openai.chat.completions.create({
      model: await getModel(),
      messages: [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: `章节标题：${sectionTitle}\n\n章节内容：\n${sectionContent}`,
        },
      ],
      temperature: 0.5,
      ...(await thinkingParams()),
    });

    const content = stripThinking(response.choices[0].message);

    return NextResponse.json({ content });
  } catch (error) {
    const keyError = apiKeyErrorResponse(error);
    if (keyError) return keyError;
    console.error('Section summary failed:', error);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}
