export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface CompletionRequest {
  model: string;
  messages: ChatMessage[];
  temperature: number;
}

export interface LLMProvider {
  complete(req: CompletionRequest): Promise<{ text: string }>;
}

export class OpenAiProvider implements LLMProvider {
  async complete(req: CompletionRequest): Promise<{ text: string }> {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${process.env.OPENAI_API_KEY ?? ''}`,
      },
      body: JSON.stringify(req),
    });
    if (!res.ok) throw new Error(`OpenAI answered ${res.status}`);
    const json = (await res.json()) as { choices: { message: { content: string } }[] };
    return { text: json.choices[0]?.message.content ?? '' };
  }
}
