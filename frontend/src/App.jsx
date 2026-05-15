import { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import './App.css';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';

// ── Score Ring ─────────────────────────────────────────────────
function ScoreRing({ score }) {
  const r = 30, c = 188;
  const offset = c - (score / 100) * c;
  const color = score >= 80 ? '#22d3a5' : score >= 60 ? '#f5c842' : '#ff6b6b';
  return (
    <div className="score-ring-wrap">
      <svg className="score-ring" width="72" height="72" viewBox="0 0 72 72">
        <circle className="ring-bg" cx="36" cy="36" r={r} />
        <motion.circle
          className="ring-fg"
          cx="36" cy="36" r={r}
          stroke={color}
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: 1.2, ease: [0.34, 1.56, 0.64, 1] }}
        />
      </svg>
      <div className="score-num">{score}</div>
    </div>
  );
}

// ── Verdict Badge ──────────────────────────────────────────────
function VerdictBadge({ verdict }) {
  const map = {
    APPROVE: { cls: 'approve', label: 'APPROVE' },
    REQUEST_CHANGES: { cls: 'changes', label: 'REQUEST CHANGES' },
    NEEDS_DISCUSSION: { cls: 'discuss', label: 'NEEDS DISCUSSION' },
  };
  const { cls, label } = map[verdict] || map.NEEDS_DISCUSSION;
  return <span className={`verdict ${cls}`}>{label}</span>;
}

