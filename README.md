# PRMind — AI-Powered GitHub PR Reviewer

> Drop a GitHub PR URL. Get a senior engineer's code review in seconds.

PRMind uses Claude (claude-sonnet-4-20250514) to analyze GitHub Pull Requests and return structured code reviews: issues by severity, security flags, performance notes, quality score, and a final verdict.

---

## Demo

[Live Demo → prmind.vercel.app](#) | [Backend API → prmind-api.railway.app](#)

---

## Features

- **Instant AI Reviews** — Claude analyzes the full PR diff and returns structured feedback
- **Severity Classification** — Critical / Medium / Minor issues with line numbers
- **Security Scanning** — Automatic detection of security anti-patterns
- **Quality Score** — 0–100 score with animated ring visualization
- **Streaming Support** — SSE endpoint streams review tokens in real time
- **Smart Caching** — Same PR reviewed twice returns cached result (saves API cost)
- **Rate Limiting** — 10 reviews/hour/IP to prevent abuse
- **Large PR Handling** — Auto-truncates diffs > 40,000 chars with a notice

---

## Architecture

```
┌─────────────────┐     POST /api/review      ┌─────────────────┐
│  React Frontend │ ─────────────────────────► │  Express API    │
│  (Vite + FM)    │ ◄───────────────────────── │  (Node.js)      │
└─────────────────┘     JSON Review Result     └────────┬────────┘
                                                        │
                                          ┌─────────────┼─────────────┐
                                          │             │             │
                                   ┌──────▼──────┐ ┌────▼────┐ ┌─────▼─────┐
                                   │ GitHub API  │ │  Cache  │ │  Claude   │
                                   │ (PR + diff) │ │ (5 min) │ │   API     │
                                   └─────────────┘ └─────────┘ └───────────┘
```

### Data Flow

1. User submits GitHub PR URL
2. Backend validates URL format
3. Checks in-memory cache (5 min TTL)
4. If cache miss: fetches PR metadata + file diffs from GitHub REST API
5. Builds structured prompt with diff context (truncated at 40k chars)
6. Sends to Claude claude-sonnet-4-20250514 with JSON output instruction
7. Parses + validates response JSON (auto-retries if malformed)
8. Caches result, returns to frontend
9. Frontend animates score ring + renders issues

---

## Tech Stack

| Layer | Tech |
|-------|------|
| Frontend | React 18, Vite, Framer Motion |
| Backend | Node.js, Express |
| AI | Anthropic Claude claude-sonnet-4-20250514 |
| Caching | node-cache (in-memory, upgradeable to Redis) |
| Rate Limiting | express-rate-limit |
| Deployment | Vercel (FE) + Railway (BE) |

---

## Getting Started

### Prerequisites
- Node.js 18+
- Anthropic API key (get one at console.anthropic.com)
- GitHub token (optional, increases rate limits from 60 to 5000 req/hr)

### Backend Setup

```bash
cd backend
npm install
cp .env.example .env
# Edit .env — add ANTHROPIC_API_KEY
npm run dev
# API running at http://localhost:3001
```

### Frontend Setup

```bash
cd frontend
npm install
npm run dev
# App running at http://localhost:5173
```

---

## API Reference

### POST /api/review

Review a GitHub Pull Request.

**Request:**
```json
{
  "url": "https://github.com/owner/repo/pull/42"
}
```

**Response:**
```json
{
  "summary": "This PR adds JWT authentication...",
  "score": 74,
  "verdict": "REQUEST_CHANGES",
  "issues": [
    {
      "severity": "critical",
      "file": "middleware/auth.ts",
      "line": 34,
      "description": "Session secret has hardcoded fallback value",
      "suggestion": "Remove fallback: if (!process.env.SECRET) throw new Error(...)"
    }
  ],
  "positives": ["Good TypeScript types", "Redis TTL correctly configured"],
  "security_flags": ["Missing CSRF protection"],
  "performance_notes": [],
  "files": [{ "name": "middleware/auth.ts", "changes": "+124 -89" }],
  "prTitle": "refactor: migrate to session auth",
  "cached": false
}
```

---

## AI Prompting Strategy

The core prompt is a structured instruction that forces Claude to output only valid JSON:

```
You are a senior software engineer...
Return ONLY this JSON structure (no markdown, no explanation):
{
  "summary": "...",
  "score": <0-100>,
  "verdict": "APPROVE" | "REQUEST_CHANGES" | "NEEDS_DISCUSSION",
  "issues": [...],
  ...
}
```

**Key techniques used:**
- System prompt separates persona from task
- Output schema defined inline in the prompt
- Explicit instruction: "no preamble, no markdown fences"
- Auto-retry with correction prompt if JSON parsing fails
- Token limit set conservatively (2000) — enough for detailed review, not enough to hallucinate endlessly

---

## Scalability Considerations

| Concern | Current Solution | At Scale |
|---------|-----------------|----------|
| Caching | node-cache (in-memory) | Redis with distributed invalidation |
| Rate limiting | Per-IP memory store | Redis-backed rate limiting |
| Large PRs | Truncate at 40k chars | Chunk by file + parallel Claude calls |
| Cost | Cache same PR for 5 min | Cache by PR SHA — persists until PR changes |
| Concurrent users | Single Express instance | Multiple workers + load balancer |

---

## Future Roadmap

- [ ] GitHub App — auto-post review as PR comment
- [ ] Team dashboard — track code quality trends
- [ ] Custom rules — org-specific coding standards
- [ ] Slack/Teams notifications
- [ ] Multi-model support (compare Claude vs GPT-4 reviews)
- [ ] PR comparison — before/after quality scoring

---

## License

MIT
