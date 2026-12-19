import { OpenAiProvider, type LLMProvider } from './llm.js';
import { buildMessages, type PullRequest } from './prompt.js';

export type Risk = 'low' | 'medium' | 'high';

export interface Classification {
  risk: Risk;
  areas: string[];
  attempts: number;
}

export class ClassificationError extends Error {
  constructor(readonly lastAnswer: string) {
    super('The model did not return a valid classification');
    this.name = 'ClassificationError';
  }
}

const MODEL = 'gpt-4.1-mini';
const MAX_ATTEMPTS = 2;
const RISKS: readonly string[] = ['low', 'medium', 'high'];

function parseAnswer(text: string): { risk: Risk; areas: string[] } | null {
  const json = text.replace(/^```(?:json)?\s*|\s*```$/g, '');
  try {
    const value = JSON.parse(json) as { risk?: unknown; areas?: unknown };
    if (typeof value.risk !== 'string' || !RISKS.includes(value.risk)) return null;
    if (!Array.isArray(value.areas) || value.areas.some((a) => typeof a !== 'string')) return null;
    return { risk: value.risk as Risk, areas: [...new Set(value.areas as string[])].sort() };
  } catch {
    return null;
  }
}

export async function classifyPullRequest(
  pr: PullRequest,
  llm: LLMProvider = new OpenAiProvider(),
): Promise<Classification> {
  const messages = buildMessages(pr);
  let text = '';
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    ({ text } = await llm.complete({ model: MODEL, messages: [...messages], temperature: 0 }));
    const answer = parseAnswer(text);
    if (answer) {
      const risk = pr.files.some((f) => f.includes('/migrations/')) ? 'high' : answer.risk;
      return { ...answer, risk, attempts: attempt };
    }
    messages.push(
      { role: 'assistant', content: text },
      { role: 'user', content: 'That was not valid. Answer with the JSON object only.' },
    );
  }
  throw new ClassificationError(text);
}
