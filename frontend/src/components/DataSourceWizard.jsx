import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { X, CheckCircle, Loader2, AlertTriangle, ArrowRight } from 'lucide-react';
import { API_BASE_URL } from '../config';

export default function DataSourceWizard({ onClose, onComplete, initialProfile = null }) {
  const [step, setStep] = useState(initialProfile?.source_type ? 2 : 1);
  const [sourceType, setSourceType] = useState(initialProfile?.source_type || '');
  const [formData, setFormData] = useState({
    name: initialProfile?.name || '',
    host: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [stats, setStats] = useState({ tables: 0, columns: 0, dialect: '' });

  const sources = ['PostgreSQL', 'MySQL', 'Snowflake', 'BigQuery', 'SQL Server', 'SQLite'];

  const connectionPlaceholders = {
    'PostgreSQL': 'postgresql://user:pass@localhost:5432/db',
    'MySQL': 'mysql://user:pass@localhost:3306/db',
    'SQL Server': 'mssql+pyodbc://user:pass@localhost/db',
    'Snowflake': 'snowflake://user:pass@account/db',
    'BigQuery': 'bigquery://project-id',
    'SQLite': 'sqlite:///database.db',
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleConnect = async (e) => {
    if (e) e.preventDefault();
    if (!formData.name.trim() || !formData.host.trim()) return;
    setLoading(true);
    setError('');
    try {
      const res = await axios.post(`${API_BASE_URL}/api/sources`, {
        name: formData.name.trim(),
        source_type: sourceType,
        connection_string: formData.host.trim(),
      });

      setStats(res.data.stats || { tables: 0, columns: 0, dialect: sourceType });
      setLoading(false);
      setStep(3);
    } catch (err) {
      setLoading(false);
      setError(err.response?.data?.detail || err.message || 'Failed to connect to database');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-wizard-title"
      className="modal-overlay"
      onClick={onClose}
    >
      <div
        className="glass-panel"
        style={{ width: '500px', maxWidth: '94vw', backgroundColor: 'var(--bg-elevated)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ padding: '20px', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 id="connect-wizard-title" style={{ margin: 0 }}>
            {initialProfile ? `Reconnect ${initialProfile.name}` : 'Connect Data Source'}
          </h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: '24px' }}>
          {/* Step 1: Select Source */}
          {step === 1 && (
            <div>
              <div style={{ marginBottom: '16px', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                Step 1: Select Database Type
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                {sources.map((src) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setSourceType(src)}
                    style={{
                      padding: '12px',
                      border: `1px solid ${sourceType === src ? 'var(--accent-primary)' : 'var(--border-color)'}`,
                      borderRadius: '8px',
                      cursor: 'pointer',
                      textAlign: 'center',
                      color: 'var(--text-primary)',
                      fontWeight: sourceType === src ? 600 : 400,
                      backgroundColor: sourceType === src ? 'rgba(79, 140, 255, 0.14)' : 'transparent',
                    }}
                  >
                    {src}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%', marginTop: '24px', justifyContent: 'center' }}
                disabled={!sourceType}
                onClick={() => setStep(2)}
              >
                Continue <ArrowRight size={16} />
              </button>
            </div>
          )}

          {/* Step 2: Connection Details */}
          {step === 2 && (
            <form onSubmit={handleConnect}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <span style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                  Step 2: Connection Details ({sourceType})
                </span>
                <button
                  type="button"
                  style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', cursor: 'pointer', fontSize: '0.82rem' }}
                  onClick={() => setStep(1)}
                >
                  Change type
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <label htmlFor="ds-name-input" style={{ display: 'block', marginBottom: '8px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    Connection Name
                  </label>
                  <input
                    id="ds-name-input"
                    className="chat-input"
                    style={{ padding: '12px 14px' }}
                    placeholder="e.g. Production Database"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  />
                </div>
                <div>
                  <label htmlFor="ds-url-input" style={{ display: 'block', marginBottom: '8px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    Connection String URL
                  </label>
                  <input
                    id="ds-url-input"
                    className="chat-input"
                    style={{ padding: '12px 14px' }}
                    autoFocus={Boolean(initialProfile)}
                    placeholder={`e.g. ${connectionPlaceholders[sourceType] || 'postgresql://user:pass@host/db'}`}
                    value={formData.host}
                    onChange={(e) => setFormData({ ...formData, host: e.target.value })}
                  />
                  {initialProfile && (
                    <div style={{ marginTop: '6px', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      For security, connection credentials are not stored in the browser. Paste your URL to reconnect.
                    </div>
                  )}
                </div>
              </div>
              <button
                type="submit"
                className="btn btn-primary"
                style={{ width: '100%', marginTop: '24px', justifyContent: 'center' }}
                disabled={loading || !formData.name.trim() || !formData.host.trim()}
              >
                {loading ? <><Loader2 className="spinner" size={18} /> Connecting &amp; Indexing...</> : 'Test, Connect & Index'}
              </button>
              {error && (
                <div
                  role="alert"
                  style={{
                    marginTop: '16px',
                    color: 'var(--danger)',
                    fontSize: '0.88rem',
                    backgroundColor: 'rgba(239, 68, 68, 0.1)',
                    padding: '10px 12px',
                    borderRadius: '6px',
                    border: '1px solid rgba(239, 68, 68, 0.25)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px',
                  }}
                >
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <span style={{ wordBreak: 'break-word' }}>{error}</span>
                </div>
              )}
            </form>
          )}

          {/* Step 3: Connected Immediately with Real Stats */}
          {step === 3 && (
            <div>
              <div style={{ padding: '20px', backgroundColor: 'rgba(34, 197, 94, 0.1)', borderRadius: '10px', border: '1px solid rgba(34, 197, 94, 0.25)', marginBottom: '20px' }}>
                <h3 style={{ color: 'var(--success)', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', fontSize: '1.05rem' }}>
                  <CheckCircle size={20} /> Connected &amp; Schema Indexed
                </h3>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.92rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Connection:</span>
                    <strong>{formData.name}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>SQL Dialect:</span>
                    <strong>{stats.dialect || sourceType}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Tables discovered:</span>
                    <strong>{stats.tables}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Columns indexed:</span>
                    <strong>{stats.columns}</strong>
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={() => onComplete({ name: formData.name.trim(), type: sourceType })}
              >
                Start Querying <ArrowRight size={16} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
