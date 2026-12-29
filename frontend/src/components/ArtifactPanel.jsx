import React, { useState } from 'react';
import { X, Maximize2, Minimize2, Download, Table as TableIcon, BarChart2 } from 'lucide-react';
import DashboardRenderer from './DashboardRenderer';
import SortableTable from './SortableTable';

export default function ArtifactPanel({ artifact, onClose }) {
  const [activeTab, setActiveTab] = useState('chart');
  const [isMaximized, setIsMaximized] = useState(false);

  const hasChart = Boolean(artifact.dashboard || artifact.forecast);
  const hasTable = Array.isArray(artifact.query_results) && artifact.query_results.length > 0;

  React.useEffect(() => {
    if (!hasChart && hasTable) {
      setActiveTab('table');
    } else if (hasChart) {
      setActiveTab('chart');
    }
  }, [artifact, hasChart, hasTable]);

  const handleDownload = () => {
    if (!hasTable) return;
    const headers = Object.keys(artifact.query_results[0]);
    const csvRows = [
      headers.join(','),
      ...artifact.query_results.map((row) =>
        headers
          .map((header) => {
            let val = row[header] === null || row[header] === undefined ? '' : row[header];
            if (typeof val === 'string' && (val.includes(',') || val.includes('"') || val.includes('\n'))) {
              val = `"${val.replace(/"/g, '""')}"`;
            }
            return val;
          })
          .join(',')
      ),
    ];

    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'query_results.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  return (
    <div
      style={
        isMaximized
          ? {
              position: 'fixed',
              inset: 0,
              width: '100dvw',
              height: '100dvh',
              backgroundColor: 'var(--bg-dark)',
              zIndex: 9999,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }
          : {
              display: 'flex',
              flexDirection: 'column',
              height: '100%',
              overflow: 'hidden',
              backgroundColor: 'var(--bg-panel)',
            }
      }
    >
      {/* Panel Toolbar */}
      <div
        style={{
          padding: '12px 16px',
          borderBottom: '1px solid var(--border-color)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          backgroundColor: 'var(--bg-surface)',
        }}
      >
        <div style={{ display: 'flex', gap: '6px' }}>
          {hasChart && (
            <button
              type="button"
              className="btn"
              onClick={() => setActiveTab('chart')}
              aria-pressed={activeTab === 'chart'}
              style={{
                padding: '6px 12px',
                fontSize: '0.82rem',
                background: activeTab === 'chart' ? 'rgba(79, 140, 255, 0.16)' : 'transparent',
                color: activeTab === 'chart' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                border: `1px solid ${activeTab === 'chart' ? 'rgba(79, 140, 255, 0.45)' : 'var(--border-color)'}`,
              }}
            >
              <BarChart2 size={14} aria-hidden="true" /> Charts
            </button>
          )}
          {hasTable && (
            <button
              type="button"
              className="btn"
              onClick={() => setActiveTab('table')}
              aria-pressed={activeTab === 'table'}
              style={{
                padding: '6px 12px',
                fontSize: '0.82rem',
                background: activeTab === 'table' ? 'rgba(79, 140, 255, 0.16)' : 'transparent',
                color: activeTab === 'table' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                border: `1px solid ${activeTab === 'table' ? 'rgba(79, 140, 255, 0.45)' : 'var(--border-color)'}`,
              }}
            >
              <TableIcon size={14} aria-hidden="true" /> Table
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {hasTable && (
            <button type="button" className="btn btn-secondary" style={{ padding: '6px 10px', fontSize: '0.78rem' }} onClick={handleDownload}>
              <Download size={13} aria-hidden="true" /> CSV
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={() => setIsMaximized(!isMaximized)}
            aria-label={isMaximized ? 'Exit fullscreen' : 'Fullscreen'}
            title={isMaximized ? 'Exit fullscreen' : 'Fullscreen'}
          >
            {isMaximized ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
          </button>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close panel" title="Close panel">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Content Area */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '20px', backgroundColor: 'var(--bg-dark)' }}>
        {activeTab === 'chart' && hasChart ? (
          <DashboardRenderer
            dashboard={artifact.dashboard}
            dataResults={artifact.query_results}
            forecast={artifact.forecast}
          />
        ) : activeTab === 'table' && hasTable ? (
          <SortableTable rows={artifact.query_results} caption="Full query results" maxRows={250} />
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-secondary)' }}>
            No visual data available
          </div>
        )}
      </div>
    </div>
  );
}
