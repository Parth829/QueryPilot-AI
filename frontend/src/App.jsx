import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { X, AlertTriangle, RefreshCw } from 'lucide-react';
import Sidebar from './components/Sidebar';
import ChatWorkspace from './components/ChatWorkspace';
import ArtifactPanel from './components/ArtifactPanel';
import DataSourceWizard from './components/DataSourceWizard';
import SettingsModal from './components/SettingsModal';
import { API_BASE_URL } from './config';

const PROFILES_STORAGE_KEY = 'querypilot_saved_profiles_v1';
const PREFS_STORAGE_KEY = 'querypilot_preferences_v1';
const CHAT_STORAGE_KEY = 'querypilot_chat_messages_v1';

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

const DataPreviewModal = ({ sourceName, onClose }) => {
  const [data, setData] = useState([]);
  const [tables, setTables] = useState([]);
  const [activeTable, setActiveTable] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setError(null);
      try {
        let url = `${API_BASE_URL}/api/preview?source_name=${encodeURIComponent(sourceName)}`;
        if (activeTable) {
          url += `&table_name=${encodeURIComponent(activeTable)}`;
        }
        const res = await axios.get(url);
        if (res.data.error) {
          setError(res.data.error);
        } else {
          setData(res.data.data || []);
          if (!activeTable && res.data.tables) {
            setTables(res.data.tables);
            setActiveTable(res.data.current_table);
          }
        }
      } catch (e) {
        setError(e.message);
      }
      setLoading(false);
    };
    fetchData();
  }, [sourceName, activeTable]);

  return (
    <div role="dialog" aria-modal="true" aria-label={`Data preview for ${sourceName}`} className="modal-overlay" onClick={onClose}>
      <div className="glass-panel" style={{ width: '92%', maxWidth: '1200px', height: '82vh', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--bg-elevated)' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontSize: '1.25rem' }}>Data Preview: {sourceName}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close preview">
            <X size={20} />
          </button>
        </div>

        <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
          <div style={{ width: '240px', borderRight: '1px solid var(--border-color)', overflowY: 'auto', padding: '14px 0' }}>
            <div style={{ padding: '0 18px', marginBottom: '10px', fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '1px' }}>
              Tables ({tables.length})
            </div>
            {tables.map((t) => (
              <button
                key={t}
                type="button"
                className="nav-item"
                style={{
                  width: '100%',
                  background: activeTable === t ? 'rgba(79, 140, 255, 0.14)' : 'transparent',
                  border: 'none',
                  borderRadius: 0,
                  borderLeft: activeTable === t ? '3px solid var(--accent-primary)' : '3px solid transparent',
                  padding: '9px 18px',
                  marginBottom: 0,
                  textAlign: 'left',
                  wordBreak: 'break-all',
                  fontSize: '0.86rem',
                }}
                onClick={() => setActiveTable(t)}
              >
                {t}
              </button>
            ))}
          </div>

          <div style={{ flex: 1, overflow: 'auto', backgroundColor: 'var(--bg-dark)', padding: '20px' }}>
            {loading ? (
              <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-secondary)' }}>Loading data...</div>
            ) : error ? (
              <div style={{ textAlign: 'center', padding: '40px', color: 'var(--danger)' }}>Error: {error}</div>
            ) : !Array.isArray(data) || data.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-secondary)' }}>No data available in {activeTable}</div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    {Object.keys(data[0]).map((k) => (
                      <th key={k}>{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.map((row, i) => (
                    <tr key={i}>
                      {Object.values(row).map((val, j) => (
                        <td key={j}>{String(val)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default function App() {
  const [activeArtifact, setActiveArtifact] = useState(null);
  const [dataSources, setDataSources] = useState([]);
  const [schemaMap, setSchemaMap] = useState({});
  const [showWizard, setShowWizard] = useState(false);
  const [wizardProfile, setWizardProfile] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [previewSource, setPreviewSource] = useState(null);
  const [chatKey, setChatKey] = useState(0);
  const [insertedToken, setInsertedToken] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [sourcesLoaded, setSourcesLoaded] = useState(false);

  // Saved non-secret connection profiles (name & type only — never passwords)
  const [savedProfiles, setSavedProfiles] = useState(() => loadJson(PROFILES_STORAGE_KEY, []));

  // Real persisted UI preferences
  const [preferences, setPreferences] = useState(() =>
    loadJson(PREFS_STORAGE_KEY, {
      theme: 'dark',
      enableStreaming: true,
      groqModel: 'openai/gpt-oss-120b',
    })
  );

  // Apply theme attribute to root element
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', preferences.theme || 'dark');
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // Ignore quota issues
    }
  }, [preferences]);

  const fetchSourcesAndSchema = useCallback(async () => {
    try {
      const [srcRes, schemaRes] = await Promise.all([
        axios.get(`${API_BASE_URL}/api/sources`),
        axios.get(`${API_BASE_URL}/api/schema`),
      ]);
      setDataSources(Array.isArray(srcRes.data) ? srcRes.data : []);
      setSchemaMap(schemaRes.data && typeof schemaRes.data === 'object' ? schemaRes.data : {});
    } catch (e) {
      console.error('Failed to fetch data sources/schema', e);
    } finally {
      setSourcesLoaded(true);
    }
  }, []);

  useEffect(() => {
    fetchSourcesAndSchema();
  }, [fetchSourcesAndSchema]);

  const handleSaveProfile = (profile) => {
    if (!profile?.name) return;
    setSavedProfiles((prev) => {
      const filtered = prev.filter((p) => p.name !== profile.name);
      const next = [{ name: profile.name, source_type: profile.type || profile.source_type || 'MySQL' }, ...filtered].slice(0, 5);
      try {
        localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const handleNewAnalysis = () => {
    setActiveArtifact(null);
    try {
      localStorage.removeItem(CHAT_STORAGE_KEY);
    } catch {
      // Ignore
    }
    setChatKey((prev) => prev + 1);
  };

  const handleDisconnectSource = async (sourceName) => {
    try {
      await axios.delete(`${API_BASE_URL}/api/sources/${encodeURIComponent(sourceName)}`);
      setSavedProfiles((prev) => {
        const next = prev.filter((p) => p.name !== sourceName);
        try {
          localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore
        }
        return next;
      });
      fetchSourcesAndSchema();
    } catch (e) {
      console.error('Failed to disconnect source', e);
    }
  };

  const handleInsertSchemaToken = (text) => {
    setInsertedToken({ text, nonce: Date.now() });
  };

  const openWizard = (profile = null) => {
    setWizardProfile(profile);
    setShowWizard(true);
  };

  const needsReconnect = sourcesLoaded && dataSources.length === 0 && savedProfiles.length > 0 && !bannerDismissed;
  const dataSourcesKey = dataSources.map((s) => s.name).join('|');

  return (
    <div className={`app-container ${activeArtifact ? 'artifact-open' : ''}`}>
      {/* Sidebar */}
      <div
        style={{
          width: sidebarOpen ? '280px' : '0px',
          flexShrink: 0,
          borderRight: sidebarOpen ? '1px solid var(--border-color)' : 'none',
          backgroundColor: 'var(--bg-sidebar)',
          transition: 'width 0.25s ease',
          overflow: 'hidden',
        }}
      >
        <div style={{ width: '280px', height: '100%' }}>
          <Sidebar
            onNewAnalysis={handleNewAnalysis}
            onConnectSource={() => openWizard(null)}
            dataSources={dataSources}
            schemaMap={schemaMap}
            onSourceClick={(name) => setPreviewSource(name)}
            onInsertSchemaToken={handleInsertSchemaToken}
            onDisconnectSource={handleDisconnectSource}
            onSettingsClick={() => setShowSettings(true)}
            toggleSidebar={() => setSidebarOpen(false)}
          />
        </div>
      </div>

      {/* Main Workspace */}
      <main className="main-content" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: 0, position: 'relative', backgroundColor: 'var(--bg-dark)', minWidth: 0 }}>
        <header className="top-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {!sidebarOpen && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open sidebar"
                title="Open sidebar"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </svg>
              </button>
            )}

            {dataSources.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', color: 'var(--success)' }}>
                <span className="status-dot" aria-hidden="true" />
                <span>
                  {dataSources.map((s) => `${s.name}${s.dialect ? ` (${s.dialect})` : ''}`).join(', ')}
                </span>
              </div>
            )}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            Model: <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{preferences.groqModel}</span>
          </div>
        </header>

        {/* Reconnect Banner when backend lost in-memory connection */}
        {needsReconnect && (
          <div className="reconnect-banner" role="status">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <AlertTriangle size={16} style={{ color: 'var(--warning)', flexShrink: 0 }} />
              <span>
                Previous connection <strong>{savedProfiles[0].name}</strong> ({savedProfiles[0].source_type}) is no longer active in memory (backend restarted).
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                onClick={() => openWizard(savedProfiles[0])}
              >
                <RefreshCw size={13} /> Reconnect
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setBannerDismissed(true)}
                aria-label="Dismiss reconnect banner"
              >
                <X size={15} />
              </button>
            </div>
          </div>
        )}

        <ChatWorkspace
          key={chatKey}
          setActiveArtifact={setActiveArtifact}
          hasDataSources={dataSources.length > 0}
          dataSourcesKey={dataSourcesKey}
          onConnectSource={() => openWizard(null)}
          enableStreaming={preferences.enableStreaming}
          insertedToken={insertedToken}
        />
      </main>

      {/* Right Artifact Panel */}
      {activeArtifact && (
        <aside className="artifact-panel-container" aria-label="Charts and exported data">
          <ArtifactPanel artifact={activeArtifact} onClose={() => setActiveArtifact(null)} />
        </aside>
      )}

      {/* Modals */}
      {showWizard && (
        <DataSourceWizard
          initialProfile={wizardProfile}
          onClose={() => {
            setShowWizard(false);
            setWizardProfile(null);
          }}
          onComplete={(profile) => {
            handleSaveProfile(profile);
            setBannerDismissed(false);
            setShowWizard(false);
            setWizardProfile(null);
            fetchSourcesAndSchema();
          }}
        />
      )}

      {previewSource && (
        <DataPreviewModal sourceName={previewSource} onClose={() => setPreviewSource(null)} />
      )}

      {showSettings && (
        <SettingsModal
          preferences={preferences}
          onSavePreferences={(next) => setPreferences(next)}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
