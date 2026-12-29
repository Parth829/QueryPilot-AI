import React, { useState } from 'react';
import {
  Database,
  Settings,
  Plus,
  ChevronDown,
  ChevronRight,
  Trash2,
  Menu,
  Zap,
  Table2,
  Eye,
  Search,
  Columns3,
} from 'lucide-react';
import ModalDialog from './ModalDialog';

export default function Sidebar({
  onNewAnalysis,
  onConnectSource,
  dataSources = [],
  schemaOverview = [],
  onSourceClick,
  onInsertText,
  onSettingsClick,
  onDisconnectSource,
  toggleSidebar,
}) {
  const [sourcesOpen, setSourcesOpen] = useState(true);
  const [expandedSources, setExpandedSources] = useState({});
  const [expandedTables, setExpandedTables] = useState({});
  const [tableFilter, setTableFilter] = useState('');
  const [sourceToDelete, setSourceToDelete] = useState(null);

  const confirmDelete = () => {
    if (sourceToDelete && onDisconnectSource) {
      onDisconnectSource(sourceToDelete);
    }
    setSourceToDelete(null);
  };

  const toggleSourceExpand = (name) => {
    setExpandedSources((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const toggleTableExpand = (key) => {
    setExpandedTables((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const getSchemaForSource = (sourceName) => {
    return schemaOverview.find((s) => s.name === sourceName)?.tables || [];
  };

  return (
    <div className="sidebar" style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '20px 14px', backgroundColor: 'var(--bg-sidebar)' }}>
      {/* Top Section */}
      <div style={{ marginBottom: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', paddingLeft: '6px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '28px', height: '28px', borderRadius: '6px', background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Zap size={16} color="white" aria-hidden="true" />
            </div>
            <h2 className="display-font" style={{ fontSize: '1.08rem', margin: 0, fontWeight: 600 }}>
              Analytics Copilot
            </h2>
          </div>
          {toggleSidebar && (
            <button type="button" className="icon-btn" onClick={toggleSidebar} aria-label="Collapse sidebar">
              <Menu size={18} aria-hidden="true" />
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
            <Plus size={16} aria-hidden="true" /> New Analysis
          </button>
        )}
      </div>

      {/* Connected Sources & Schema Browser */}
      <div style={{ flex: 1, overflowY: 'auto', paddingRight: '2px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 600, paddingLeft: '8px', marginBottom: '6px', letterSpacing: '0.06em' }}>
            DATA &amp; SCHEMA
          </div>

          <button
            type="button"
            className="nav-item"
            style={{ width: '100%', background: 'none', border: 'none', justifyContent: 'space-between', padding: '8px 10px', marginBottom: '4px' }}
            onClick={() => setSourcesOpen(!sourcesOpen)}
            aria-expanded={sourcesOpen}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.88rem', fontWeight: 500 }}>
              <Database size={15} aria-hidden="true" />
              Connected Sources
            </span>
            {sourcesOpen ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />}
          </button>

          {sourcesOpen && (
            <div style={{ paddingLeft: '6px', marginTop: '4px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {dataSources.length > 0 ? (
                dataSources.map((ds) => {
                  const tables = getSchemaForSource(ds.name);
                  const isOpen = expandedSources[ds.name] ?? true;
                  const filteredTables = tableFilter.trim()
                    ? tables.filter((t) =>
                        t.name.toLowerCase().includes(tableFilter.trim().toLowerCase()) ||
                        t.columns.some((c) => c.name.toLowerCase().includes(tableFilter.trim().toLowerCase()))
                      )
                    : tables;

                  return (
                    <div key={ds.name} className="schema-source-block">
                      <div className="schema-source-row">
                        <button
                          type="button"
                          className="schema-source-toggle"
                          onClick={() => toggleSourceExpand(ds.name)}
                          aria-expanded={isOpen}
                          title={`Toggle ${ds.name} schema`}
                        >
                          {isOpen ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}
                          <span className="status-dot-success" aria-hidden="true" />
                          <span className="schema-source-name">{ds.name}</span>
                          {ds.dialect && <span className="dialect-badge">{ds.dialect}</span>}
                        </button>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                          <button
                            type="button"
                            className="icon-btn-sm"
                            onClick={() => onSourceClick?.(ds.name)}
                            aria-label={`Preview data in ${ds.name}`}
                            title="Preview tables"
                          >
                            <Eye size={13} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="icon-btn-sm icon-btn-danger"
                            onClick={() => setSourceToDelete(ds.name)}
                            aria-label={`Disconnect ${ds.name}`}
                            title="Disconnect"
                          >
                            <Trash2 size={13} aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {isOpen && tables.length > 0 && (
                        <div className="schema-tree-list">
                          {tables.length > 8 && (
                            <div className="schema-filter-wrap">
                              <Search size={12} aria-hidden="true" style={{ opacity: 0.5, flexShrink: 0 }} />
                              <input
                                type="search"
                                value={tableFilter}
                                onChange={(e) => setTableFilter(e.target.value)}
                                placeholder={`Filter ${tables.length} tables...`}
                                aria-label={`Filter tables in ${ds.name}`}
                                className="schema-filter-input"
                              />
                            </div>
                          )}

                          {filteredTables.map((tbl) => {
                            const tKey = `${ds.name}::${tbl.name}`;
                            const tOpen = !!expandedTables[tKey];
                            return (
                              <div key={tKey} className="schema-table-item">
                                <div className="schema-table-row">
                                  <button
                                    type="button"
                                    className="schema-table-toggle"
                                    onClick={() => toggleTableExpand(tKey)}
                                    aria-expanded={tOpen}
                                    aria-label={`Toggle columns for ${tbl.name}`}
                                  >
                                    {tOpen ? <ChevronDown size={11} aria-hidden="true" /> : <ChevronRight size={11} aria-hidden="true" />}
                                    <Table2 size={12} aria-hidden="true" style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
                                    <span className="schema-table-name">{tbl.name}</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="schema-insert-btn"
                                    onClick={() => onInsertText?.(tbl.name)}
                                    title={`Insert "${tbl.name}" into chat`}
                                    aria-label={`Insert table ${tbl.name} into chat`}
                                  >
                                    +
                                  </button>
                                </div>

                                {tOpen && (
                                  <div className="schema-columns-list">
                                    {tbl.columns.map((col) => (
                                      <button
                                        key={col.name}
                                        type="button"
                                        className="schema-column-btn"
                                        onClick={() => onInsertText?.(`${tbl.name}.${col.name}`)}
                                        title={`Insert ${tbl.name}.${col.name} (${col.type})`}
                                      >
                                        <Columns3 size={10} aria-hidden="true" style={{ opacity: 0.5, flexShrink: 0 }} />
                                        <span className="schema-col-name">{col.name}</span>
                                        <span className="schema-col-type">{col.type}</span>
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}

                          {filteredTables.length === 0 && (
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', padding: '6px 8px' }}>
                              No tables match &ldquo;{tableFilter}&rdquo;
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', padding: '8px 10px' }}>
                  No sources connected
                </div>
              )}

              <button
                type="button"
                className="btn btn-secondary"
                style={{ marginTop: '6px', fontSize: '0.8rem', padding: '8px 12px', justifyContent: 'center', width: '100%' }}
                onClick={onConnectSource}
              >
                <Plus size={14} aria-hidden="true" /> Add Connection
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Footer Settings */}
      {onSettingsClick && (
        <div style={{ paddingTop: '12px', borderTop: '1px solid var(--border-color)' }}>
          <button
            type="button"
            className="nav-item"
            onClick={onSettingsClick}
            style={{ width: '100%', background: 'none', border: 'none', marginBottom: 0, fontSize: '0.88rem', padding: '10px 12px' }}
          >
            <Settings size={16} aria-hidden="true" /> Preferences
          </button>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {sourceToDelete && (
        <ModalDialog onClose={() => setSourceToDelete(null)} ariaLabel="Disconnect Data Source" maxWidth="400px">
          <div className="dialog-surface" style={{ padding: '28px', textAlign: 'center' }}>
            <h3 style={{ marginBottom: '12px', color: 'var(--text-primary)' }}>Disconnect Data Source?</h3>
            <p style={{ marginBottom: '24px', color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
              Are you sure you want to disconnect <strong>{sourceToDelete}</strong>? Its schema cache will be cleared.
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
        </ModalDialog>
      )}
    </div>
  );
}
