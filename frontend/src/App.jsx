import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { X, AlertTriangle, RefreshCw } from 'lucide-react';
import Sidebar from './components/Sidebar';
import ChatWorkspace, { clearSavedMessages } from './components/ChatWorkspace';
import ArtifactPanel from './components/ArtifactPanel';
import DataSourceWizard from './components/DataSourceWizard';
import SettingsModal from './components/SettingsModal';
import ModalDialog from './components/ModalDialog';
import SortableTable from './components/SortableTable';
import { API_BASE_URL } from './config';

const PROFILES_KEY = 'analytics_copilot_saved_profiles_v1';
const STREAMING_KEY = 'analytics_copilot_streaming';

function stripPasswordFromUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.password) parsed.password = '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function loadSavedProfiles() {
  try {
    const raw = localStorage.getItem(PROFILES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveProfiles(profiles) {
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
  } catch {}
}

function loadStreamingPref() {
  try {
    const val = localStorage.getItem(STREAMING_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

const DataPreviewModal = ({ sourceName, onClose }) => {
  const [data, setData] = useState([]);
  const [tables, setTables] = useState([]);
  const [activeTable, setActiveTable] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const fetchData = async () => {
      setLoading(true);
      setError(null);
      try {
        let url = `${API_BASE_URL}/api/preview?source_name=${encodeURIComponent(sourceName)}`;
        if (activeTable) {
          url += `&table_name=${encodeURIComponent(activeTable)}`;
        }
        const res = await axios.get(url);
        if (cancelled) return;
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
        if (!cancelled) setError(e.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchData();
    return () => { cancelled = true; };
  }, [sourceName, activeTable]);

  return (
    <ModalDialog onClose={onClose} ariaLabel={`Data Preview: ${sourceName}`} maxWidth="1160px" height="82dvh">
      <div className="dialog-surface" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
        <div className="dialog-header">
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Data Preview: {sourceName}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close data preview">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="preview-modal-body">
          <div className="preview-tables-list">
            <div style={{ padding: '0 16px', marginBottom: '10px', fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
              Tables ({tables.length})
            </div>
            {tables.map((t) => (
              <button
                type="button"
                key={t}
                className={`preview-table-btn ${activeTable === t ? 'active' : ''}`}
                onClick={() => setActiveTable(t)}
              >
                {t}
              </button>
            ))}
          </div>

          <div style={{ flex: 1, overflow: 'auto', padding: '20px', minWidth: 0 }}>
            {loading ? (
              <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-secondary)' }}>Loading data...</div>
            ) : error ? (
              <div role="alert" style={{ textAlign: 'center', padding: '40px', color: 'var(--danger)' }}>
                Error: {error}
              </div>
            ) : (
              <SortableTable rows={data} caption={`Preview of ${activeTable || sourceName}`} maxRows={100} />
            )}
          </div>
        </div>
      </div>
    </ModalDialog>
  );
};

export default function App() {
  const [activeArtifact, setActiveArtifact] = useState(null);
  const [dataSources, setDataSources] = useState([]);
  const [schemaOverview, setSchemaOverview] = useState([]);
  const [suggestedQuestions, setSuggestedQuestions] = useState([]);
  const [savedProfiles, setSavedProfiles] = useState(loadSavedProfiles);
  const [dismissedBanner, setDismissedBanner] = useState(false);

  const [showWizard, setShowWizard] = useState(false);
  const [wizardPrefill, setWizardPrefill] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [previewSource, setPreviewSource] = useState(null);
  const [chatKey, setChatKey] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [enableStreaming, setEnableStreaming] = useState(loadStreamingPref);
  const [insertToken, setInsertToken] = useState(null);

  const fetchSourcesAndSchema = useCallback(async () => {
    try {
      const [srcRes, schemaRes] = await Promise.all([
        axios.get(`${API_BASE_URL}/api/sources`),
        axios.get(`${API_BASE_URL}/api/schema`),
      ]);
      setDataSources(Array.isArray(srcRes.data) ? srcRes.data : []);
      setSchemaOverview(Array.isArray(schemaRes.data?.sources) ? schemaRes.data.sources : []);
      setSuggestedQuestions(Array.isArray(schemaRes.data?.suggested_questions) ? schemaRes.data.suggested_questions : []);
    } catch (e) {
      console.error('Failed to fetch data sources/schema', e);
    }
  }, []);

  useEffect(() => {
    fetchSourcesAndSchema();
  }, [fetchSourcesAndSchema]);

  const disconnectedProfiles = savedProfiles.filter(
    (p) => !dataSources.some((ds) => ds.name === p.name)
  );

  const handleNewAnalysis = () => {
    clearSavedMessages();
    setActiveArtifact(null);
    setChatKey((prev) => prev + 1);
  };

  const handleSourceConnected = (info) => {
    if (info?.name) {
      const nextProfile = {
        name: info.name,
        type: info.type,
        connectionHint: stripPasswordFromUrl(info.connectionString),
      };
      setSavedProfiles((prev) => {
        const updated = [nextProfile, ...prev.filter((p) => p.name !== info.name)].slice(0, 5);
        saveProfiles(updated);
        return updated;
      });
      setDismissedBanner(false);
    }
    fetchSourcesAndSchema();
    if (!info?.keepOpen) {
      setShowWizard(false);
      setWizardPrefill(null);
    }
  };

  const handleDisconnectSource = async (sourceName) => {
    try {
      await axios.delete(`${API_BASE_URL}/api/sources/${encodeURIComponent(sourceName)}`);
      setSavedProfiles((prev) => {
        const updated = prev.filter((p) => p.name !== sourceName);
        saveProfiles(updated);
        return updated;
      });
      fetchSourcesAndSchema();
    } catch (e) {
      console.error('Failed to disconnect source', e);
    }
  };

  const handleReconnectClick = (profile) => {
    setWizardPrefill(profile);
    setShowWizard(true);
  };

  const handleDismissProfile = (profileName) => {
    setSavedProfiles((prev) => {
      const updated = prev.filter((p) => p.name !== profileName);
      saveProfiles(updated);
      return updated;
    });
  };

  const handleInsertText = (text) => {
    setInsertToken({ text, nonce: Date.now() });
  };

  return (
    <div className="app-container">
      {/* Sidebar */}
      <aside className={`app-sidebar-wrap ${sidebarOpen ? 'open' : 'closed'}`} aria-label="Sidebar">
        <div style={{ width: '272px', height: '100%' }}>
          <Sidebar
            onNewAnalysis={handleNewAnalysis}
            onConnectSource={() => {
              setWizardPrefill(null);
              setShowWizard(true);
            }}
            dataSources={dataSources}
            schemaOverview={schemaOverview}
            onSourceClick={setPreviewSource}
            onInsertText={handleInsertText}
            onDisconnectSource={handleDisconnectSource}
            onSettingsClick={() => setShowSettings(true)}
            toggleSidebar={() => setSidebarOpen(false)}
          />
        </div>
      </aside>

      {/* Main Chat Workspace */}
      <main className="main-content app-main-column">
        <header className="app-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {!sidebarOpen && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open sidebar"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </svg>
              </button>
            )}

            {dataSources.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', color: 'var(--success)', fontWeight: 500 }}>
                <span className="status-dot-success" aria-hidden="true" />
                {dataSources.length} Active Connection{dataSources.length === 1 ? '' : 's'}
                {dataSources[0]?.dialect ? ` · ${dataSources[0].dialect}` : ''}
              </div>
            )}
          </div>
        </header>

        {/* Lost-Connection Reconnect Banner */}
        {!dismissedBanner && disconnectedProfiles.length > 0 && (
          <div className="reconnect-banner" role="status">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
              <AlertTriangle size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span style={{ fontSize: '0.86rem' }}>
                Previous connection <strong>{disconnectedProfiles[0].name}</strong> is no longer active (backend may have restarted).
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '5px 12px', fontSize: '0.8rem' }}
                onClick={() => handleReconnectClick(disconnectedProfiles[0])}
              >
                <RefreshCw size={13} aria-hidden="true" /> Reconnect
              </button>
              <button
                type="button"
                className="icon-btn-sm"
                aria-label="Forget saved connection"
                onClick={() => handleDismissProfile(disconnectedProfiles[0].name)}
                title="Dismiss"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <div className="chat-workspace-container">
          <ChatWorkspace
            key={chatKey}
            setActiveArtifact={setActiveArtifact}
            hasDataSources={dataSources.length > 0}
            onConnectSource={() => {
              setWizardPrefill(null);
              setShowWizard(true);
            }}
            suggestedQuestions={suggestedQuestions}
            enableStreaming={enableStreaming}
            insertToken={insertToken}
          />
        </div>
      </main>

      {/* Right Artifact Panel */}
      {activeArtifact && (
        <aside className="app-artifact-panel" aria-label="Charts and data panel">
          <ArtifactPanel artifact={activeArtifact} onClose={() => setActiveArtifact(null)} />
        </aside>
      )}

      {/* Modals */}
      {showWizard && (
        <DataSourceWizard
          prefill={wizardPrefill}
          onClose={() => {
            setShowWizard(false);
            setWizardPrefill(null);
          }}
          onComplete={handleSourceConnected}
        />
      )}

      {previewSource && (
        <DataPreviewModal sourceName={previewSource} onClose={() => setPreviewSource(null)} />
      )}

      {showSettings && (
        <SettingsModal
          onClose={() => setShowSettings(false)}
          enableStreaming={enableStreaming}
          onChangeStreaming={setEnableStreaming}
        />
      )}
    </div>
  );
}
