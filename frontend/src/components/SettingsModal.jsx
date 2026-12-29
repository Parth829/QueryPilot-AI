import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { X, Save, Cpu, Sliders, Loader2, CheckCircle, AlertTriangle } from 'lucide-react';
import { API_BASE_URL } from '../config';

export default function SettingsModal({ onClose, preferences, onSavePreferences }) {
  const [theme, setTheme] = useState(preferences?.theme || 'dark');
  const [enableStreaming, setEnableStreaming] = useState(
    preferences?.enableStreaming !== undefined ? preferences.enableStreaming : true
  );
  const [groqModel, setGroqModel] = useState(preferences?.groqModel || 'openai/gpt-oss-120b');
  const [availableModels, setAvailableModels] = useState(['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b']);
  const [loadingModels, setLoadingModels] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    axios
      .get(`${API_BASE_URL}/api/settings`)
      .then((res) => {
        if (cancelled) return;
        if (res.data?.groq_model) setGroqModel(res.data.groq_model);
        if (Array.isArray(res.data?.available_models) && res.data.available_models.length > 0) {
          setAvailableModels(res.data.available_models);
        }
      })
      .catch(() => {
        // Keep fallback list
      })
      .finally(() => {
        if (!cancelled) setLoadingModels(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await axios.post(`${API_BASE_URL}/api/settings`, { groq_model: groqModel });
      onSavePreferences({ theme, enableStreaming, groqModel });
      setFeedback({ type: 'success', text: 'Preferences saved.' });
      setTimeout(() => onClose(), 450);
    } catch (err) {
      // Still apply local UI preferences even if backend rejected model
      onSavePreferences({ theme, enableStreaming, groqModel: preferences?.groqModel || groqModel });
      setFeedback({
        type: 'error',
        text: err.response?.data?.detail || 'Could not update LLM model on backend.',
      });
    }
    setSaving(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="modal-overlay"
      onClick={onClose}
    >
      <div
        className="glass-panel"
        style={{ width: '520px', maxWidth: '94vw', backgroundColor: 'var(--bg-elevated)', display: 'flex', flexDirection: 'column', maxHeight: '85vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ padding: '20px', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 id="settings-modal-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sliders size={18} /> Preferences
          </h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close preferences">
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div style={{ padding: '24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div>
            <label htmlFor="groq-model-select" style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px', color: 'var(--text-secondary)', fontSize: '0.88rem', fontWeight: 500 }}>
              <Cpu size={15} /> Active Groq Model
            </label>
            {loadingModels ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.86rem', color: 'var(--text-secondary)', padding: '10px 0' }}>
                <Loader2 size={14} className="spinner" /> Loading available models...
              </div>
            ) : (
              <select
                id="groq-model-select"
                className="chat-input"
                style={{ padding: '10px 14px', width: '100%' }}
                value={groqModel}
                onChange={(e) => setGroqModel(e.target.value)}
              >
                {availableModels.map((m) => (
                  <option key={m} value={m}>
                    {m}{m === 'openai/gpt-oss-120b' ? ' (Recommended)' : m === 'qwen/qwen3.8-27b' ? ' (Fastest)' : ''}
                  </option>
                ))}
              </select>
            )}
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '6px' }}>
              Updates the live backend model immediately for new queries.
            </div>
          </div>

          <div>
            <label htmlFor="theme-select" style={{ display: 'block', marginBottom: '8px', color: 'var(--text-secondary)', fontSize: '0.88rem', fontWeight: 500 }}>
              Theme
            </label>
            <select
              id="theme-select"
              className="chat-input"
              style={{ padding: '10px 14px', width: '100%' }}
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
            >
              <option value="dark">Dark Mode</option>
              <option value="light">Light Mode</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--text-primary)', cursor: 'pointer', fontSize: '0.92rem' }}>
              <input
                type="checkbox"
                checked={enableStreaming}
                onChange={(e) => setEnableStreaming(e.target.checked)}
                style={{ width: '16px', height: '16px', accentColor: 'var(--accent-primary)' }}
              />
              Enable Streaming Agent UI
            </label>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '6px', paddingLeft: '26px' }}>
              Show real-time LangGraph agent steps as your query runs.
            </div>
          </div>

          {feedback && (
            <div
              role="status"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '0.86rem',
                padding: '10px 12px',
                borderRadius: '8px',
                color: feedback.type === 'success' ? 'var(--success)' : 'var(--danger)',
                background: feedback.type === 'success' ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)',
                border: `1px solid ${feedback.type === 'success' ? 'rgba(34,197,94,0.25)' : 'rgba(239,68,68,0.25)'}`,
              }}
            >
              {feedback.type === 'success' ? <CheckCircle size={15} /> : <AlertTriangle size={15} />}
              <span>{feedback.text}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: '16px 20px', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>
            {saving ? <><Loader2 size={15} className="spinner" /> Saving...</> : <><Save size={15} /> Save Changes</>}
          </button>
        </div>
      </div>
    </div>
  );
}
