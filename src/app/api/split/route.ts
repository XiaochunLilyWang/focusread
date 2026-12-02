import { NextRequest, NextResponse } from 'next/server';
import { samplePaper } from '@/data/sample-paper';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { text } = body;

    // MVP: if no text provided or text matches sample, return sample paper
    // In production, this would call LLM to intelligently split the paper
    if (!text || text.trim().length < 100) {
      return NextResponse.json({ paper: samplePaper });
    }

    // For now, return sample paper regardless (mock split)
    // TODO: implement real LLM-based splitting
    const paper = {
      ...samplePaper,
      id: `paper-${Date.now()}`,
    };

    return NextResponse.json({ paper });
  } catch {
    return NextResponse.json(
      { error: 'Failed to process paper' },
      { status: 500 }
    );
  }
}
