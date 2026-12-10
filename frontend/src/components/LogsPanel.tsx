import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Loader2, RefreshCw, Search } from 'lucide-react';
import { api } from '../api';
import type { ExecutionLog, ExecutionStatus } from '../types';

const PAGE_SIZE = 25;

const STATUS_FILTERS: Array<'ALL' | ExecutionStatus> = [
  'ALL',
  'SUCCESS',
  'FAILED',
  'CONVERSATIONAL',
  'PENDING_CONFIRMATION',
  'CANCELLED',
];

export function LogsPanel() {
  const [logs, setLogs] = useState<ExecutionLog[]>([]);
  const [totalElements, setTotalElements] = useState<number>(0);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [filter, setFilter] = useState<'ALL' | ExecutionStatus>('ALL');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const loadPage = useCallback(async (targetPage: number, replace: boolean) => {
    if (replace) {
      setLoading(true);
    } else {
      setLoadingMore(true);
    }
    try {
      const res = await api.listLogsPaged(targetPage, PAGE_SIZE);
      setTotalElements(res.totalElements ?? 0);
      setPage(res.number ?? targetPage);
      setHasMore(!res.last);
      setLogs((prev) => {
        if (replace) return res.content ?? [];
        const seen = new Set(prev.map((item) => item.id));
        const next = (res.content ?? []).filter((item) => !seen.has(item.id));
        return [...prev, ...next];
      });
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    void loadPage(0, true);
  }, [loadPage]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || loading || loadingMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadPage(page + 1, false);
        }
      },
      { rootMargin: '220px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loading, loadingMore, page, loadPage]);

  const stats = useMemo(() => {
    const loaded = logs.length;
    const success = logs.filter((l) => l.status === 'SUCCESS').length;
    const failed = logs.filter((l) => l.status === 'FAILED').length;
    const avgMs = loaded > 0 ? Math.round(logs.reduce((acc, l) => acc + (l.durationMs || 0), 0) / loaded) : 0;
    return { total: totalElements || loaded, success, failed, avgMs };
  }, [logs, totalElements]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (filter !== 'ALL' && l.status !== filter) return false;
      if (!q) return true;
      return (
        (l.transcript ?? '').toLowerCase().includes(q) ||
        (l.assistantReply ?? '').toLowerCase().includes(q) ||
        (l.matchedRoutineName ?? '').toLowerCase().includes(q)
      );
    });
  }, [logs, filter, search]);

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2>Execution Logs</h2>
          <p className="muted-sub">Stored in MongoDB with a 30-day TTL index</p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => void loadPage(0, true)}
          disabled={loading}
        >
          <RefreshCw size={14} className={loading ? 'spin' : ''} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      <div className="metrics-strip">
        <div className="metric-card">
          <span className="metric-label">Total</span>
          <strong className="metric-value">{stats.total}</strong>
        </div>
        <div className="metric-card">
          <span className="metric-label">Success</span>
          <strong className="metric-value ok">{stats.success}</strong>
        </div>
        <div className="metric-card">
          <span className="metric-label">Failed</span>
          <strong className="metric-value fail">{stats.failed}</strong>
        </div>
        <div className="metric-card">
          <span className="metric-label">Avg Latency</span>
          <strong className="metric-value">{stats.avgMs} ms</strong>
        </div>
      </div>

      <div className="logs-toolbar">
        <div className="search-box">
          <Search size={15} aria-hidden="true" />
          <input
            type="text"
            value={search}
            aria-label="Search execution logs"
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search loaded transcript, reply, or routine..."
          />
        </div>

        <div className="filter-row">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              type="button"
              className={`chip ${filter === s ? 'active' : ''}`}
              aria-pressed={filter === s}
              onClick={() => setFilter(s)}
            >
              {s.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 && !loading ? (
        <div className="empty-state">No matching execution logs.</div>
      ) : (
        <div className="item-list">
          {filtered.map((log) => {
            const expanded = expandedId === log.id;
            const hasSteps = (log.stepResults?.length ?? 0) > 0;
            const headContent = (
              <>
                <div className="row-inline">
                  {hasSteps &&
                    (expanded ? (
                      <ChevronDown size={15} aria-hidden="true" />
                    ) : (
                      <ChevronRight size={15} aria-hidden="true" />
                    ))}
                  <span className="tag">{log.source || 'TEXT'}</span>
                  <span className={`tag status-${log.status.toLowerCase()}`}>{log.status}</span>
                  <strong>{log.matchedRoutineName ?? 'Conversational'}</strong>
                </div>
                <span className="mono-dim tabular">
                  {log.durationMs}ms · {new Date(log.createdAt).toLocaleString()}
                </span>
              </>
            );

            return (
              <div key={log.id} className="log-card">
                {hasSteps ? (
                  <button
                    type="button"
                    className="log-head log-head-btn"
                    aria-expanded={expanded}
                    onClick={() => setExpandedId(expanded ? null : log.id)}
                  >
                    {headContent}
                  </button>
                ) : (
                  <div className="log-head">{headContent}</div>
                )}

                <div className="log-lines">
                  <div>
                    <span className="kv-label">Input:</span> {log.transcript}
                  </div>
                  <div className="muted-sub">
                    <span className="kv-label">Reply:</span> {log.assistantReply}
                  </div>
                </div>

                {expanded && log.stepResults && (
                  <div className="step-results-list" style={{ marginTop: '0.6rem' }}>
                    {log.stepResults.map((step) => (
                      <div
                        key={step.stepIndex}
                        className={`step-result-card ${step.success ? 'ok' : 'fail'}`}
                      >
                        <div className="step-result-head">
                          <span>
                            #{step.stepIndex + 1} · <strong>{step.type}</strong>
                          </span>
                          <span className="mono-dim tabular">
                            {step.exitCode != null ? `exit ${step.exitCode} · ` : ''}
                            {step.durationMs}ms
                          </span>
                        </div>
                        {step.stdout && <pre className="step-io">{step.stdout}</pre>}
                        {step.stderr && <pre className="step-io err">{step.stderr}</pre>}
                        {step.detail && <div className="step-detail">{step.detail}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div ref={sentinelRef} className="logs-footer">
        {loadingMore ? (
          <div className="row-inline muted-sub">
            <Loader2 size={14} className="spin" aria-hidden="true" />
            <span>Loading more logs...</span>
          </div>
        ) : hasMore ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void loadPage(page + 1, false)}
          >
            Load more ({logs.length} of {totalElements})
          </button>
        ) : (
          logs.length > 0 && (
            <span className="muted-sub tabular">
              Showing {logs.length} of {totalElements || logs.length} logs
            </span>
          )
        )}
      </div>
    </section>
  );
}
