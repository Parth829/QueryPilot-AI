import React, { useState, useEffect } from 'react';
import {
  Database, Settings, Plus, ChevronDown, ChevronRight, Trash2, Menu,
  Search, Zap, Table2, Columns3, Eye
} from 'lucide-react';

export default function Sidebar({
  onNewAnalysis,
  onConnectSource,
  dataSources = [],
  schemaMap = {},
  onSourceClick,
  onInsertSchemaToken,
  onSettingsClick,
  onDisconnectSource,
  toggleSidebar,
}) {
  const [sourcesOpen, setSourcesOpen] = useState(true);
  const [expandedSources, setExpandedSources] = useState({});
  const [expandedTables, setExpandedTables] = useState({});
  const [tableFilter, setTableFilter] = useState('');
  const [sourceToDelete, setSourceToDelete] = useState(null);

  // Close delete confirmation modal with Escape
  useEffect(() => {
    if (!sourceToDelete) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSourceToDelete(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sourceToDelete]);

  // Auto-expand the first connected source's schema browser
  useEffect(() => {
    if (dataSources.length === 1) {
      const only = dataSources[0].name;
      setExpandedSources((prev) => (prev[only] === undefined ? { ...prev, [only]: true } : prev));
    }
  }, [dataSources]);

  const confirmDelete = () => {
    if (sourceToDelete && onDisconnectSource) {
      onDisconnectSource(sourceToDelete);
    }
    setSourceToDelete(null);
  };

  const toggleSourceExpand = (name) => {
    setExpandedSources((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const toggleTableExpand = (sourceName, tableName) => {
    const key = `${sourceName}::${tableName}`;
    setExpandedTables((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const filterLower = tableFilter.trim().toLowerCase();

  return (
    <aside
      aria-label="Sidebar navigation and schema browser"
      className="sidebar"
      style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '20px 14px', backgroundColor: 'var(--bg-sidebar)' }}
    >
      {/* Top Section */}
      <div style={{ marginBottom: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', paddingLeft: '4px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '28px', height: '28px', borderRadius: '6px', background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Zap size={16} color="white" />
            </div>
            <h2 className="display-font" style={{ fontSize: '1.05rem', margin: 0, fontWeight: 600 }}>
              Analytics Copilot
            </h2>
          </div>
          {toggleSidebar && (
            <button
              type="button"
              className="icon-btn"
              onClick={toggleSidebar}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <Menu size={18} />
            </button>
          )}
        </div>
        {onNewAnalysis && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={onNewAnalysis}
            style={{ width: '100%', justifyContent: 'center', padding: '10px 14px', fontSize: '0.88rem' }}
          >
            <Plus size={16} /> New Analysis
          </button>
        )}
      </div>

      {/* Data Sources + Collapsible Schema Browser */}
      <div style={{ flex: 1, overflowY: 'auto', paddingRight: '2px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 600, paddingLeft: '8px', marginBottom: '6px', letterSpacing: '0.06em' }}>
            DATA SOURCES & SCHEMA
          </div>

          <button
            type="button"
            className="nav-item"
            aria-expanded={sourcesOpen}
            onClick={() => setSourcesOpen(!sourcesOpen)}
            style={{ width: '100%', justifyContent: 'space-between', background: 'none', border: 'none', padding: '8px 10px', marginBottom: '4px' }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.88rem', fontWeight: 500 }}>
              <Database size={15} />
              Connected Sources ({dataSources.length})
            </span>
            {sourcesOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>

          {sourcesOpen && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {dataSources.length > 0 ? (
                <>
                  {/* Filter input when there are many tables */}
                  {Object.values(schemaMap).reduce((sum, list) => sum + (list?.length || 0), 0) > 6 && (
                    <div style={{ position: 'relative', margin: '2px 4px 6px' }}>
                      <Search size={13} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
                      <input
                        type="text"
                        value={tableFilter}
                        onChange={(e) => setTableFilter(e.target.value)}
                        placeholder="Filter tables or columns..."
                        aria-label="Filter tables or columns"
                        className="sidebar-search"
                      />
                    </div>
                  )}

                  {dataSources.map((ds) => {
                    const tables = schemaMap[ds.name] || [];
                    const isExpanded = !!expandedSources[ds.name];
                    const filteredTables = filterLower
                      ? tables.filter(
                          (t) =>
                            t.name.toLowerCase().includes(filterLower) ||
                            (t.columns || []).some((c) => c.name.toLowerCase().includes(filterLower))
                        )
                      : tables;

                    return (
                      <div key={ds.name} className="schema-source-card">
                        <div className="schema-source-header">
                          <button
                            type="button"
                            className="schema-toggle-btn"
                            aria-expanded={isExpanded}
                            onClick={() => toggleSourceExpand(ds.name)}
                            title={isExpanded ? 'Collapse tables' : 'Expand tables'}
                          >
                            {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            <span className="status-dot" aria-hidden="true" />
                            <span className="schema-source-name">{ds.name}</span>
                            {ds.dialect && <span className="dialect-pill">{ds.dialect}</span>}
                          </button>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '2px', flexShrink: 0 }}>
                            <button
                              type="button"
                              className="icon-btn icon-btn-sm"
                              onClick={() => onSourceClick && onSourceClick(ds.name)}
                              aria-label={`Preview ${ds.name}`}
                              title="Preview data"
                            >
                              <Eye size={13} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn icon-btn-sm icon-btn-danger"
                              onClick={() => setSourceToDelete(ds.name)}
                              aria-label={`Disconnect ${ds.name}`}
                              title="Disconnect source"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="schema-table-list">
                            {filteredTables.length === 0 ? (
                              <div className="schema-empty">
                                {tables.length === 0 ? 'No tables found' : 'No matching tables'}
                              </div>
                            ) : (
                              filteredTables.slice(0, 80).map((tbl) => {
                                const tKey = `${ds.name}::${tbl.name}`;
                                const tOpen = !!expandedTables[tKey] || (filterLower && tbl.columns?.some((c) => c.name.toLowerCase().includes(filterLower)));
                                return (
                                  <div key={tbl.name} className="schema-table-item">
                                    <div className="schema-table-row">
                                      <button
                                        type="button"
                                        className="icon-btn icon-btn-xs"
                                        aria-expanded={tOpen}
                                        aria-label={`${tOpen ? 'Collapse' : 'Expand'} columns for ${tbl.name}`}
                                        onClick={() => toggleTableExpand(ds.name, tbl.name)}
                                      >
                                        {tOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                      </button>
                                      <button
                                        type="button"
                                        className="schema-token-btn"
                                        onClick={() => onInsertSchemaToken && onInsertSchemaToken(tbl.name)}
                                        title={`Click to insert "${tbl.name}" into chat`}
                                      >
                                        <Table2 size={12} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
                                        <span className="truncate">{tbl.name}</span>
                                      </button>
                                      <span className="schema-col-count">{tbl.columns?.length || 0}</span>
                                    </div>

                                    {tOpen && tbl.columns && (
                                      <div className="schema-col-list">
                                        {tbl.columns.map((col) => (
                                          <button
                                            key={col.name}
                                            type="button"
                                            className="schema-col-btn"
                                            onClick={() => onInsertSchemaToken && onInsertSchemaToken(`${tbl.name}.${col.name}`)}
                                            title={`Click to insert "${tbl.name}.${col.name}" into chat`}
                                          >
                                            <Columns3 size={11} style={{ opacity: 0.7, flexShrink: 0 }} />
                                            <span className="truncate">{col.name}</span>
                                            <span className="schema-col-type">{String(col.type || '').split('(')[0]}</span>
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })
                            )}
                            {filteredTables.length > 80 && (
                              <div className="schema-empty">Showing first 80 of {filteredTables.length} tables</div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </>
              ) : (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', padding: '8px 12px' }}>
                  No sources connected
                </div>
              )}

              <button
                type="button"
                className="btn btn-secondary"
                onClick={onConnectSource}
                style={{ marginTop: '6px', width: '100%', justifyContent: 'center', fontSize: '0.82rem', padding: '8px 12px' }}
              >
                <Plus size={14} /> Add Connection
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Footer: Preferences */}
      {onSettingsClick && (
        <div style={{ paddingTop: '12px', borderTop: '1px solid var(--border-color)' }}>
          <button
            type="button"
            className="nav-item"
            onClick={onSettingsClick}
            style={{ width: '100%', background: 'none', border: 'none', marginBottom: 0, fontSize: '0.88rem', padding: '10px 12px' }}
          >
            <Settings size={16} /> Preferences
          </button>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {sourceToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="disconnect-modal-title"
          className="modal-overlay"
          onClick={() => setSourceToDelete(null)}
        >
          <div className="glass-panel" style={{ padding: '28px', maxWidth: '400px', width: '90%', textAlign: 'center', backgroundColor: 'var(--bg-elevated)' }} onClick={(e) => e.stopPropagation()}>
            <h3 id="disconnect-modal-title" style={{ marginBottom: '12px', color: 'var(--text-primary)' }}>
              Disconnect Data Source?
            </h3>
            <p style={{ marginBottom: '24px', color: 'var(--text-secondary)' }}>
              Are you sure you want to disconnect <strong>{sourceToDelete}</strong>?
            </p>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setSourceToDelete(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn"
                style={{ background: 'var(--danger)', color: '#fff' }}
                onClick={confirmDelete}
              >
                Disconnect
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
