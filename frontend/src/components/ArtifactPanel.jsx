import React, { useState } from 'react';
import { X, Maximize2, Download, Table as TableIcon, BarChart2, Layers } from 'lucide-react';
import DashboardRenderer from './DashboardRenderer';

export default function ArtifactPanel({ artifact, onClose }) {
  const [activeTab, setActiveTab] = useState('chart');
  const [isMaximized, setIsMaximized] = useState(false);

  // artifact expects { dashboard, forecast, query_results }
  
  const hasChart = artifact.dashboard || artifact.forecast;
  const hasTable = artifact.query_results && artifact.query_results.length > 0;

  React.useEffect(() => {
    if (!hasChart && hasTable) {
      setActiveTab('table');
    } else if (hasChart) {
      setActiveTab('chart');
    }
  }, [artifact, hasChart, hasTable]);

  const handleDownload = () => {
    if (!artifact.query_results || artifact.query_results.length === 0) return;
    
    const headers = Object.keys(artifact.query_results[0]);
    const csvRows = [
      headers.join(','),
      ...artifact.query_results.map(row => 
        headers.map(header => {
          let val = row[header] === null ? '' : row[header];
          if (typeof val === 'string' && (val.includes(',') || val.includes('"') || val.includes('\n'))) {
            val = `"${val.replace(/"/g, '""')}"`;
          }
          return val;
        }).join(',')
      )
    ];
    
    const csvString = csvRows.join('\n');
    const blob = new Blob([csvString], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `data_export.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  return (
    <div style={isMaximized ? {
      position: 'fixed',
      top: 0,
      left: 0,
      width: '100vw',
      height: '100vh',
      backgroundColor: 'var(--bg-dark)',
      zIndex: 9999,
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden'
    } : { display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', backgroundColor: 'var(--bg-panel)' }}>
      {/* Panel Toolbar */}
      <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', backgroundColor: 'var(--bg-panel)' }}>
        <div style={{ display: 'flex', gap: '6px' }}>
          {hasChart && (
            <button
              className="btn"
              onClick={() => setActiveTab('chart')}
              style={{
                padding: '6px 12px',
                fontSize: '0.82rem',
                background: activeTab === 'chart' ? 'rgba(79, 140, 255, 0.18)' : 'transparent',
                color: activeTab === 'chart' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                border: `1px solid ${activeTab === 'chart' ? 'rgba(79, 140, 255, 0.4)' : 'var(--border-color)'}`,
              }}
            >
              <BarChart2 size={14} /> Charts
            </button>
          )}
          {hasTable && (
            <button
              className="btn"
              onClick={() => setActiveTab('table')}
              style={{
                padding: '6px 12px',
                fontSize: '0.82rem',
                background: activeTab === 'table' ? 'rgba(79, 140, 255, 0.18)' : 'transparent',
                color: activeTab === 'table' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                border: `1px solid ${activeTab === 'table' ? 'rgba(79, 140, 255, 0.4)' : 'var(--border-color)'}`,
              }}
            >
              <TableIcon size={14} /> Table
            </button>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {hasTable && (
            <button
              style={{ background: 'transparent', border: '1px solid var(--border-color)', padding: '6px 10px', borderRadius: '6px', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem' }}
              onClick={handleDownload}
              title="Export CSV"
            >
              <Download size={14} /> CSV
            </button>
          )}
          <button style={{ background: 'transparent', border: '1px solid var(--border-color)', padding: '6px', borderRadius: '6px', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => setIsMaximized(!isMaximized)} title="Toggle Fullscreen">
            <Maximize2 size={16} />
          </button>
          <button style={{ background: 'transparent', border: 'none', padding: '6px', borderRadius: '6px', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={onClose} title="Close Panel">
            <X size={20} />
          </button>
        </div>
      </div>

      {/* Content Area */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '24px', backgroundColor: 'var(--bg-dark)' }}>
        {activeTab === 'chart' && hasChart ? (
          <div style={{ animation: 'fadeIn 0.3s ease-out' }}>
            <DashboardRenderer 
              dashboard={artifact.dashboard} 
              dataResults={artifact.query_results} 
              forecast={artifact.forecast} 
            />
          </div>
        ) : activeTab === 'table' && hasTable ? (
          <div className="glass-panel" style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)', textAlign: 'left' }}>
                  {Object.keys(artifact.query_results[0]).map(k => (
                    <th key={k} style={{ padding: '10px 12px', position: 'sticky', top: 0, backgroundColor: 'var(--bg-elevated)' }}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {artifact.query_results.slice(0, 200).map((row, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                    {Object.values(row).map((val, j) => (
                      <td key={j} style={{ padding: '10px 12px', color: 'var(--text-primary)' }}>{val !== null ? String(val) : 'NULL'}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-secondary)' }}>
            No visual data available
          </div>
        )}
      </div>
    </div>
  );
}
