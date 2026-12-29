import React, { useMemo, useState, useId } from 'react';
import { ArrowUpDown, ArrowUp, ArrowDown, Search } from 'lucide-react';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export default function SortableTable({ rows = [], caption = 'Query results', maxRows = 50, compact = false }) {
  const [sortCol, setSortCol] = useState(null);
  const [sortDir, setSortDir] = useState('ascending');
  const [filterText, setFilterText] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const captionId = useId();

  const columns = useMemo(() => {
    if (!rows || rows.length === 0) return [];
    return Object.keys(rows[0]);
  }, [rows]);

  const numericColumns = useMemo(() => {
    const set = new Set();
    if (!rows || rows.length === 0) return set;
    for (const col of columns) {
      const sample = rows.find((r) => r[col] !== null && r[col] !== undefined)?.[col];
      if (typeof sample === 'number') set.add(col);
    }
    return set;
  }, [rows, columns]);

  const filteredRows = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      columns.some((col) => {
        const v = row[col];
        return v !== null && v !== undefined && String(v).toLowerCase().includes(q);
      })
    );
  }, [rows, columns, filterText]);

  const sortedRows = useMemo(() => {
    if (!sortCol) return filteredRows;
    const isNum = numericColumns.has(sortCol);
    const factor = sortDir === 'ascending' ? 1 : -1;
    return [...filteredRows].sort((a, b) => {
      const av = a[sortCol];
      const bv = b[sortCol];
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      if (isNum) return factor * (Number(av) - Number(bv));
      return factor * collator.compare(String(av), String(bv));
    });
  }, [filteredRows, sortCol, sortDir, numericColumns]);

  const handleSort = (col) => {
    const nextDir = sortCol === col && sortDir === 'ascending' ? 'descending' : 'ascending';
    setSortCol(col);
    setSortDir(nextDir);
    setStatusMsg(`Sorted by ${col}, ${nextDir}, ${filteredRows.length} rows`);
  };

  if (!rows || rows.length === 0) {
    return (
      <div className="glass-panel" style={{ padding: '20px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
        Query returned 0 rows.
      </div>
    );
  }

  const displayed = sortedRows.slice(0, maxRows);

  return (
    <div className="glass-panel sortable-table-card">
      <div className="table-toolbar">
        <div className="table-search-wrap">
          <Search size={14} aria-hidden="true" className="table-search-icon" />
          <input
            type="search"
            className="table-search-input"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder={`Filter ${rows.length} row(s)...`}
            aria-label="Filter table rows"
          />
        </div>
        <div className="table-meta-text">
          {filteredRows.length === rows.length
            ? `${rows.length} row${rows.length === 1 ? '' : 's'}`
            : `${filteredRows.length} of ${rows.length} rows`}
        </div>
      </div>

      <div className="sr-only" role="status" aria-live="polite">
        {statusMsg}
      </div>

      <div
        className="table-scroll-region"
        role="region"
        aria-labelledby={captionId}
        tabIndex={0}
        style={{ maxHeight: compact ? '340px' : '520px' }}
      >
        <table className="data-table">
          <caption id={captionId} className="sr-only">
            {caption}
          </caption>
          <thead>
            <tr>
              {columns.map((col) => {
                const isSorted = sortCol === col;
                return (
                  <th
                    key={col}
                    scope="col"
                    aria-sort={isSorted ? sortDir : undefined}
                    className="sortable-th"
                  >
                    <button
                      type="button"
                      className="sort-btn"
                      onClick={() => handleSort(col)}
                      aria-description="Sortable"
                    >
                      <span>{col}</span>
                      {isSorted ? (
                        sortDir === 'ascending' ? (
                          <ArrowUp size={13} aria-hidden="true" />
                        ) : (
                          <ArrowDown size={13} aria-hidden="true" />
                        )
                      ) : (
                        <ArrowUpDown size={12} aria-hidden="true" style={{ opacity: 0.4 }} />
                      )}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {displayed.map((row, i) => (
              <tr key={i}>
                {columns.map((col) => {
                  const val = row[col];
                  return (
                    <td key={col}>
                      {val !== null && val !== undefined ? String(val) : <span className="null-pill">NULL</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {sortedRows.length > maxRows && (
        <div className="table-footer-note">
          Showing top {maxRows} of {sortedRows.length} matching rows
        </div>
      )}
    </div>
  );
}
