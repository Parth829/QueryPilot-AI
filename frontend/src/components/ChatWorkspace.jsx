import React, { useState, useRef, useEffect, useMemo } from 'react';
import axios from 'axios';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Send, CheckCircle, AlertTriangle, TrendingUp, Brain, Loader2, HelpCircle,
  ChevronDown, ChevronRight, BarChart3, Database, ShieldAlert, Copy, Check,
  RotateCcw, Search, ArrowUpDown, Clock, Table2, Sparkles
} from 'lucide-react';
import { API_BASE_URL } from '../config';

const CHAT_STORAGE_KEY = 'querypilot_chat_messages_v1';

function loadSavedMessages() {
  try {
    const raw = localStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveMessagesSafely(msgs) {
  try {
    // Cap stored rows per message to avoid exceeding localStorage quota
    const trimmed = msgs.slice(-30).map((m) => {
      if (!m?.data?.query_results || m.data.query_results.length <= 50) return m;
      return {
        ...m,
        data: {
          ...m.data,
          query_results: m.data.query_results.slice(0, 50),
        },
      };
    });
    localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function SortableResultTable({ rows, totalRowCount }) {
  const [filterText, setFilterText] = useState('');
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });

  const columns = useMemo(() => (rows && rows.length > 0 ? Object.keys(rows[0]) : []), [rows]);

  const filteredAndSorted = useMemo(() => {
    if (!rows || rows.length === 0) return [];
    const q = filterText.trim().toLowerCase();
    let list = q
      ? rows.filter((row) =>
          columns.some((col) => String(row[col] ?? '').toLowerCase().includes(q))
        )
      : [...rows];

    if (sortConfig.key) {
      const { key, direction } = sortConfig;
      list.sort((a, b) => {
        const va = a[key];
        const vb = b[key];
        if (va === vb) return 0;
        if (va === null || va === undefined) return 1;
        if (vb === null || vb === undefined) return -1;
        const na = Number(va);
        const nb = Number(vb);
        const cmp =
          !Number.isNaN(na) && !Number.isNaN(nb) && va !== '' && vb !== ''
            ? na - nb
            : String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' });
        return direction === 'asc' ? cmp : -cmp;
      });
    }
    return list;
  }, [rows, columns, filterText, sortConfig]);

  const toggleSort = (col) => {
    setSortConfig((prev) =>
      prev.key === col
        ? { key: col, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
        : { key: col, direction: 'asc' }
    );
  };

  if (!rows || rows.length === 0) return null;

  const actualTotal = totalRowCount ?? rows.length;

  return (
    <div className="glass-panel" style={{ overflow: 'hidden' }}>
      <div className="table-toolbar">
        <div style={{ position: 'relative', flex: 1, maxWidth: '280px' }}>
          <Search size={13} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
          <input
            type="text"
            className="table-search-input"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter results..."
            aria-label="Filter result rows"
          />
        </div>
        <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
          {filterText
            ? `${filteredAndSorted.length} match${filteredAndSorted.length === 1 ? '' : 'es'}`
            : `Showing ${Math.min(filteredAndSorted.length, 50)} of ${actualTotal} row${actualTotal === 1 ? '' : 's'}`}
        </span>
      </div>

      <div style={{ overflowX: 'auto', maxHeight: '380px', overflowY: 'auto' }}>
        <table className="data-table">
          <thead>
            <tr>
              {columns.map((key) => {
                const isSorted = sortConfig.key === key;
                return (
                  <th key={key}>
                    <button
                      type="button"
                      className="sort-header-btn"
                      onClick={() => toggleSort(key)}
                      title={`Sort by ${key}`}
                    >
                      <span>{key}</span>
                      <ArrowUpDown
                        size={12}
                        style={{ opacity: isSorted ? 1 : 0.35, color: isSorted ? 'var(--accent-primary)' : 'inherit' }}
                      />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {filteredAndSorted.slice(0, 50).map((row, i) => (
              <tr key={i}>
                {columns.map((col, j) => (
                  <td key={j}>
                    {row[col] !== null && row[col] !== undefined ? String(row[col]) : <span className="null-pill">NULL</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function ChatWorkspace({
  setActiveArtifact,
  initialQuery,
  hasDataSources,
  dataSourcesKey,
  onConnectSource,
  enableStreaming = true,
  insertedToken = null,
}) {
  const [messages, setMessages] = useState(() => loadSavedMessages());
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingSteps, setStreamingSteps] = useState([]);
  const [expandedSqlIdx, setExpandedSqlIdx] = useState({});
  const [copiedIdx, setCopiedIdx] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  // Persist messages to localStorage
  useEffect(() => {
    saveMessagesSafely(messages);
  }, [messages]);

  // Fetch schema-aware dynamic starter prompts when sources change
  useEffect(() => {
    if (!hasDataSources) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    axios
      .get(`${API_BASE_URL}/api/suggestions`)
      .then((res) => {
        if (!cancelled) setSuggestions(res.data?.suggestions || []);
      })
      .catch(() => {
        if (!cancelled) setSuggestions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [hasDataSources, dataSourcesKey]);

  // Handle click-to-insert table/column tokens from Sidebar schema browser
  useEffect(() => {
    if (!insertedToken?.text) return;
    setInput((prev) => {
      const sep = prev && !prev.endsWith(' ') ? ' ' : '';
      return `${prev}${sep}${insertedToken.text} `;
    });
    inputRef.current?.focus();
  }, [insertedToken]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading, streamingSteps]);

  useEffect(() => {
    if (hasDataSources) {
      setMessages((prev) =>
        prev.map((msg) => {
          if (msg.connectRequired) {
            return {
              ...msg,
              error: null,
              advice: null,
              connectRequired: false,
              content: 'Data source is now connected! You can now run your analysis.',
              type: 'success',
            };
          }
          return msg;
        })
      );
    }
  }, [hasDataSources]);

  const handleSend = async (overrideQuery) => {
    const queryText = (overrideQuery ?? input).trim();
    if (!queryText) return;

    if (!hasDataSources) {
      setMessages((prev) => [
        ...prev,
        { role: 'user', content: queryText },
        {
          role: 'assistant',
          type: 'error',
          error: 'No data sources connected',
          advice: 'Please connect a database before running analysis.',
          connectRequired: true,
        },
      ]);
      if (!overrideQuery) setInput('');
      return;
    }

    const userMsg = { role: 'user', content: queryText };
    setMessages((prev) => [...prev, userMsg]);
    if (!overrideQuery) setInput('');
    setLoading(true);
    setStreamingSteps([]);

    try {
      if (!enableStreaming) {
        const res = await axios.post(`${API_BASE_URL}/api/chat`, { query: queryText });
        setMessages((prev) => [...prev, { role: 'assistant', data: res.data, sourceQuery: queryText }]);
        setLoading(false);
        return;
      }

      const response = await fetch(`${API_BASE_URL}/api/chat/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: queryText }),
      });

      if (!response.ok || !response.body) {
        const errText = await response.text().catch(() => '');
        throw new Error(errText || `Server responded with status ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const event = JSON.parse(line.slice(6));
              if (event.type === 'progress') {
                setStreamingSteps((prev) => [...prev, event.step]);
              } else if (event.type === 'complete') {
                setMessages((prev) => [...prev, { role: 'assistant', data: event.data, sourceQuery: queryText }]);
                setStreamingSteps([]);
              } else if (event.type === 'error') {
                setMessages((prev) => [...prev, { role: 'assistant', error: event.message, sourceQuery: queryText }]);
                setStreamingSteps([]);
              }
            } catch {
              /* ignore malformed chunk */
            }
          }
        }
      }
    } catch {
      try {
        const res = await axios.post(`${API_BASE_URL}/api/chat`, { query: queryText });
        setMessages((prev) => [...prev, { role: 'assistant', data: res.data, sourceQuery: queryText }]);
      } catch {
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', error: 'Connection failed. Is the backend running?', sourceQuery: queryText },
        ]);
      }
      setStreamingSteps([]);
    }
    setLoading(false);
  };

  const handleRetry = (msgIdx) => {
    const query = messages[msgIdx]?.sourceQuery || messages[msgIdx - 1]?.content;
    if (query) handleSend(query);
  };

  const handleClarificationClick = (question) => {
    handleSend(question);
  };

  const toggleSql = (idx) => {
    setExpandedSqlIdx((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleCopySql = async (sql, idx) => {
    try {
      await navigator.clipboard.writeText(sql);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx((curr) => (curr === idx ? null : curr)), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleForecast = async (msgIdx) => {
    const msg = messages[msgIdx];
    if (!msg?.data?.generated_sql) return;

    setMessages((prev) => prev.map((m, i) => (i === msgIdx ? { ...m, forecastLoading: true, forecastError: null } : m)));

    try {
      const res = await axios.post(`${API_BASE_URL}/api/forecast`, {
        sql_query: msg.data.generated_sql,
        query: msg.sourceQuery || messages[msgIdx - 1]?.content || '',
      });

      setMessages((prev) =>
        prev.map((m, i) =>
          i === msgIdx ? { ...m, forecastLoading: false, data: { ...m.data, forecast: res.data } } : m
        )
      );

      setActiveArtifact({ ...msg.data, forecast: res.data });
    } catch (err) {
      setMessages((prev) =>
        prev.map((m, i) =>
          i === msgIdx
            ? { ...m, forecastLoading: false, forecastError: err.response?.data?.detail || 'Forecast failed' }
            : m
        )
      );
    }
  };

  const handleExplain = async (msgIdx) => {
    const msg = messages[msgIdx];
    if (!msg?.data?.generated_sql) return;

    setMessages((prev) => prev.map((m, i) => (i === msgIdx ? { ...m, explainLoading: true, explainError: null } : m)));

    try {
      const res = await axios.post(`${API_BASE_URL}/api/explain`, {
        sql_query: msg.data.generated_sql,
        query: msg.sourceQuery || messages[msgIdx - 1]?.content || '',
      });

      setMessages((prev) =>
        prev.map((m, i) =>
          i === msgIdx
            ? { ...m, explainLoading: false, data: { ...m.data, insights: [...(m.data.insights || []), res.data] } }
            : m
        )
      );
    } catch (err) {
      setMessages((prev) =>
        prev.map((m, i) =>
          i === msgIdx
            ? { ...m, explainLoading: false, explainError: err.response?.data?.detail || 'Analysis failed' }
            : m
        )
      );
    }
  };

  const renderInlineMarkdown = (text, keyPrefix) => {
    const parts = String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={`${keyPrefix}-b-${i}`}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code
            key={`${keyPrefix}-c-${i}`}
            style={{ background: 'rgba(148,163,184,0.16)', padding: '2px 6px', borderRadius: '4px', fontSize: '0.88em', fontFamily: 'monospace' }}
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return <React.Fragment key={`${keyPrefix}-t-${i}`}>{part}</React.Fragment>;
    });
  };

  const renderFormattedText = (text) => {
    if (!text) return null;
    const blocks = String(text).split(/(```[\s\S]*?```)/g);
    return blocks.map((block, idx) => {
      if (block.startsWith('```') && block.endsWith('```')) {
        const code = block.replace(/^```[a-zA-Z]*\n?/, '').replace(/```$/, '').trim();
        return (
          <pre key={`code-${idx}`} className="code-block" style={{ marginTop: '12px', whiteSpace: 'pre-wrap' }}>
            {code}
          </pre>
        );
      }
      return (
        <div key={`txt-${idx}`} style={{ whiteSpace: 'pre-wrap' }}>
          {renderInlineMarkdown(block, `blk-${idx}`)}
        </div>
      );
    });
  };

  const renderContributions = (contributions) => {
    if (!contributions || contributions.length === 0) return null;
    return (
      <div className="explainability-panel" style={{ marginTop: '12px' }}>
        <div className="panel-header" style={{ color: 'var(--text-primary)', fontSize: '0.9rem', marginBottom: '8px' }}>
          Key Drivers (SHAP)
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {contributions.map((c, i) => (
            <div key={i} className="contribution-row">
              <span className={`contribution-sign ${c.direction}`}>
                {c.direction === 'positive' ? '+' : '−'}
              </span>
              <span className="contribution-feature">{c.feature}</span>
              <span className={`contribution-value ${c.direction}`}>
                {c.direction === 'positive' ? '+' : '−'}{Math.abs(c.impact_pct)}%
              </span>
              <div className="contribution-bar-bg">
                <div
                  className={`contribution-bar ${c.direction}`}
                  style={{ width: `${Math.min(Math.abs(c.impact_pct) * 2, 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const getSuggestionIcon = (kind) => {
    if (kind === 'trend') return <TrendingUp size={20} color="var(--accent-primary)" style={{ marginBottom: '12px' }} />;
    if (kind === 'group') return <BarChart3 size={20} color="var(--accent-secondary)" style={{ marginBottom: '12px' }} />;
    if (kind === 'rank') return <Sparkles size={20} color="var(--warning)" style={{ marginBottom: '12px' }} />;
    return <Table2 size={20} color="var(--success)" style={{ marginBottom: '12px' }} />;
  };

  useEffect(() => {
    if (initialQuery) {
      handleSend(initialQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="chat-container">
      <div className="messages-area" style={{ padding: '32px 24px', width: '100%', maxWidth: '1100px', margin: '0 auto' }}>
        {messages.length === 0 && !loading && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', padding: '32px 16px' }}
          >
            <div style={{ width: '64px', height: '64px', borderRadius: '16px', background: 'linear-gradient(135deg, rgba(79, 140, 255, 0.2), rgba(139, 92, 246, 0.2))', border: '1px solid var(--border-highlight)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '20px' }}>
              <Brain size={32} color="var(--accent-primary)" />
            </div>
            <h2 className="display-font" style={{ color: 'var(--text-primary)', marginBottom: '10px', textAlign: 'center', fontSize: '2.2rem', fontWeight: 600, letterSpacing: '-0.03em' }}>
              Decision Intelligence Platform
            </h2>
            <p style={{ textAlign: 'center', color: 'var(--text-secondary)', marginBottom: '36px', fontSize: '1.05rem', maxWidth: '580px', lineHeight: '1.6' }}>
              {hasDataSources
                ? 'Ask questions in plain English against your connected schema, or click a table in the sidebar to insert it.'
                : 'Connect a SQL database to explore your schema, run natural-language queries, and generate charts.'}
            </p>

            {!hasDataSources ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={onConnectSource}
                style={{ padding: '12px 24px', fontSize: '0.98rem' }}
              >
                <Database size={18} /> Connect Data Source
              </button>
            ) : suggestions.length > 0 ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', width: '100%', maxWidth: '820px' }}>
                {suggestions.map((s, i) => (
                  <motion.button
                    key={i}
                    type="button"
                    whileHover={{ y: -3, boxShadow: '0 12px 24px rgba(0,0,0,0.22)' }}
                    onClick={() => handleSend(s.query)}
                    className="suggestion-card"
                  >
                    {getSuggestionIcon(s.kind)}
                    <div style={{ fontWeight: 600, marginBottom: '4px', color: 'var(--text-primary)', fontSize: '0.95rem' }}>{s.title}</div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>{s.subtitle}</div>
                  </motion.button>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                Type your first question below to query your connected database.
              </div>
            )}
          </motion.div>
        )}

        {messages.map((msg, idx) => {
          const isErrorCard = Boolean(msg.data?.is_error);
          const errorType = msg.data?.error_type;
          const errorTitle =
            errorType === 'security'
              ? 'Security Alert'
              : errorType === 'fatal_llm'
              ? 'LLM Configuration Error'
              : 'Query Error';

          return (
            <div key={idx} className={`message ${msg.role}`}>
              <div className={`avatar ${msg.role}`}>
                {msg.role === 'user' ? 'U' : 'AI'}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start', width: msg.role === 'assistant' ? '100%' : 'auto', maxWidth: msg.role === 'user' ? '85%' : '100%' }}>
                <div className="message-bubble">
                  {msg.content && <div style={{ whiteSpace: 'pre-wrap', fontSize: '1.02rem' }}>{msg.content}</div>}

                  {msg.error && (
                    <div className="error-card" role="alert">
                      <div className="error-card-header">
                        <AlertTriangle size={16} />
                        <span>{msg.connectRequired ? 'Connection Required' : 'Request Failed'}</span>
                      </div>
                      <div className="error-card-body">{msg.error}</div>
                      {msg.advice && <div style={{ color: 'var(--text-secondary)', marginTop: '6px', fontSize: '0.88rem' }}>{msg.advice}</div>}
                      <div style={{ marginTop: '12px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {msg.connectRequired && onConnectSource && (
                          <button type="button" className="btn btn-primary" onClick={onConnectSource} style={{ fontSize: '0.85rem', padding: '8px 14px' }}>
                            <Database size={15} /> Connect Data Source
                          </button>
                        )}
                        {!msg.connectRequired && msg.sourceQuery && (
                          <button type="button" className="btn btn-secondary" onClick={() => handleRetry(idx)} style={{ fontSize: '0.85rem', padding: '8px 14px' }}>
                            <RotateCcw size={14} /> Retry Query
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {msg.data && (
                    <div>
                      {/* Distinct Error Card vs Executive Summary Card */}
                      {msg.data.answer && !msg.data.clarification_questions && (
                        isErrorCard ? (
                          <div className={`error-card ${errorType === 'security' ? 'error-card-security' : ''}`} role="alert">
                            <div className="error-card-header">
                              {errorType === 'security' ? <ShieldAlert size={17} /> : <AlertTriangle size={17} />}
                              <span>{errorTitle}</span>
                            </div>
                            <div className="error-card-body">{renderFormattedText(msg.data.answer)}</div>
                            {msg.sourceQuery && errorType !== 'security' && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => handleRetry(idx)}
                                style={{ marginTop: '14px', fontSize: '0.84rem', padding: '7px 14px' }}
                              >
                                <RotateCcw size={14} /> Retry
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="executive-summary">
                            <div className="summary-title">Executive Summary</div>
                            <div className="summary-text">{renderFormattedText(msg.data.answer)}</div>
                          </div>
                        )
                      )}

                      {/* Clarification Flow */}
                      {msg.data.clarification_questions && msg.data.clarification_questions.length > 0 && (
                        <div className="clarification-section">
                          <div style={{ whiteSpace: 'pre-wrap', marginBottom: '14px', fontSize: '1.02rem' }}>{msg.data.answer}</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                            <HelpCircle size={17} style={{ color: 'var(--accent-primary)' }} />
                            <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Suggested clarifications:</span>
                          </div>
                          <div className="clarification-chips">
                            {msg.data.clarification_questions.map((q, i) => (
                              <button
                                key={i}
                                type="button"
                                className="clarification-chip"
                                onClick={() => handleClarificationClick(q)}
                              >
                                {q}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {!msg.data.clarification_questions && !isErrorCard && (
                        <div className="response-grid">
                          {/* Left Column: Data Table & Actions */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
                            {msg.data.query_results && msg.data.query_results.length > 0 && (
                              <SortableResultTable rows={msg.data.query_results} totalRowCount={msg.data.row_count} />
                            )}

                            {(msg.data.dashboard || msg.data.forecast) && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '14px', justifyContent: 'center', width: '100%', fontSize: '0.94rem', borderStyle: 'dashed' }}
                                onClick={() => setActiveArtifact(msg.data)}
                              >
                                <BarChart3 size={17} /> View Charts &amp; Export
                              </button>
                            )}

                            {(msg.data.has_forecast_potential || msg.data.has_explainability_potential) && (
                              <div className="on-demand-actions" style={{ marginTop: 0 }}>
                                {msg.data.has_forecast_potential && !msg.data.forecast && (
                                  <button
                                    type="button"
                                    className="btn-on-demand forecast"
                                    onClick={() => handleForecast(idx)}
                                    disabled={msg.forecastLoading}
                                  >
                                    {msg.forecastLoading ? (
                                      <><Loader2 size={15} className="spinner" /> Running Forecast...</>
                                    ) : (
                                      <><TrendingUp size={15} /> Generate Forecast</>
                                    )}
                                  </button>
                                )}
                                {msg.forecastError && (
                                  <div style={{ color: 'var(--danger)', fontSize: '0.84rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <AlertTriangle size={14} /> {msg.forecastError}
                                  </div>
                                )}

                                {msg.data.has_explainability_potential && (!msg.data.insights || !msg.data.insights.some((i) => i.title && i.title.includes('SHAP'))) && (
                                  <button
                                    type="button"
                                    className="btn-on-demand explain"
                                    onClick={() => handleExplain(idx)}
                                    disabled={msg.explainLoading}
                                  >
                                    {msg.explainLoading ? (
                                      <><Loader2 size={15} className="spinner" /> Running SHAP...</>
                                    ) : (
                                      <><Brain size={15} /> Analyze Drivers (SHAP)</>
                                    )}
                                  </button>
                                )}
                                {msg.explainError && (
                                  <div style={{ color: 'var(--danger)', fontSize: '0.84rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <AlertTriangle size={14} /> {msg.explainError}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Right Column: Context, SQL Transparency & Insights */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
                            {msg.data.business_context && msg.data.business_context.length > 0 && (
                              <div className="glass-panel" style={{ padding: '16px' }}>
                                <div className="panel-header">Business Context</div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                  {msg.data.business_context.map((ctx, i) => (
                                    <div key={i} className="context-item">
                                      <div style={{ fontWeight: 600, color: 'var(--accent-primary)', fontSize: '0.88rem' }}>{ctx.term}</div>
                                      <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>{ctx.definition}</div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {msg.data.generated_sql && (
                              <div className="glass-panel" style={{ padding: '16px' }}>
                                <button
                                  type="button"
                                  className="panel-header"
                                  aria-expanded={Boolean(expandedSqlIdx[idx])}
                                  style={{ width: '100%', background: 'none', border: 'none', cursor: 'pointer', justifyContent: 'space-between', marginBottom: 0, padding: 0 }}
                                  onClick={() => toggleSql(idx)}
                                >
                                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                    <span>SQL Transparency</span>
                                    {typeof msg.data.execution_time_ms === 'number' && (
                                      <span className="meta-pill">
                                        <Clock size={11} /> {msg.data.execution_time_ms} ms
                                      </span>
                                    )}
                                    {typeof msg.data.row_count === 'number' && (
                                      <span className="meta-pill">
                                        {msg.data.row_count} row{msg.data.row_count === 1 ? '' : 's'}
                                      </span>
                                    )}
                                  </span>
                                  {expandedSqlIdx[idx] ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
                                </button>

                                {expandedSqlIdx[idx] && (
                                  <div style={{ marginTop: '14px' }}>
                                    <div style={{ position: 'relative' }}>
                                      <button
                                        type="button"
                                        className="copy-sql-btn"
                                        onClick={() => handleCopySql(msg.data.generated_sql, idx)}
                                        aria-label="Copy SQL query"
                                        title="Copy SQL"
                                      >
                                        {copiedIdx === idx ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy</>}
                                      </button>
                                      <pre className="code-block" style={{ paddingRight: '78px', whiteSpace: 'pre-wrap' }}>
                                        {msg.data.generated_sql}
                                      </pre>
                                    </div>

                                    {msg.data.sql_warnings && msg.data.sql_warnings.length > 0 && (
                                      <div style={{ marginTop: '10px', fontSize: '0.8rem', color: 'var(--warning)', display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                                        <AlertTriangle size={13} style={{ marginTop: '2px', flexShrink: 0 }} />
                                        <span>{msg.data.sql_warnings.join(' ')}</span>
                                      </div>
                                    )}

                                    <div style={{ marginTop: '10px', color: 'var(--success)', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                      <CheckCircle size={13} /> Safe Query • Read-Only Access
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}

                            {msg.data.insights && msg.data.insights.length > 0 && (
                              <div className="glass-panel" style={{ padding: '18px' }}>
                                <div className="panel-header" style={{ marginBottom: '14px', fontSize: '1.02rem' }}>Key Findings</div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                                  {msg.data.insights.map((ins, i) => (
                                    <div key={i} className="insight-item">
                                      <div className="insight-number">{i + 1}</div>
                                      <div style={{ flex: 1 }}>
                                        <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px', fontSize: '0.94rem' }}>{ins.title}</div>
                                        <div style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>{ins.description}</div>
                                        {ins.contributions && renderContributions(ins.contributions)}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {/* Live Progress Indicator */}
        {loading && (
          <div className="message assistant">
            <div className="avatar assistant" style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-color)', color: 'var(--accent-primary)' }}>
              <Brain size={18} />
            </div>
            <motion.div
              className="message-bubble glass-panel"
              style={{ width: '100%', padding: '22px' }}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px', borderBottom: '1px solid var(--border-color)', paddingBottom: '14px' }}>
                <Loader2 size={18} color="var(--accent-primary)" className="spinner" />
                <span style={{ fontSize: '1rem', color: 'var(--text-primary)', fontWeight: 600 }}>
                  {enableStreaming ? 'Executing Agentic Workflow' : 'Analyzing your question...'}
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', position: 'relative' }}>
                {streamingSteps.length > 0 && (
                  <div style={{ position: 'absolute', left: '11px', top: '20px', bottom: '12px', width: '2px', background: 'var(--border-color)', zIndex: 0 }} />
                )}

                <AnimatePresence>
                  {streamingSteps.map((step, i) => {
                    const cleanStep = step.startsWith('✓ ') ? step.substring(2) : step;
                    const isLast = i === streamingSteps.length - 1;
                    return (
                      <motion.div
                        key={i}
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.25 }}
                        style={{ display: 'flex', alignItems: 'flex-start', gap: '14px', position: 'relative', zIndex: 1 }}
                      >
                        <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: isLast ? 'var(--bg-elevated)' : 'var(--success)', border: isLast ? '2px solid var(--accent-primary)' : 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          {isLast ? (
                            <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--accent-primary)' }} />
                          ) : (
                            <CheckCircle size={13} color="#000" />
                          )}
                        </div>
                        <span style={{ color: isLast ? 'var(--text-primary)' : 'var(--text-secondary)', fontSize: '0.92rem', paddingTop: '2px' }}>{cleanStep}</span>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>

                {streamingSteps.length === 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div className="live-indicator" />
                    <span style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>Initializing AI Engine...</span>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Command Input Bar */}
      <div style={{ padding: '18px 24px', background: 'var(--bg-dark)', width: '100%', display: 'flex', justifyContent: 'center', borderTop: '1px solid var(--border-color)' }}>
        <div style={{ position: 'relative', width: '100%', maxWidth: '1100px' }}>
          <input
            ref={inputRef}
            className="chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !loading && handleSend()}
            placeholder={
              hasDataSources
                ? 'Ask a question about your data... (click any table in the sidebar to insert)'
                : 'Connect a data source to start asking questions...'
            }
            aria-label="Ask a question about your data"
          />
          <button
            type="button"
            aria-label="Send query"
            onClick={() => handleSend()}
            disabled={loading || !input.trim()}
            style={{
              position: 'absolute',
              right: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              background: input.trim() && !loading ? 'var(--accent-primary)' : 'rgba(148,163,184,0.12)',
              color: input.trim() && !loading ? '#fff' : 'var(--text-secondary)',
              border: 'none',
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: input.trim() && !loading ? 'pointer' : 'not-allowed',
              transition: 'all 0.2s',
            }}
          >
            {loading ? <Loader2 size={18} className="spinner" /> : <Send size={16} />}
          </button>
        </div>
      </div>
    </div>
  );
}
