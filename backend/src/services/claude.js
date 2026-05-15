const Anthropic = require('@anthropic-ai/sdk');

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const SYSTEM_PROMPT = `You are a senior software engineer with 10+ years of experience performing thorough code reviews.
You review pull requests with a focus on: correctness, security, performance, maintainability, and best practices.
You are direct, specific, and always give actionable suggestions — not vague advice.
You always respond ONLY with a valid JSON object. No preamble, no markdown fences, no extra text.`;

/**
 * Builds the review prompt from PR data
 */
function buildPrompt(prData) {
  return `Review this GitHub Pull Request and return a JSON code review.

PR Title: ${prData.title}
Author: ${prData.author}
Branch: ${prData.head} → ${prData.base}
Files changed: ${prData.changedFiles} (+${prData.additions} -${prData.deletions})

Description:
${prData.description}

Diff:
${prData.diff}

Return ONLY this JSON structure (no markdown, no explanation):
{
  "summary": "2-3 sentence summary of what this PR does and its overall quality",
  "score": <integer 0-100 representing overall code quality>,
  "verdict": "APPROVE" | "REQUEST_CHANGES" | "NEEDS_DISCUSSION",
  "issues": [
    {
      "severity": "critical" | "medium" | "minor",
      "file": "<filename>",
      "line": <line number or null>,
      "description": "Clear description of the problem",
      "suggestion": "Specific, concrete fix with example code if applicable"
    }
  ],
  "positives": ["List of things done well"],
  "security_flags": ["Any security concerns — empty array if none"],
  "performance_notes": ["Performance observations — empty array if none"]
}

Rules:
- Be specific. Reference actual line numbers and code from the diff.
- Score 90-100 = excellent, 70-89 = good, 50-69 = needs work, 0-49 = significant issues.
- If you find 0 critical issues and the code is clean, score 85+.
- Return valid JSON only.`;
}

/**
 * Non-streaming review (simpler, returns full JSON)
 */
async function reviewPR(prData) {
  const message = await client.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 2000,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: buildPrompt(prData) }],
  });

  const raw = message.content[0].text.trim();

  // Strip accidental markdown fences if present
  const clean = raw.replace(/^```json\n?/, '').replace(/\n?```$/, '').trim();

  let parsed;
  try {
    parsed = JSON.parse(clean);
  } catch {
    // If JSON parse fails, retry with correction prompt
    const correction = await client.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2000,
      system: SYSTEM_PROMPT,
      messages: [
        { role: 'user', content: buildPrompt(prData) },
        { role: 'assistant', content: raw },
        { role: 'user', content: 'Your response was not valid JSON. Return only the JSON object, nothing else.' },
      ],
    });
    parsed = JSON.parse(correction.content[0].text.trim());
  }

  return parsed;
}

/**
 * Streaming review — streams tokens via SSE
 * Caller passes res (Express response) to write SSE events to
 */
async function reviewPRStream(prData, res) {
  // Set SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const send = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  send('status', { message: 'Connecting to Claude...' });

  let fullText = '';

  try {
    const stream = await client.messages.stream({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2000,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: buildPrompt(prData) }],
    });

    for await (const chunk of stream) {
      if (chunk.type === 'content_block_delta' && chunk.delta.type === 'text_delta') {
        const token = chunk.delta.text;
        fullText += token;
        send('token', { token });
      }
    }

    // Parse complete JSON
    const clean = fullText.replace(/^```json\n?/, '').replace(/\n?```$/, '').trim();
    const review = JSON.parse(clean);
    send('done', { review });
  } catch (err) {
    send('error', { message: err.message });
  } finally {
    res.end();
  }
}

module.exports = { reviewPR, reviewPRStream };
