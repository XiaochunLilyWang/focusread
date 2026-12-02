import { NextResponse } from 'next/server';
import { serverHasKey } from '@/lib/openai';

/** Tells the browser whether visitors must bring their own API key. */
export async function GET() {
  return NextResponse.json({ serverHasKey: serverHasKey() });
}
