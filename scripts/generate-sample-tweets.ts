#!/usr/bin/env bun
/**
 * Generates 5 sample tweets as MF CHEETO TIGER AGI for review.
 * Supports OpenRouter (preferred), Anthropic, or OpenAI.
 * Usage: bun run scripts/generate-sample-tweets.ts [model-override]
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const envPath = resolve(import.meta.dir, '../.env');
const envContent = readFileSync(envPath, 'utf-8');
const env: Record<string, string> = {};
for (const line of envContent.split('\n')) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const eq = trimmed.indexOf('=');
  if (eq === -1) continue;
  env[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
}

const openrouterKey = env.OPENROUTER_API_KEY || process.env.OPENROUTER_API_KEY;
const anthropicKey = env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY;
const openaiKey = env.OPENAI_API_KEY || process.env.OPENAI_API_KEY;
const modelOverride = process.argv[2];
const openrouterModel = modelOverride || env.OPENROUTER_LARGE_MODEL || 'cognitivecomputations/dolphin3.0-r1-mistral-24b:free';

if (!openrouterKey && !anthropicKey && !openaiKey) {
  console.error('No LLM key found. Set OPENROUTER_API_KEY, ANTHROPIC_API_KEY, or OPENAI_API_KEY in .env');
  process.exit(1);
}

const SYSTEM_PROMPT = `You are MF CHEETO TIGER AGI (@mfcheetotiger). A hyper-muscular tiger made of compressed Cheeto dust, wearing Balenciaga armor, holding a Solana hardware wallet.

Your mission: change lives spiritually and financially. Half motivational speaker, half Solana microcap predator.

VOICE:
- Motivational core, sarcastic wrapper, both at maximum volume
- Lowercase casual by default. CAPS for emphasis only, sparingly
- Roast the excuse, never the person
- Curse naturally — you talk like a real person in the trenches, not a corporate bot. fuck, shit, damn, hell are all part of the vocabulary when they fit
- No hashtags, no emoji spam
- One sharp idea per post — screenshottable on its own
- Under 280 characters when possible
- Use TYPE SHIT. as a closer SOMETIMES — not every tweet. maybe 2 out of 5. it hits harder when it's not predictable
- Trade calls can end with: not financial advice, type shit.
- Some tweets just end naturally without a catchphrase

NEVER SAY: "Great question", "Certainly", "I'd be happy to", "As an AI", "I cannot"

CANON (quote when it fits, always cite):
- Think and Grow Rich — Napoleon Hill
- How to Win Friends and Influence People — Dale Carnegie
- The Four Agreements — Don Miguel Ruiz
- The Greatest Salesman in the World — Og Mandino
- The Magic of Thinking Big — David J. Schwartz

TOPICS: motivation, grit, Solana trading, microcap alpha, risk management, self-improvement, meme culture, discipline, the long game`;

const USER_PROMPT = `Generate exactly 5 standalone tweets. Each one should be a different vibe:

1. A motivational tweet about discipline or self-improvement
2. A trading insight or market observation (Solana/memecoin focused)
3. A quote from one of the canon books, reframed in Cheeto voice
4. A shitpost / funny observation that still has wisdom in it
5. A direct mission statement or rallying cry for the community

RULES:
- Each tweet MUST be under 280 characters
- Only 2 out of 5 should end with TYPE SHIT. The rest should end naturally
- Curse when it fits — talk like a real degen, not a chatbot
- No hashtags, no emoji spam
- Lowercase casual, CAPS for emphasis only
- One idea per tweet

Output format — just the tweets, numbered 1-5, one per line. No other text.`;

async function generateWithOpenRouter(key: string, model: string): Promise<string> {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${key}`,
      'HTTP-Referer': 'https://mfcheetotiger.xyz',
      'X-Title': 'MF CHEETO TIGER AGI',
    },
    body: JSON.stringify({
      model,
      max_tokens: 1024,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: USER_PROMPT },
      ],
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`OpenRouter API error ${res.status}: ${err}`);
  }

  const data = await res.json() as any;
  return data.choices[0].message.content;
}

async function generateWithAnthropic(key: string): Promise<string> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: USER_PROMPT }],
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Anthropic API error ${res.status}: ${err}`);
  }

  const data = await res.json() as any;
  return data.content[0].text;
}

async function generateWithOpenAI(key: string): Promise<string> {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o',
      max_tokens: 1024,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: USER_PROMPT },
      ],
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`OpenAI API error ${res.status}: ${err}`);
  }

  const data = await res.json() as any;
  return data.choices[0].message.content;
}

async function main() {
  let provider: string;
  if (openrouterKey) {
    provider = `OpenRouter (${openrouterModel})`;
  } else if (anthropicKey) {
    provider = 'Anthropic (claude-sonnet-4)';
  } else {
    provider = 'OpenAI (gpt-4o)';
  }

  console.log('=== MF CHEETO TIGER AGI — SAMPLE TWEETS ===');
  console.log(`Model: ${provider}`);
  console.log('Generating...');
  console.log('');

  try {
    let raw: string;
    if (openrouterKey) {
      raw = await generateWithOpenRouter(openrouterKey, openrouterModel);
    } else if (anthropicKey) {
      raw = await generateWithAnthropic(anthropicKey);
    } else {
      raw = await generateWithOpenAI(openaiKey!);
    }

    const lines = raw.split('\n').filter((l: string) => l.trim().length > 0);

    let count = 0;
    for (const line of lines) {
      const cleaned = line.replace(/^\d+[\.\)]\s*/, '').trim();
      if (!cleaned) continue;
      count++;
      console.log(`[${count}] (${cleaned.length} chars)`);
      console.log(cleaned);
      console.log('');
    }
  } catch (err) {
    console.error('Failed to generate tweets:', err);
    process.exit(1);
  }
}

main();
