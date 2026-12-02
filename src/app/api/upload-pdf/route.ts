import { ENGLISH_OUTPUT_RULE } from '@/lib/ai-language';
import { NextRequest, NextResponse } from 'next/server';
import PDFParser from 'pdf2json';
import { getOpenAI, getModel, thinkingParams, stripThinking , apiKeyErrorResponse } from '@/lib/openai';

type SectionType = 'abstract' | 'introduction' | 'literature_review' | 'method' | 'finding' | 'conclusion';

interface SectionDraft {
  title: string;
  type: SectionType;
  content: string;
}

interface ParsedPaper {
  title: string;
  authors: string;
  sections: SectionDraft[];
  rawText: string;
}

// Common section title patterns (English and Chinese)
const SECTION_PATTERNS: { pattern: RegExp; type: SectionType; defaultTitle: string }[] = [
  { pattern: /^(abstract|摘要)/i, type: 'introduction', defaultTitle: '摘要' },
  { pattern: /^(introduction|引言|绪论|1\.?\s*introduction)/i, type: 'introduction', defaultTitle: '引言' },
  { pattern: /^(literature\s*review|文献综述|related\s*work|相关工作|2\.?\s*(literature|related))/i, type: 'literature_review', defaultTitle: '文献综述' },
  { pattern: /^(method|研究方法|方法论|methodology|3\.?\s*method)/i, type: 'method', defaultTitle: '研究方法' },
  { pattern: /^(result|finding|研究结果|研究发现|实验结果|4\.?\s*(result|finding))/i, type: 'finding', defaultTitle: '研究发现' },
  { pattern: /^(discussion|讨论|分析|5\.?\s*discussion)/i, type: 'finding', defaultTitle: '讨论' },
  { pattern: /^(conclusion|结论|总结|研究结论|6\.?\s*conclusion)/i, type: 'conclusion', defaultTitle: '结论' },
];

function detectSectionType(line: string): { type: SectionType; title: string } | null {
  const trimmed = line.trim();
  if (trimmed.length === 0 || trimmed.length > 100) return null;

  for (const { pattern, type, defaultTitle } of SECTION_PATTERNS) {
    if (pattern.test(trimmed)) {
      const title = trimmed.replace(/^\d+\.?\s*/, '').trim() || defaultTitle;
      return { type, title };
    }
  }
  return null;
}

function isLikelySectionHeading(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length === 0 || trimmed.length > 80) return false;

  if (detectSectionType(trimmed)) return true;
  if (/^\d+(\.\d+)?\.?\s+\S/.test(trimmed) && trimmed.length < 60) return true;
  if (/^[A-Z\s]+$/.test(trimmed) && trimmed.length > 3 && trimmed.length < 50) return true;

  return false;
}

function splitIntoSections(text: string): SectionDraft[] {
  const lines = text.split('\n');
  const sectionBoundaries: { lineIdx: number; title: string; type: SectionType }[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (isLikelySectionHeading(line)) {
      const detected = detectSectionType(line);
      const title = detected?.title || line.trim().replace(/^\d+(\.\d+)?\.?\s*/, '');
      const type = detected?.type || 'literature_review';
      sectionBoundaries.push({ lineIdx: i, title, type });
    }
  }

  if (sectionBoundaries.length < 2) {
    return fallbackSplit(text);
  }

  const sections: SectionDraft[] = [];
  for (let i = 0; i < sectionBoundaries.length; i++) {
    const start = sectionBoundaries[i].lineIdx + 1;
    const end = i < sectionBoundaries.length - 1 ? sectionBoundaries[i + 1].lineIdx : lines.length;
    const content = lines.slice(start, end).join('\n').trim();

    if (content.length < 20) continue;

    sections.push({
      title: sectionBoundaries[i].title,
      type: sectionBoundaries[i].type,
      content,
    });
  }

  if (sections.length < 2) {
    return fallbackSplit(text);
  }

  return sections;
}

