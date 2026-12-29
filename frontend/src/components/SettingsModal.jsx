import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { X, Save, Cpu, Sliders, Loader2, CheckCircle, AlertTriangle } from 'lucide-react';
import ModalDialog from './ModalDialog';
import { API_BASE_URL } from '../config';

const STORAGE_KEY_STREAMING = 'analytics_copilot_streaming';
const STORAGE_KEY_SCHEME = 'color-scheme';

function getStoredTheme() {
  try {
    const val = localStorage.getItem(STORAGE_KEY_SCHEME);
    return val === 'light' || val === 'dark' ? val : 'system';
  } catch {
    return 'system';
  }
}

export default function SettingsModal({ onClose, enableStreaming, onChangeStreaming }) {
  const [theme, setTheme] = useState(getStoredTheme);
  const [streaming, setStreaming] = useState(enableStreaming);
  const [activeModel, setActiveModel] = useState('');
  const [availableModels, setAvailableModels] = useState([]);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const loadConfig = async () => {
      try {
        const res = await axios.get(`${API_BASE_URL}/api/config`);
        if (!cancelled) {
          setActiveModel(res.data.groq_model || 'openai/gpt-oss-120b');
          setAvailableModels(Array.isArray(res.data.available_models) ? res.data.available_models : []);
        }
      } catch (err) {
        if (!cancelled) {
          setStatus({ type: 'error', text: 'Could not load backend model configuration.' });
        }
      } finally {
        if (!cancelled) setLoadingConfig(false);
      }
    };
    loadConfig();
    return () => { cancelled = true; };
  }, []);

  const applyTheme = (mode) => {
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (mode === 'system') {
      try { localStorage.removeItem(STORAGE_KEY_SCHEME); } catch {}
      if (meta) meta.content = 'light dark';
    } else {
      try { localStorage.setItem(STORAGE_KEY_SCHEME, mode); } catch {}
      if (meta) meta.content = mode;
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setStatus(null);
    try {
      applyTheme(theme);
      try { localStorage.setItem(STORAGE_KEY_STREAMING, String(streaming)); } catch {}
      onChangeStreaming?.(streaming);

      if (activeModel) {
        await axios.post(`${API_BASE_URL}/api/config`, { groq_model: activeModel });
      }
      setStatus({ type: 'success', text: 'Preferences saved.' });
      setTimeout(() => onClose?.(), 350);
    } catch (err) {
      setStatus({ type: 'error', text: err.response?.data?.detail || 'Failed to save model preference.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog onClose={onClose} ariaLabel="Preferences" maxWidth="540px">
      <div className="dialog-surface">
        <div className="dialog-header">
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sliders size={18} aria-hidden="true" /> Preferences
          </h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close preferences">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Groq Model Selector */}
          <div>
            <label htmlFor="groq-model-select" className="form-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Cpu size={15} aria-hidden="true" /> Active Groq Model
            </label>
            {loadingConfig ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-secondary)', fontSize: '0.9rem', padding: '8px 0' }}>
                <Loader2 size={15} className="spinner" aria-hidden="true" /> Loading available models...
              </div>
            ) : (
              <select
                id="groq-model-select"
                className="chat-input"
                style={{ padding: '10px 14px' }}
                value={activeModel}
                onChange={(e) => setActiveModel(e.target.value)}
              >
                {availableModels.map((m) => (
                  <option key={m} value={m}>
                    {m}{m === 'openai/gpt-oss-120b' ? ' (Recommended)' : ''}
                  </option>
                ))}
                {activeModel && !availableModels.includes(activeModel) && (
                  <option value={activeModel}>{activeModel}</option>
                )}
              </select>
            )}
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '6px' }}>
              Applies immediately on the running backend. Update <code>GROQ_MODEL</code> in <code>.env</code> to persist across restarts.
            </div>
          </div>

          {/* Theme Preference */}
          <div>
            <label htmlFor="theme-select" className="form-label">Theme Preference</label>
            <select
              id="theme-select"
              className="chat-input"
              style={{ padding: '10px 14px' }}
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
            >
              <option value="system">System default</option>
              <option value="dark">Dark mode</option>
              <option value="light">Light mode</option>
            </select>
          </div>

          {/* Streaming Toggle */}
          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--text-primary)', cursor: 'pointer', fontSize: '0.95rem' }}>
              <input
                type="checkbox"
                checked={streaming}
                onChange={(e) => setStreaming(e.target.checked)}
                style={{ width: '16px', height: '16px', accentColor: 'var(--accent-primary)' }}
              />
              Enable Streaming Agent UI
            </label>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px', paddingLeft: '26px' }}>
              Show live step-by-step workflow progress while queries execute. Turn off to use the standard blocking endpoint.
            </div>
          </div>

          {status && (
            <div
              role="status"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 12px',
                borderRadius: '8px',
                fontSize: '0.85rem',
                background: status.type === 'success' ? 'rgba(34, 197, 94, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                color: status.type === 'success' ? 'var(--success)' : 'var(--danger)',
                border: `1px solid ${status.type === 'success' ? 'rgba(34, 197, 94, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
              }}
            >
              {status.type === 'success' ? <CheckCircle size={15} /> : <AlertTriangle size={15} />}
              {status.text}
            </div>
          )}
        </div>

        <div className="dialog-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 size={15} className="spinner" aria-hidden="true" /> : <Save size={15} aria-hidden="true" />}
            Save Changes
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
