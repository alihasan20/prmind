const express = require('express');
const NodeCache = require('node-cache');
const { fetchPRData } = require('../services/github');
const { reviewPR, reviewPRStream } = require('../services/claude');

const router = express.Router();

// Cache reviews for 5 minutes (keyed by PR URL)
const cache = new NodeCache({ stdTTL: 300 });

/**
 * POST /api/review
 * Body: { url: string, stream?: boolean }
 * Returns: full review JSON
 */
router.post('/review', async (req, res, next) => {
  try {
    const { url, stream = false } = req.body;

    if (!url || typeof url !== 'string') {
      return res.status(400).json({ error: 'url is required' });
    }

    // Validate GitHub PR URL format
    if (!/github\.com\/[^/]+\/[^/]+\/pull\/\d+/.test(url)) {
      return res.status(400).json({ error: 'Invalid GitHub PR URL. Expected: https://github.com/owner/repo/pull/123' });
    }

    // Check cache
    const cached = cache.get(url);
    if (cached) {
      console.log('[Cache HIT]', url);
      return res.json({ ...cached, cached: true });
    }

    console.log('[Review]', url);

    // Fetch PR data from GitHub
    const prData = await fetchPRData(url);

    if (stream) {
      // Streaming mode — SSE
      await reviewPRStream(prData, res);
    } else {
      // Non-streaming mode — full JSON response
      const review = await reviewPR(prData);

      // Attach file metadata from GitHub
      const result = { ...review, files: prData.files, prTitle: prData.title };

      // Cache result
      cache.set(url, result);

      res.json(result);
    }
  } catch (err) {
    if (err.response?.status === 404) {
      return res.status(404).json({ error: 'PR not found. Make sure the repo is public and the PR number is correct.' });
    }
    if (err.response?.status === 403) {
      return res.status(403).json({ error: 'GitHub rate limit exceeded. Add a GITHUB_TOKEN to increase limits.' });
    }
    next(err);
  }
});

/**
 * GET /api/review/stream?url=...
 * SSE endpoint for streaming review
 */
router.get('/review/stream', async (req, res, next) => {
  try {
    const { url } = req.query;
    if (!url) return res.status(400).json({ error: 'url query param required' });

    const prData = await fetchPRData(decodeURIComponent(url));
    await reviewPRStream(prData, res);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