function fallbackSplit(text: string): SectionDraft[] {
  const paragraphs = text.split(/\n\s*\n/).filter(p => p.trim().length > 0);

  if (paragraphs.length < 3) {
    return [{ title: 'Full Text', type: 'introduction', content: text.trim() }];
  }

  const chunkCount = Math.min(5, Math.max(3, Math.ceil(paragraphs.length / 4)));
  const chunkSize = Math.ceil(paragraphs.length / chunkCount);
  const types: SectionType[] = ['introduction', 'literature_review', 'method', 'finding', 'conclusion'];
  const titles = ['Introduction', 'Literature Review', 'Methods', 'Findings', 'Conclusion'];

  const sections: SectionDraft[] = [];
  for (let i = 0; i < chunkCount; i++) {
    const start = i * chunkSize;
    const end = Math.min(start + chunkSize, paragraphs.length);
    const content = paragraphs.slice(start, end).join('\n\n').trim();

    if (content.length < 20) continue;

    sections.push({
      title: titles[i] || `Section ${i + 1}`,
      type: types[i] || 'literature_review',
      content,
    });
  }

  return sections;
}

function extractTitleAndAuthors(text: string): { title: string; authors: string } {
  const lines = text.split('\n').filter(l => l.trim().length > 0);

  let title = '';
  let authors = '';

  if (lines.length > 0) {
    const firstFew = lines.slice(0, 5);
    const longestLine = firstFew.reduce((a, b) => a.length > b.length ? a : b);
    title = longestLine.trim();
  }

  if (lines.length > 1) {
    const secondLine = lines[1].trim();
    if (secondLine.length < 200 && (/,|and|、|，/.test(secondLine) || /^[A-Z][a-z]+\s+[A-Z]/.test(secondLine))) {
      authors = secondLine;
    }
  }

  return { title, authors };
}

function extractTextFromPDF(buffer: Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const pdfParser = new PDFParser();

    pdfParser.on('pdfParser_dataError', (errData: any) => {
      reject(new Error(errData.parserError || 'PDF 解析失败'));
    });

    pdfParser.on('pdfParser_dataReady', (pdfData: any) => {
      try {
        let fullText = '';
        for (const page of pdfData.Pages) {
          let lastY = -1;
          for (const text of page.Texts) {
            const rawStr = text.R.map((r: any) => r.T).join('');
            let decoded: string;
            try {
              decoded = decodeURIComponent(rawStr);
            } catch {
              decoded = rawStr;
            }

            // Use Y position to detect line changes
            const currentY = text.y || 0;
            if (lastY >= 0 && currentY !== lastY) {
              // New line in the PDF
              fullText += '\n';
            } else if (lastY >= 0 && currentY === lastY) {
              // Same line, add space between runs
              fullText += ' ';
            }
            fullText += decoded;
            lastY = currentY;
          }
          fullText += '\n\n'; // Page break
        }
        resolve(fullText.trim());
      } catch (e) {
        reject(e);
      }
    });

    pdfParser.parseBuffer(buffer);
  });
}

