import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { X, CheckCircle, Loader2, AlertTriangle, ArrowRight, Globe } from 'lucide-react';
import ModalDialog from './ModalDialog';
import { API_BASE_URL } from '../config';

const SOURCES = ['PostgreSQL', 'MySQL', 'Snowflake', 'BigQuery', 'SQL Server', 'SQLite'];

const CONNECTION_PLACEHOLDERS = {
  PostgreSQL: 'postgresql://user:pass@localhost:5432/db',
  MySQL: 'mysql://user:pass@localhost:3306/db',
  'SQL Server': 'mssql+pymssql://user:pass@host:1433/db',
  Snowflake: 'snowflake://user:pass@account/db/schema?warehouse=wh',
  BigQuery: 'bigquery://project-id/dataset',
  SQLite: 'sqlite:///database.db',
};

const PUBLIC_SAMPLES = {
  MySQL: {
    label: 'Try public Rfam MySQL (read-only)',
    name: 'Rfam Public',
    url: 'mysql://rfamro@mysql-rfam-public.ebi.ac.uk:4497/Rfam',
  },
};

export default function DataSourceWizard({ onClose, onComplete, prefill = null }) {
  const [step, setStep] = useState(prefill?.type ? 2 : 1);
  const [sourceType, setSourceType] = useState(prefill?.type || '');
  const [formData, setFormData] = useState({
    name: prefill?.name || '',
    host: prefill?.connectionHint || '',
  });
  const [drivers, setDrivers] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [stats, setStats] = useState({ tables: 0, columns: 0, dialect: '' });

  useEffect(() => {
    let cancelled = false;
    axios
      .get(`${API_BASE_URL}/api/drivers`)
      .then((res) => {
        if (!cancelled && res.data && typeof res.data === 'object') {
          setDrivers(res.data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedDriverInfo = drivers[sourceType];
  const sample = PUBLIC_SAMPLES[sourceType];

  const handleConnect = async (e) => {
    e?.preventDefault();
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
      onComplete?.({
        name: formData.name.trim(),
        type: sourceType,
        connectionString: formData.host.trim(),
        keepOpen: true,
      });
    } catch (err) {
      setLoading(false);
      setError(err.response?.data?.detail || err.message || 'Failed to connect to database');
    }
  };

  return (
    <ModalDialog onClose={onClose} ariaLabel="Connect Data Source" maxWidth="500px">
      <div className="dialog-surface">
        <div className="dialog-header">
          <h3 style={{ margin: 0 }}>Connect Data Source</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close connect dialog">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="dialog-body">
          {step === 1 && (
            <div>
              <div style={{ marginBottom: '16px', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                Step 1: Select Database Type
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                {SOURCES.map((src) => {
                  const selected = sourceType === src;
                  const drv = drivers[src];
                  const missingDriver = drv && drv.installed === false;
                  return (
                    <button
                      type="button"
                      key={src}
                      onClick={() => setSourceType(src)}
                      aria-pressed={selected}
                      style={{
                        padding: '12px',
                        border: `1px solid ${selected ? 'var(--accent-primary)' : 'var(--border-color)'}`,
                        borderRadius: '8px',
                        cursor: 'pointer',
                        textAlign: 'center',
                        color: 'var(--text-primary)',
                        fontWeight: selected ? 600 : 400,
                        backgroundColor: selected ? 'rgba(79, 140, 255, 0.14)' : 'transparent',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '4px',
                      }}
                    >
                      <span>{src}</span>
                      {drv && (
                        <span
                          style={{
                            fontSize: '0.68rem',
                            fontWeight: 500,
                            color: missingDriver ? 'var(--warning)' : 'var(--success)',
                          }}
                        >
                          {missingDriver ? 'Driver missing' : 'Ready'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%', marginTop: '24px', justifyContent: 'center' }}
                disabled={!sourceType}
                onClick={() => setStep(2)}
              >
                Continue
              </button>
            </div>
          )}

          {step === 2 && (
            <form onSubmit={handleConnect}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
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
                  <label htmlFor="ds-name-input" className="form-label">Connection Name</label>
                  <input
                    id="ds-name-input"
                    className="chat-input"
                    style={{ padding: '12px 14px' }}
                    placeholder="e.g. Rfam Public MySQL"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="ds-url-input" className="form-label">Connection String URL</label>
                  <input
                    id="ds-url-input"
                    className="chat-input"
                    style={{ padding: '12px 14px' }}
                    placeholder={`e.g. ${CONNECTION_PLACEHOLDERS[sourceType] || 'postgresql://user:pass@host/db'}`}
                    value={formData.host}
                    onChange={(e) => setFormData({ ...formData, host: e.target.value })}
                    required
                  />
                  {prefill?.connectionHint && (
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '6px' }}>
                      Re-enter credentials if your database requires a password (passwords are not stored in browser storage).
                    </div>
                  )}
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '6px' }}>
                    <code>localhost</code> works only when the backend runs on this machine. Cloud backends (e.g. Render) need a publicly reachable database URL.
                  </div>
                </div>

                {selectedDriverInfo && selectedDriverInfo.installed === false && (
                  <div
                    role="alert"
                    style={{
                      fontSize: '0.82rem',
                      color: 'var(--warning)',
                      backgroundColor: 'rgba(245, 158, 11, 0.1)',
                      border: '1px solid rgba(245, 158, 11, 0.3)',
                      padding: '10px 12px',
                      borderRadius: '8px',
                    }}
                  >
                    The <strong>{sourceType}</strong> driver is not installed on this backend. Install with:{' '}
                    <code>{selectedDriverInfo.install_cmd}</code>
                  </div>
                )}

                {sample && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.8rem', padding: '8px 12px', justifyContent: 'center' }}
                    onClick={() => setFormData({ name: sample.name, host: sample.url })}
                  >
                    <Globe size={14} aria-hidden="true" /> {sample.label}
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="btn btn-primary"
                style={{ width: '100%', marginTop: '24px', justifyContent: 'center' }}
                disabled={loading || !formData.name.trim() || !formData.host.trim()}
              >
                {loading ? <><Loader2 className="spinner" size={16} aria-hidden="true" /> Connecting &amp; Indexing Schema...</> : 'Test & Connect'}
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
                    borderRadius: '8px',
                    border: '1px solid rgba(239, 68, 68, 0.25)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px',
                  }}
                >
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}
            </form>
          )}

          {step === 3 && (
            <div>
              <div
                style={{
                  padding: '20px',
                  backgroundColor: 'rgba(34, 197, 94, 0.1)',
                  borderRadius: '10px',
                  border: '1px solid rgba(34, 197, 94, 0.25)',
                  marginBottom: '20px',
                }}
              >
                <h3 style={{ color: 'var(--success)', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', fontSize: '1.1rem' }}>
                  <CheckCircle size={20} aria-hidden="true" /> Connected &amp; Indexed
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.92rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Dialect detected:</span>
                    <span style={{ fontWeight: 600 }}>{stats.dialect || sourceType}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Tables discovered:</span>
                    <span style={{ fontWeight: 600 }}>{stats.tables}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Columns indexed:</span>
                    <span style={{ fontWeight: 600 }}>{stats.columns}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={onClose}
              >
                Start Querying <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