// ── Issue Card ─────────────────────────────────────────────────
function IssueCard({ issue }) {
  const [open, setOpen] = useState(false);
  return (
    <motion.div
      className={`issue-card ${issue.severity}`}
      onClick={() => setOpen(!open)}
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <div className="issue-top">
        <span className={`sev-badge ${issue.severity}`}>{issue.severity}</span>
        <span className="issue-file">{issue.file}{issue.line ? `:${issue.line}` : ''}</span>
      </div>
      <div className="issue-desc">{issue.description}</div>
      <AnimatePresence>
        {open && (
          <motion.div
            className="issue-suggest"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            {issue.suggestion}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ── Loading Steps ──────────────────────────────────────────────
const STEPS = [
  'Parsing PR URL...',
  'Fetching GitHub diff...',
  'Sending to Claude...',
  'Analyzing code patterns...',
  'Generating review...',
];

function LoadingState({ step }) {
  return (
    <motion.div className="loading-state" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className="loading-dots">
        {[0, 1, 2].map(i => (
          <motion.div
            key={i}
            className="dot"
            animate={{ opacity: [0.3, 1, 0.3], scale: [0.8, 1, 0.8] }}
            transition={{ duration: 1.2, delay: i * 0.2, repeat: Infinity }}
          />
        ))}
      </div>
      <div className="loading-step">{STEPS[step] || STEPS[STEPS.length - 1]}</div>
    </motion.div>
  );
}

// ── Main App ───────────────────────────────────────────────────
export default function App() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadStep, setLoadStep] = useState(0);
  const [review, setReview] = useState(null);
  const [error, setError] = useState('');
  const stepTimer = useRef(null);

  const startStepCycle = () => {
    let s = 0;
    setLoadStep(0);
    stepTimer.current = setInterval(() => {
      s = Math.min(s + 1, STEPS.length - 1);
      setLoadStep(s);
    }, 900);
  };

  const stopStepCycle = () => {
    clearInterval(stepTimer.current);
  };

  const handleReview = async () => {
    if (!url.trim()) { setError('Please enter a GitHub PR URL'); return; }
    if (!/github\.com\/[^/]+\/[^/]+\/pull\/\d+/.test(url)) {
      setError('Invalid URL. Expected: https://github.com/owner/repo/pull/42');
      return;
    }
    setError('');
    setReview(null);
    setLoading(true);
    startStepCycle();

    try {
      const res = await fetch(`${API_BASE}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Review failed');
      setReview(data);
    } catch (err) {
      setError(err.message);
    } finally {
      stopStepCycle();
      setLoading(false);
    }
  };

  return (
    <div className="app">
      {/* Header */}
      <header className="header">
        <div className="logo">
          <div className="logo-mark">PR</div>
          <span className="logo-text">PRMind</span>
          <span className="logo-badge">AI-powered</span>
        </div>
        <div className="tagline">// drop a github pr. get a senior engineer's review in seconds.</div>
      </header>

      {/* Input */}
      <div className="input-section">
        <div className="input-label">GitHub Pull Request URL</div>
        <div className="input-row">
          <input
            className="pr-input"
            value={url}
            onChange={e => setUrl(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !loading && handleReview()}
            placeholder="https://github.com/owner/repo/pull/42"
            aria-label="GitHub PR URL"
            disabled={loading}
          />
          <button
            className="review-btn"
            onClick={handleReview}
            disabled={loading}
            aria-label="Start PR review"
          >
            {loading ? 'Reviewing...' : 'Review PR →'}
          </button>
        </div>
        {error && (
          <motion.div
            className="error-box"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
          >
            {error}
          </motion.div>
        )}
      </div>

      {/* Loading */}
      <AnimatePresence>
        {loading && <LoadingState step={loadStep} />}
      </AnimatePresence>

      {/* Review Result */}
      <AnimatePresence>
        {review && (
          <motion.div
            className="result"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
          >
            {/* Score Header */}
            <div className="score-header">
              <ScoreRing score={review.score} />
              <div className="score-info">
                <h2>{review.prTitle || 'Pull Request Review'}</h2>
                <p>{review.summary}</p>
                <div className="meta-row">
                  <span className="meta-chip">📁 {review.files?.length || 0} files</span>
                  <span className="meta-chip">⚠️ {review.issues?.length || 0} issues</span>
                  <span className="meta-chip">✅ {review.positives?.length || 0} positives</span>
                  {review.cached && <span className="meta-chip cached">cached</span>}
                </div>
              </div>
              <VerdictBadge verdict={review.verdict} />
            </div>

            {/* Issues */}
            {review.issues?.length > 0 && (
              <div className="section">
                <div className="section-head">
                  <div className="section-title">Issues found</div>
                  <div className="section-count">{review.issues.length}</div>
                </div>
                <div className="issues-hint">click an issue to see the fix suggestion</div>
                {review.issues.map((issue, i) => (
                  <IssueCard key={i} issue={issue} />
                ))}
              </div>
            )}

            {/* Security */}
            {review.security_flags?.length > 0 && (
              <div className="section security-section">
                <div className="section-head">
                  <div className="section-title">🔒 Security flags</div>
                </div>
                {review.security_flags.map((flag, i) => (
                  <div key={i} className="positive-item" style={{ color: 'var(--red)' }}>
                    <div className="positive-dot" style={{ background: 'var(--red)' }} />
                    <span>{flag}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Positives */}
            {review.positives?.length > 0 && (
              <div className="section">
                <div className="section-head">
                  <div className="section-title">What's good</div>
                </div>
                {review.positives.map((pos, i) => (
                  <motion.div
                    key={i}
                    className="positive-item"
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.06 }}
                  >
                    <div className="positive-dot" />
                    <span>{pos}</span>
                  </motion.div>
                ))}
              </div>
            )}

            {/* Files */}
            {review.files?.length > 0 && (
              <div className="section">
                <div className="section-head">
                  <div className="section-title">Files reviewed</div>
                  <div className="section-count">{review.files.length}</div>
                </div>
                <div className="files-grid">
                  {review.files.map((f, i) => {
                    const ext = f.name.split('.').pop();
                    const icon = ['ts', 'tsx'].includes(ext) ? '🔷' : ['js', 'jsx'].includes(ext) ? '🟡' : '📄';
                    return (
                      <div key={i} className="file-chip">
                        <span>{icon}</span>
                        <span className="file-name">{f.name.split('/').pop()}</span>
                        <span className="file-changes">{f.changes}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