async function refineSectionsWithLLM(rawText: string, ruleBasedSections: SectionDraft[]): Promise<SectionDraft[]> {
  try {
    const openai = await getOpenAI();

    // Truncate raw text to avoid token limits (~8000 chars ≈ ~2500 tokens)
    const truncatedText = rawText.slice(0, 8000);

    const systemPrompt = ENGLISH_OUTPUT_RULE + `你是一个学术论文结构分析助手。用户会提供一篇论文的全文文本。

你的任务：
1. 识别论文中的所有章节标题
2. 为每个章节确定正确的类型
3. 返回每个章节标题的开头几个字（用于在原文中定位）

论文常见结构：摘要(Abstract) → 引言(Introduction) → 文献综述(Literature Review) → 研究方法(Method) → 研究结果(Results/Findings) → 讨论(Discussion) → 结论(Conclusion)

注意：
- 文本可能是从PDF提取的，格式可能不完美
- 章节标题可能是英文或中文
- 忽略 "References"/"参考文献"/"Acknowledgments" 等末尾部分
- 每个章节至少要有实质内容，不要拆分太细

输出 JSON 格式：
{"sections": [{"title": "章节标题", "type": "类型", "heading_snippet": "该章节标题在原文中出现的完整文本行"}]}

type 必须是以下之一：introduction, literature_review, method, finding, conclusion`;

    const userPrompt = `请分析以下论文文本的章节结构：

${truncatedText}

请输出章节结构（JSON）：`;

    const completion = await openai.chat.completions.create({
      model: await getModel(),
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.3,
      ...(await thinkingParams()),
    });

    const responseText = stripThinking(completion.choices[0].message);
    const parsed = JSON.parse(responseText);
    const llmSections: { title: string; type: string; heading_snippet?: string }[] = parsed.sections || [];

    if (!Array.isArray(llmSections) || llmSections.length === 0) {
      throw new Error('LLM returned empty sections');
    }

    // Use LLM-identified headings to split the full text
    const sections: SectionDraft[] = [];
    for (let i = 0; i < llmSections.length; i++) {
      const s = llmSections[i];
      const heading = (s.heading_snippet || s.title || '').trim();
      
      // Find this heading in the raw text
      const startIdx = heading ? rawText.indexOf(heading) : -1;
      
      if (startIdx === -1 && i === 0) {
        // First section not found by heading, start from beginning
        const nextHeading = i + 1 < llmSections.length ? (llmSections[i + 1].heading_snippet || llmSections[i + 1].title || '').trim() : '';
        const endIdx = nextHeading ? rawText.indexOf(nextHeading) : rawText.length;
        const content = rawText.slice(0, endIdx).trim();
        if (content.length >= 20) {
          sections.push({
            title: s.title || 'Untitled Section',
            type: validateType(s.type),
            content,
          });
        }
      } else if (startIdx !== -1) {
        // Found heading, content starts after the heading line
        const afterHeading = rawText.indexOf('\n', startIdx);
        const contentStart = afterHeading !== -1 ? afterHeading + 1 : startIdx + heading.length;
        
        // Find next section's heading
        const nextHeading = i + 1 < llmSections.length ? (llmSections[i + 1].heading_snippet || llmSections[i + 1].title || '').trim() : '';
        const endIdx = nextHeading ? rawText.indexOf(nextHeading, contentStart) : rawText.length;
        
        const content = rawText.slice(contentStart, endIdx === -1 ? rawText.length : endIdx).trim();
        if (content.length >= 20) {
          sections.push({
            title: s.title || 'Untitled Section',
            type: validateType(s.type),
            content,
          });
        }
      }
    }

    if (sections.length >= 2) {
      return sections;
    }

    // LLM splitting didn't work well, fallback to rule-based
    console.log('LLM returned too few valid sections, falling back to rule-based');
    return ruleBasedSections;

  } catch (error) {
    console.error('LLM refinement failed, using rule-based result:', error);
    return ruleBasedSections;
  }
}

function validateType(t: string): SectionType {
  const valid: SectionType[] = ['abstract', 'introduction', 'literature_review', 'method', 'finding', 'conclusion'];
  return valid.includes(t as SectionType) ? (t as SectionType) : 'literature_review';
}

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });
    }

    if (!file.name.toLowerCase().endsWith('.pdf')) {
      return NextResponse.json({ error: 'Please upload a PDF file' }, { status: 400 });
    }

    if (file.size > 20 * 1024 * 1024) {
      return NextResponse.json({ error: 'The file must be smaller than 20 MB' }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const text = await extractTextFromPDF(buffer);

    if (!text || text.trim().length < 50) {
      return NextResponse.json({
        error: 'No readable text was found. This may be a scanned PDF. Please paste the text instead.',
        text: '',
      }, { status: 400 });
    }

    const { title, authors } = extractTitleAndAuthors(text);
    const ruleBasedSections = splitIntoSections(text);

    // Refine with LLM
    const sections = await refineSectionsWithLLM(text, ruleBasedSections);

    const result: ParsedPaper = {
      title: title || file.name.replace(/\.pdf$/i, ''),
      authors,
      sections,
      rawText: text.slice(0, 5000),
    };

    return NextResponse.json(result);
  } catch (error) {
    const keyError = apiKeyErrorResponse(error);
    if (keyError) return keyError;
    console.error('PDF upload error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({
      error: `Could not process the PDF: ${errorMessage}`,
    }, { status: 500 });
  }
}
