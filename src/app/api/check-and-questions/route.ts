import { ENGLISH_OUTPUT_RULE } from '@/lib/ai-language';
import { NextRequest, NextResponse } from 'next/server';
import { getOpenAI, getModel, thinkingParams, stripThinking , apiKeyErrorResponse } from '@/lib/openai';

/**
 * Combined API: check if page content is worth quizzing + generate questions.
 * Returns: { needsQuiz: boolean, questions: Question[], skipReason?: string }
 */
export async function POST(request: NextRequest) {
  try {
    const { sectionTitle, sectionContent, sectionType } = await request.json();

    const openai = await getOpenAI();

    const systemPrompt = ENGLISH_OUTPUT_RULE + `你是一个为 ADHD 读者设计的学术阅读伙伴。你需要完成两个任务：

## 任务一：判断这页内容是否值得讨论

判断标准——以下类型的内容**不值得讨论**（needsQuiz = false）：
- 参考文献列表（大量以 [数字] 开头的引用条目）
- 纯目录或章节标题列表
- 作者信息、致谢、基金声明等元信息
- 几乎没有实质论述内容的页面（如空白页、版权声明页、期刊信息页）

如果内容包含实际的学术论述、实验描述、数据分析、理论讨论等，则**值得讨论**（needsQuiz = true）。

## 任务二：如果值得讨论，生成 3 个对话式提问

最重要的原则——问题既要有原文依据，也要有理解价值：
- 每个问题的答案必须能在原文中找到，但不能只测试读者是否记住一个孤立事实
- 问完之后，应该能帮助读者理解作者的核心观点、概念关系、因果机制、论证框架或例证的作用
- 优先围绕本页最重要的内容提问，而不是按照文字出现顺序随便挑三个信息点
- 绝对不要问需要读者自己发挥观点、抒发感想、或做主观推测的问题
- 禁止："你觉得这个研究有什么局限性？"、"你怎么看待这个观点？"、"如果是你会怎么做？"
- 禁止询问孤立的数字、日期、百分比、人名、地名、次数、样本数量或专有名词，除非该事实本身直接决定了研究结论
- 不要问“24小时内出现了多少次”“某件事发生在哪一年”“某个人叫什么名字”这类信息检索题
- 如果原文使用案例或数据，优先追问它说明了什么、支撑了什么观点、在论证中起什么作用
- 允许："作者在这里特别强调的那个机制是什么？"、"文中提到的X和Y之间是什么关系？"、"这个案例被用来说明标签如何连接参与者？"

控制问题范围（非常重要）：
- 一个问题只能包含一个认知任务，不要把“它是什么”和“它为什么重要”拼在同一个问题里
- 每个问题都必须能仅凭当前这一页，用 1—3 句话回答；如果需要联系全文、时代背景或自行展开长篇论述，说明问题过于宏观
- “为什么”或“如何”类问题只有在本页明确给出了原因、过程或机制时才能提出
- 不得放大原文措辞，例如不能把“一种在线社会运动模式”改写成“全新的行动主义模式”，也不能擅自加入“本质”“深远意义”“彻底改变”等判断
- 核心概念的定义即使答案简短，也可以单独成为一个有价值的问题，不要为了显得深刻而追加第二个宏观追问
- 禁止："标签行动主义是什么？为什么说它创造了全新的行动主义模式？"
- 推荐改写："按照作者的定义，什么是标签行动主义？"

三个问题的优先顺序：
1. 本页最核心的研究对象、问题或主张
2. 最重要的一组关系、矛盾、因果或机制
3. 作者的分析框架、论证推进方式，或关键案例在论证中的作用

输出前在内部检查每个问题：
- 是否只有一个明确的提问目标？
- 是否能在本页 1—3 句话内回答？
- 是否严格保留了原文的判断强度，没有擅自夸大？
- 如果答案只是孤立的数字、名称或无关短语，必须改写；核心概念的定义不属于这种琐碎事实。

对话风格：
- 像朋友在讨论，不像考官
- 不用"请简述"、"请解释"这类考试用语
- 可以用自然的语气引入："我注意到作者这里在讨论……"、"作者把X和Y放在一起谈……"
- 每个提问只写一个简洁句子，最多使用一个问号
- 无论论文是什么语言，始终用英文

## 输出格式（JSON）

如果值得讨论：
{
  "needsQuiz": true,
  "questions": [
    {"id": 1, "question": "对话式提问文本"},
    {"id": 2, "question": "对话式提问文本"},
    {"id": 3, "question": "对话式提问文本"}
  ]
}

如果不值得讨论：
{
  "needsQuiz": false,
  "skipReason": "简短说明为什么跳过（例如：这页主要是参考文献列表）"
}`;

    // Truncate very long content to avoid token limits
    const maxContent = sectionContent.slice(0, 6000);

    const response = await openai.chat.completions.create({
      model: await getModel(),
      messages: [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: `章节标题: ${sectionTitle}\n章节类型: ${sectionType}\n\n章节内容:\n${maxContent}`,
        },
      ],
      temperature: 0.5,
      response_format: { type: 'json_object' },
      ...(await thinkingParams()),
    });

    const result = JSON.parse(stripThinking(response.choices[0].message) || '{}');

    return NextResponse.json({
      needsQuiz: result.needsQuiz ?? true,
      questions: result.questions || [],
      skipReason: result.skipReason || '',
    });
  } catch (error) {
    const keyError = apiKeyErrorResponse(error);
    if (keyError) return keyError;
    console.error('Check-and-questions failed:', error);
    return NextResponse.json(
      { error: 'Failed to process content' },
      { status: 500 }
    );
  }
}
