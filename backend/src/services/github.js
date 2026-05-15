const axios = require('axios');

const GITHUB_API = 'https://api.github.com';
const MAX_DIFF_CHARS = 40000; // ~10k tokens

/**
 * Parses a GitHub PR URL into { owner, repo, number }
 */
function parsePRUrl(url) {
  const match = url.match(/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/);
  if (!match) throw Object.assign(new Error('Invalid GitHub PR URL'), { status: 400 });
  return { owner: match[1], repo: match[2], number: parseInt(match[3]) };
}

/**
 * Fetches PR metadata + file diffs from GitHub REST API
 */
async function fetchPRData(prUrl) {
  const { owner, repo, number } = parsePRUrl(prUrl);

  const headers = {
    Accept: 'application/vnd.github.v3+json',
    'User-Agent': 'PRMind/1.0',
    ...(process.env.GITHUB_TOKEN && {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
    }),
  };

  // Parallel fetch: PR info + files
  const [prRes, filesRes] = await Promise.all([
    axios.get(`${GITHUB_API}/repos/${owner}/${repo}/pulls/${number}`, { headers }),
    axios.get(`${GITHUB_API}/repos/${owner}/${repo}/pulls/${number}/files`, {
      headers,
      params: { per_page: 30 },
    }),
  ]);

  const pr = prRes.data;
  const files = filesRes.data;

  // Build diff string — truncate if too large to avoid token overflow
  let diffContent = '';
  for (const file of files) {
    if (!file.patch) continue;
    const chunk = `\n\n### ${file.filename} (+${file.additions} -${file.deletions})\n${file.patch}`;
    if (diffContent.length + chunk.length > MAX_DIFF_CHARS) {
      diffContent += `\n\n### [remaining ${files.length - files.indexOf(file)} files truncated — too large]`;
      break;
    }
    diffContent += chunk;
  }

  return {
    title: pr.title,
    description: pr.body || '(no description)',
    author: pr.user.login,
    base: pr.base.ref,
    head: pr.head.ref,
    additions: pr.additions,
    deletions: pr.deletions,
    changedFiles: pr.changed_files,
    files: files.map((f) => ({
      name: f.filename,
      changes: `+${f.additions} -${f.deletions}`,
      status: f.status,
    })),
    diff: diffContent,
  };
}

module.exports = { fetchPRData, parsePRUrl };
