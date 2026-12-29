import React, { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Send,
  CheckCircle,
  AlertTriangle,
  TrendingUp,
  Brain,
  Loader2,
  HelpCircle,
  ChevronDown,
  ChevronRight,
  BarChart3,
  Globe,
  Database,
  ShieldAlert,
  Copy,
  Check,
  RotateCcw,
  Clock,
  Rows3,
} from 'lucide-react';
import SortableTable from './SortableTable';
import { API_BASE_URL } from '../config';

const CHAT_STORAGE_KEY = 'analytics_copilot_messages_v1';
const MAX_PERSISTED_MESSAGES = 40;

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

export function clearSavedMessages() {
  try {
    localStorage.removeItem(CHAT_STORAGE_KEY);
  } catch {}
}

export default function ChatWorkspace({
  setActiveArtifact,
  initialQuery,
  hasDataSources,
  onConnectSource,
  suggestedQuestions = [],
  enableStreaming = true,
  insertToken = null,
}) {
  const [messages, setMessages] = useState(loadSavedMessages);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingSteps, setStreamingSteps] = useState([]);
  const [expandedSqlIdx, setExpandedSqlIdx] = useState({});
  const [copiedIdx, setCopiedIdx] = useState(null);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading, streamingSteps]);

  useEffect(() => {
    try {
      const compact = messages.slice(-MAX_PERSISTED_MESSAGES).map((m) => {
        if (!m?.data?.query_results || m.data.query_results.length <= 100) return m;
        return { ...m, data: { ...m.data, query_results: m.data.query_results.slice(0, 100) } };
      });
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage quota errors
    }
  }, [messages]);

  useEffect(() => {
    if (insertToken?.text) {
      setInput((prev) => {
        if (!prev.trim()) return insertToken.text;
        const needsSpace = !/\s$/.test(prev);
        return `${prev}${needsSpace ? ' ' : ''}${insertToken.text}`;
      });
      inputRef.current?.focus();
    }
  }, [insertToken]);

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
              content: 'Data source connected. You can run your analysis now.',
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
    if (!queryText || loading) return;

    if (!hasDataSources) {
      setMessages((prev) => [
        ...prev,
        { role: 'user', content: queryText },
        {
          role: 'assistant',
          type: 'error',
          error: 'No data sources connected',
          advice: 'Connect a database before running analysis.',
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

    if (!enableStreaming) {
      try {
        const res = await axios.post(`${API_BASE_URL}/api/chat`, { query: queryText });
        setMessages((prev) => [...prev, { role: 'assistant', data: res.data }]);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', error: err.response?.data?.detail || 'Connection failed. Is the backend running?', retryQuery: queryText },
        ]);
      }
      setLoading(false);
      return;
    }

    try {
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
                setMessages((prev) => [...prev, { role: 'assistant', data: event.data, retryQuery: queryText }]);
                setStreamingSteps([]);
              } else if (event.type === 'error') {
                setMessages((prev) => [...prev, { role: 'assistant', error: event.message, retryQuery: queryText }]);
                setStreamingSteps([]);
              }
            } catch {
              // Skip malformed chunk
            }
          }
        }
      }
    } catch {
      try {
        const res = await axios.post(`${API_BASE_URL}/api/chat`, { query: queryText });
        setMessages((prev) => [...prev, { role: 'assistant', data: res.data, retryQuery: queryText }]);
      } catch (fallbackErr) {
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', error: 'Connection failed. Is the backend running?', retryQuery: queryText },
        ]);
      }
      setStreamingSteps([]);
    }
    setLoading(false);
  };

  const handleCopySql = async (sql, idx) => {
    try {
      await navigator.clipboard.writeText(sql);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx((cur) => (cur === idx ? null : cur)), 1500);
    } catch {}
  };

  const handleClarificationClick = (question) => {
    handleSend(question);
  };

  const toggleSql = (idx) => {
    setExpandedSqlIdx((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleForecast = async (msgIdx) => {
    const msg = messages[msgIdx];
    if (!msg?.data?.generated_sql) return;

    setMessages((prev) => prev.map((m, i) => (i === msgIdx ? { ...m, forecastLoading: true, forecastError: null } : m)));

    try {
      const res = await axios.post(`${API_BASE_URL}/api/forecast`, {
        sql_query: msg.data.generated_sql,
        query: messages[msgIdx - 1]?.content || '',
      });

      setMessages((prev) =>
        prev.map((m, i) =>
          i === msgIdx
            ? { ...m, forecastLoading: false, data: { ...m.data, forecast: res.data } }
            : m
        )
      );

      setActiveArtifact((prev) => ({ ...prev, ...msg.data, forecast: res.data }));
    } catch (err) {
      setMessages((prev) =>
        prev.map((m, i) =>
          i === msgIdx ? { ...m, forecastLoading: false, forecastError: err.response?.data?.detail || 'Forecast failed' } : m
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
        query: messages[msgIdx - 1]?.content || '',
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
          i === msgIdx ? { ...m, explainLoading: false, explainError: err.response?.data?.detail || 'Analysis failed' } : m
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
            className="inline-code"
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

  const renderStarterIcon = (kind) => {
    if (kind === 'trending') return <TrendingUp size={20} color="var(--accent-primary)" aria-hidden="true" style={{ marginBottom: '10px' }} />;
    if (kind === 'globe') return <Globe size={20} color="var(--accent-secondary)" aria-hidden="true" style={{ marginBottom: '10px' }} />;
    return <Database size={20} color="var(--warning)" aria-hidden="true" style={{ marginBottom: '10px' }} />;
  };

  const renderContributions = (contributions) => {
    if (!contributions || contributions.length === 0) return null;
    return (
      <div className="explainability-panel" style={{ marginTop: '12px' }}>
        <div className="panel-header" style={{ color: 'var(--text-primary)', fontSize: '0.9rem' }}>Forecast Drivers (SHAP)</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' }}>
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

  useEffect(() => {
    if (initialQuery) {
      handleSend(initialQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="chat-container">
      <div className="messages-area" style={{ padding: '24px 20px', width: '100%', maxWidth: '1100px', margin: '0 auto' }}>
        {messages.length === 0 && !loading && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '56vh', padding: '32px 16px' }}
          >
            <div style={{ width: '56px', height: '56px', borderRadius: '14px', background: 'linear-gradient(135deg, rgba(79, 140, 255, 0.2), rgba(139, 92, 246, 0.2))', border: '1px solid var(--border-highlight)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '20px' }}>
              <Brain size={28} color="var(--accent-primary)" aria-hidden="true" />
            </div>
            <h2 className="display-font" style={{ color: 'var(--text-primary)', marginBottom: '10px', textAlign: 'center', fontSize: 'clamp(1.6rem, 1rem + 2vw, 2.3rem)', fontWeight: 600 }}>
              Decision Intelligence Platform
            </h2>
            <p style={{ textAlign: 'center', color: 'var(--text-secondary)', marginBottom: '36px', fontSize: '1rem', maxWidth: '580px' }}>
              {hasDataSources
                ? 'Ask questions in plain English against your connected schema — or pick a starter query generated from your live tables.'
                : 'Connect a SQL database to explore tables, run natural-language queries, and generate charts.'}
            </p>

            {hasDataSources && suggestedQuestions.length > 0 ? (
              <div className="starter-grid">
                {suggestedQuestions.map((card, i) => (
                  <button
                    type="button"
                    key={i}
                    className="starter-card"
                    onClick={() => handleSend(card.query)}
                  >
                    {renderStarterIcon(card.icon)}
                    <div style={{ fontWeight: 600, marginBottom: '4px', color: 'var(--text-primary)', fontSize: '0.95rem' }}>{card.title}</div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{card.description}</div>
                  </button>
                ))}
              </div>
            ) : !hasDataSources ? (
              <button type="button" className="btn btn-primary" onClick={onConnectSource} style={{ padding: '12px 22px' }}>
                <Database size={16} aria-hidden="true" /> Connect Data Source
              </button>
            ) : null}
          </motion.div>
        )}

        {messages.map((msg, idx) => {
          const dataStatus = msg.data?.status;
          const isErrorCard = dataStatus === 'error';
          const isSecurityCard = dataStatus === 'security_blocked';
          const isConversational = dataStatus === 'conversational';
          const isClarification = Boolean(msg.data?.clarification_questions?.length);
          const showExecutiveSummary = Boolean(msg.data?.answer && !isErrorCard && !isSecurityCard && !isConversational && !isClarification);

          const retryTarget = msg.retryQuery || (messages[idx - 1]?.role === 'user' ? messages[idx - 1].content : null);

          return (
            <div key={idx} className={`message ${msg.role}`}>
              <div className={`avatar ${msg.role}`} aria-hidden="true">
                {msg.role === 'user' ? 'U' : 'AI'}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start', width: msg.role === 'assistant' ? '100%' : 'auto', maxWidth: msg.role === 'user' ? '85%' : '100%' }}>
                <div className="message-bubble">
                  {msg.content && <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.98rem' }}>{msg.content}</div>}

                  {msg.error && (
                    <div className="status-card status-card-error" role="alert">
                      <div className="status-card-title">
                        <AlertTriangle size={16} aria-hidden="true" /> Error
                      </div>
                      <div className="status-card-body">{msg.error}</div>
                      {msg.advice && <div style={{ color: 'var(--text-secondary)', marginTop: '6px', fontSize: '0.88rem' }}>{msg.advice}</div>}
                      <div style={{ display: 'flex', gap: '10px', marginTop: '12px', flexWrap: 'wrap' }}>
                        {msg.connectRequired && onConnectSource && (
                          <button type="button" className="btn btn-primary" onClick={onConnectSource}>
                            <Database size={15} aria-hidden="true" /> Connect Data Source
                          </button>
                        )}
                        {retryTarget && !msg.connectRequired && (
                          <button type="button" className="btn btn-secondary" onClick={() => handleSend(retryTarget)} disabled={loading}>
                            <RotateCcw size={14} aria-hidden="true" /> Retry Query
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {msg.data && (
                    <div style={{ marginTop: msg.content ? '12px' : '0' }}>
                      {/* Error Card */}
                      {isErrorCard && (
                        <div className="status-card status-card-error" role="alert">
                          <div className="status-card-title">
                            <AlertTriangle size={16} aria-hidden="true" /> Query Error
                          </div>
                          <div className="status-card-body">{renderFormattedText(msg.data.answer)}</div>
                          {retryTarget && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ marginTop: '12px', fontSize: '0.84rem', padding: '7px 14px' }}
                              onClick={() => handleSend(retryTarget)}
                              disabled={loading}
                            >
                              <RotateCcw size={14} aria-hidden="true" /> Retry
                            </button>
                          )}
                        </div>
                      )}

                      {/* Security Blocked Card */}
                      {isSecurityCard && (
                        <div className="status-card status-card-warning" role="alert">
                          <div className="status-card-title">
                            <ShieldAlert size={16} aria-hidden="true" /> Security Alert
                          </div>
                          <div className="status-card-body">{renderFormattedText(msg.data.answer)}</div>
                        </div>
                      )}

                      {/* Conversational Bubble */}
                      {isConversational && (
                        <div className="glass-panel" style={{ padding: '14px 18px', fontSize: '0.98rem' }}>
                          {msg.data.answer}
                        </div>
                      )}

                      {/* Executive Summary (strictly for successful analytical results) */}
                      {showExecutiveSummary && (
                        <div className="executive-summary">
                          <div className="summary-title">Executive Summary</div>
                          <div className="summary-text">{renderFormattedText(msg.data.answer)}</div>
                        </div>
                      )}

                      {/* Clarification Flow */}
                      {isClarification && (
                        <div className="clarification-section">
                          <div style={{ whiteSpace: 'pre-wrap', marginBottom: '14px', fontSize: '0.98rem' }}>{msg.data.answer}</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                            <HelpCircle size={16} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
                            <span style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.9rem' }}>Suggested clarifications:</span>
                          </div>
                          <div className="clarification-chips">
                            {msg.data.clarification_questions.map((q, i) => (
                              <button
                                type="button"
                                key={i}
                                className="clarification-chip"
                                onClick={() => handleClarificationClick(q)}
                              >
                                {q}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {!isClarification && !isErrorCard && !isSecurityCard && !isConversational && (
                        <div className="response-grid">
                          {/* Left Column: Sortable Data Table & Actions */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
                            {Array.isArray(msg.data.query_results) && (
                              <SortableTable
                                rows={msg.data.query_results}
                                caption="Query results table"
                                maxRows={50}
                                compact
                              />
                            )}

                            {(msg.data.dashboard || msg.data.forecast) && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '12px 16px', justifyContent: 'center', width: '100%', fontSize: '0.92rem', borderStyle: 'dashed' }}
                                onClick={() => setActiveArtifact(msg.data)}
                              >
                                <BarChart3 size={17} aria-hidden="true" /> View Advanced Charts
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
                                      <><Loader2 size={15} className="spinner" aria-hidden="true" /> Running Forecast...</>
                                    ) : (
                                      <><TrendingUp size={15} aria-hidden="true" /> Generate Forecast</>
                                    )}
                                  </button>
                                )}
                                {msg.forecastError && (
                                  <div style={{ color: 'var(--danger)', fontSize: '0.84rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                    <AlertTriangle size={14} aria-hidden="true" /> {msg.forecastError}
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
                                      <><Loader2 size={15} className="spinner" aria-hidden="true" /> Running SHAP Analysis...</>
                                    ) : (
                                      <><Brain size={15} aria-hidden="true" /> Analyze Drivers (SHAP)</>
                                    )}
                                  </button>
                                )}
                                {msg.explainError && (
                                  <div style={{ color: 'var(--danger)', fontSize: '0.84rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                    <AlertTriangle size={14} aria-hidden="true" /> {msg.explainError}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Right Column: Context, SQL Transparency & Insights */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
                            {msg.data.business_context && msg.data.business_context.length > 0 && (
                              <div className="glass-panel" style={{ padding: '16px' }}>
                                <div className="panel-header" style={{ fontSize: '0.92rem', marginBottom: '10px' }}>Business Context</div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                  {msg.data.business_context.map((ctx, i) => (
                                    <div key={i} className="context-item">
                                      <div style={{ fontWeight: 600, color: 'var(--accent-primary)', fontSize: '0.86rem' }}>{ctx.term}</div>
                                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{ctx.definition}</div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {msg.data.generated_sql && (
                              <div className="glass-panel" style={{ padding: '14px 16px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                                  <button
                                    type="button"
                                    className="sql-toggle-btn"
                                    onClick={() => toggleSql(idx)}
                                    aria-expanded={Boolean(expandedSqlIdx[idx])}
                                  >
                                    <span>SQL Transparency</span>
                                    {expandedSqlIdx[idx] ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
                                  </button>
                                  <button
                                    type="button"
                                    className="copy-sql-btn"
                                    onClick={() => handleCopySql(msg.data.generated_sql, idx)}
                                    aria-label="Copy SQL query"
                                    title="Copy SQL"
                                  >
                                    {copiedIdx === idx ? <><Check size={13} aria-hidden="true" /> Copied</> : <><Copy size={13} aria-hidden="true" /> Copy</>}
                                  </button>
                                </div>

                                <div className="sql-stats-row">
                                  <span className="sql-stat-pill status-safe">
                                    <CheckCircle size={12} aria-hidden="true" /> Read-only
                                  </span>
                                  {typeof msg.data.row_count === 'number' && (
                                    <span className="sql-stat-pill">
                                      <Rows3 size={12} aria-hidden="true" /> {msg.data.row_count} row{msg.data.row_count === 1 ? '' : 's'}
                                    </span>
                                  )}
                                  {typeof msg.data.execution_time_ms === 'number' && (
                                    <span className="sql-stat-pill">
                                      <Clock size={12} aria-hidden="true" /> {msg.data.execution_time_ms} ms
                                    </span>
                                  )}
                                </div>

                                {expandedSqlIdx[idx] && (
                                  <div style={{ marginTop: '12px' }}>
                                    <pre className="code-block" style={{ whiteSpace: 'pre-wrap' }}>{msg.data.generated_sql}</pre>
                                    {Array.isArray(msg.data.sql_warnings) && msg.data.sql_warnings.length > 0 && (
                                      <div className="sql-warnings-box">
                                        {msg.data.sql_warnings.map((w, wi) => (
                                          <div key={wi} style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                                            <AlertTriangle size={13} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
                                            <span>{w}</span>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}

                            {msg.data.insights && msg.data.insights.length > 0 && (
                              <div className="glass-panel" style={{ padding: '18px' }}>
                                <div className="panel-header" style={{ marginBottom: '12px', fontSize: '0.98rem' }}>Key Findings</div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                                  {msg.data.insights.map((ins, i) => (
                                    <div key={i} className="insight-item">
                                      <div className="insight-number">{i + 1}</div>
                                      <div style={{ flex: 1, minWidth: 0 }}>
                                        <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '3px', fontSize: '0.9rem' }}>{ins.title}</div>
                                        <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>{ins.description}</div>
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

        {/* Live Streaming Progress Indicator */}
        {loading && (
          <div className="message assistant">
            <div className="avatar assistant" style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-color)', color: 'var(--accent-primary)' }} aria-hidden="true">
              <Brain size={16} />
            </div>
            <motion.div
              className="message-bubble glass-panel"
              style={{ width: '100%', padding: '20px' }}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px', borderBottom: '1px solid var(--border-color)', paddingBottom: '12px' }}>
                <Loader2 size={18} className="spinner" color="var(--accent-primary)" aria-hidden="true" />
                <span style={{ fontSize: '0.98rem', color: 'var(--text-primary)', fontWeight: 600 }}>
                  {enableStreaming ? 'Executing Agentic Workflow' : 'Running Analysis...'}
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', position: 'relative' }}>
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
                        style={{ display: 'flex', alignItems: 'center', gap: '12px' }}
                      >
                        <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: isLast ? 'var(--bg-surface)' : 'var(--success)', border: isLast ? '2px solid var(--accent-primary)' : 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          {isLast ? (
                            <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--accent-primary)' }} />
                          ) : (
                            <CheckCircle size={12} color="#000" aria-hidden="true" />
                          )}
                        </div>
                        <span style={{ color: isLast ? 'var(--text-primary)' : 'var(--text-secondary)', fontSize: '0.9rem' }}>{cleanStep}</span>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>

                {streamingSteps.length === 0 && (
                  <span style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Initializing AI Engine...</span>
                )}
              </div>
            </motion.div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Chat Input Bar */}
      <div className="chat-composer-bar">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          style={{ position: 'relative', width: '100%', maxWidth: '1100px' }}
        >
          <input
            ref={inputRef}
            className="chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={hasDataSources ? 'Ask a question about your connected data...' : 'Connect a database to start asking questions...'}
            aria-label="Ask a question about your data"
            style={{ width: '100%', padding: '14px 54px 14px 18px', borderRadius: '12px' }}
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="Send query"
            className="composer-send-btn"
          >
            {loading ? <Loader2 size={17} className="spinner" aria-hidden="true" /> : <Send size={15} aria-hidden="true" />}
          </button>
        </form>
      </div>
    </div>
  );
}
