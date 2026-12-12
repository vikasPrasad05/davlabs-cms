import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { apiRequest } from '../lib/api';
import {
  DATA_SECTIONS,
  buildPdfReportHtml,
  downloadExcelWorkbook,
  downloadSampleExcelTemplate,
  parseExcelOrCsvFile,
  parsePdfForImport,
  type DataSectionKey,
  type ExportPayload,
} from '../lib/exportUtils';

interface ImportExportPageProps {
  onStatus: (msg: string, isErr?: boolean) => void;
  refreshKey: number;
}

interface ImportResult {
  inserted: number;
  skipped: number;
  errors: string[];
}

export function ImportExportPage({ onStatus, refreshKey }: ImportExportPageProps) {
  const [data, setData] = useState<ExportPayload | null>(null);
  const [loading, setLoading] = useState(true);

  // Export state
  const [selectedExport, setSelectedExport] = useState<DataSectionKey[]>(() =>
    DATA_SECTIONS.map((s) => s.key)
  );
  const [showPdfPreview, setShowPdfPreview] = useState(false);
  const printFrameRef = useRef<HTMLIFrameElement>(null);

  // Import state
  const [importType, setImportType] = useState<DataSectionKey>('clients');
  const [fileName, setFileName] = useState('');
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [rowsBySheet, setRowsBySheet] = useState<Record<string, Record<string, unknown>[]>>({});
  const [importNote, setImportNote] = useState('');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function loadExportData() {
    setLoading(true);
    try {
      const payload = await apiRequest<ExportPayload>('/api/export');
      setData(payload);
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Failed to load export data', true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadExportData();
  }, [refreshKey]);

  function toggleExportKey(key: DataSectionKey) {
    setSelectedExport((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  function handleExportExcel() {
    if (!data) return;
    if (selectedExport.length === 0) {
      onStatus('Select at least one section to export.', true);
      return;
    }
    const filename = downloadExcelWorkbook(data, selectedExport);
    onStatus(`Exported Excel file: ${filename}`);
  }

  function handleExportPdf() {
    if (!data) return;
    if (selectedExport.length === 0) {
      onStatus('Select at least one section to export.', true);
      return;
    }
    const html = buildPdfReportHtml(data, selectedExport);
    const frame = printFrameRef.current;
    if (!frame) return;
    frame.onload = () => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
        onStatus('PDF report ready — choose "Save as PDF" in print dialog.');
      } catch {
        onStatus('Unable to open print dialog.', true);
      }
    };
    frame.srcdoc = html;
  }

  function guessSectionFromName(name: string): DataSectionKey | null {
    const low = name.toLowerCase();
    for (const sec of DATA_SECTIONS) {
      if (low.includes(sec.key) || low.includes(sec.sheetName.toLowerCase())) {
        return sec.key;
      }
    }
    return null;
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportResult(null);
    setImportNote('');
    setFileName(file.name);
    const ext = file.name.split('.').pop()?.toLowerCase() || '';

    try {
      if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
        const parsed = await parseExcelOrCsvFile(file);
        setSheetNames(parsed.sheets);
        const firstSheet = parsed.sheets[0] || '';
        setSelectedSheet(firstSheet);
        setRowsBySheet(parsed.rowsBySheet);
        const guessed = guessSectionFromName(firstSheet) || guessSectionFromName(file.name);
        if (guessed) setImportType(guessed);
        const count = (parsed.rowsBySheet[firstSheet] || []).length;
        setImportNote(`Loaded ${count} row(s) from "${file.name}" (${parsed.sheets.length} sheet(s)).`);
        onStatus(`Loaded ${file.name} for import preview.`);
      } else if (ext === 'pdf') {
        const parsed = await parsePdfForImport(file);
        if (parsed.mode === 'unsupported' || parsed.rows.length === 0) {
          setSheetNames([]);
          setSelectedSheet('');
          setRowsBySheet({});
          setImportNote(parsed.message || 'Could not extract tabular rows from this PDF.');
          onStatus(parsed.message || 'Unsupported PDF format for import.', true);
          return;
        }
        setSheetNames(['PDF Data']);
        setSelectedSheet('PDF Data');
        setRowsBySheet({ 'PDF Data': parsed.rows });
        if (parsed.sectionGuess) setImportType(parsed.sectionGuess);
        setImportNote(
          parsed.message || `Extracted ${parsed.rows.length} row(s) from PDF "${file.name}".`
        );
        onStatus(`Parsed ${parsed.rows.length} row(s) from PDF.`);
      } else {
        setSheetNames([]);
        setSelectedSheet('');
        setRowsBySheet({});
        setImportNote('Please select an .xlsx, .xls, .csv, or .pdf file.');
        onStatus('Unsupported file type.', true);
      }
    } catch (err) {
      setSheetNames([]);
      setSelectedSheet('');
      setRowsBySheet({});
      const msg = err instanceof Error ? err.message : 'Failed to parse file.';
      setImportNote(msg);
      onStatus(msg, true);
    }
  }

  const previewRows = selectedSheet ? rowsBySheet[selectedSheet] || [] : [];
  const previewCols = previewRows.length > 0 ? Object.keys(previewRows[0]).slice(0, 8) : [];

  async function handleRunImport() {
    if (previewRows.length === 0) {
      onStatus('No rows loaded to import.', true);
      return;
    }
    setImporting(true);
    setImportResult(null);
    try {
      const res = await apiRequest<ImportResult>('/api/import', 'POST', {
        type: importType,
        rows: previewRows,
      });
      setImportResult(res);
      onStatus(`Import complete: ${res.inserted} inserted, ${res.skipped} skipped.`);
      await loadExportData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Import failed.';
      onStatus(msg, true);
    } finally {
      setImporting(false);
    }
  }

  const totalSelectedRecords = data
    ? selectedExport.reduce((sum, key) => sum + ((data[key] || []).length), 0)
    : 0;

  return (
    <div className="space-y-[10px] text-[13px]">
      {/* EXPORT SECTION */}
      <section className="win-raised p-[10px] space-y-[10px]">
        <div className="flex flex-wrap items-center justify-between gap-[6px] border-b border-[#808080] pb-[6px]">
          <span className="font-bold text-[14px] text-[#0A246A]">1. Export Data (Excel / PDF)</span>
          <div className="flex items-center gap-[4px]">
            <button
              type="button"
              onClick={() => setSelectedExport(DATA_SECTIONS.map((s) => s.key))}
              className="win-btn win-btn-sm"
            >
              Select All
            </button>
            <button
              type="button"
              onClick={() => setSelectedExport([])}
              className="win-btn win-btn-sm"
            >
              Clear
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-[6px]">
          {DATA_SECTIONS.map((sec) => {
            const count = data ? (data[sec.key] || []).length : 0;
            const checked = selectedExport.includes(sec.key);
            return (
              <label
                key={sec.key}
                className="win-sunken bg-white px-[8px] py-[6px] flex items-center justify-between gap-[6px] cursor-pointer text-[13px]"
              >
                <span className="flex items-center gap-[6px] min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleExportKey(sec.key)}
                  />
                  <span className="truncate font-medium">{sec.label}</span>
                </span>
                <span className="tabular-nums text-[12px] font-bold text-[#404040] shrink-0">
                  {loading ? '…' : count}
                </span>
              </label>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-[8px] pt-[2px]">
          <span className="text-[12.5px] text-[#333333]">
            Selected: <strong>{selectedExport.length}</strong> section(s) •{' '}
            <strong className="tabular-nums">{totalSelectedRecords}</strong> record(s)
          </span>
          <div className="flex flex-wrap items-center gap-[6px]">
            <button
              type="button"
              onClick={() => setShowPdfPreview((v) => !v)}
              disabled={loading || !data || selectedExport.length === 0}
              className="win-btn"
            >
              {showPdfPreview ? 'Hide PDF Preview' : 'Preview PDF'}
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={loading || !data || selectedExport.length === 0}
              className="win-btn"
            >
              Export PDF / Print
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={loading || !data || selectedExport.length === 0}
              className="win-btn win-btn-default"
            >
              Export Excel (.xlsx)
            </button>
          </div>
        </div>

        {showPdfPreview && data && selectedExport.length > 0 && (
          <div className="win-sunken p-[2px] bg-white">
            <iframe
              title="PDF Export Preview"
              srcDoc={buildPdfReportHtml(data, selectedExport)}
              className="w-full h-[380px] bg-white border-0"
            />
          </div>
        )}
      </section>

      {/* IMPORT SECTION */}
      <section className="win-raised p-[10px] space-y-[10px]">
        <div className="flex flex-wrap items-center justify-between gap-[6px] border-b border-[#808080] pb-[6px]">
          <span className="font-bold text-[14px] text-[#0A246A]">2. Import Data (Excel / CSV / PDF)</span>
          <button
            type="button"
            onClick={() => {
              const fn = downloadSampleExcelTemplate(importType);
              onStatus(`Downloaded sample template: ${fn}`);
            }}
            className="win-btn win-btn-sm"
          >
            Download Sample Template (.xlsx)
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-[6px] items-center">
          <div className="flex items-center gap-[6px]">
            <label htmlFor="imp-type" className="shrink-0 font-bold">
              Target Table:
            </label>
            <select
              id="imp-type"
              value={importType}
              onChange={(e) => setImportType(e.target.value as DataSectionKey)}
              className="win-select flex-1 min-w-0"
            >
              {DATA_SECTIONS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-[6px]">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,.pdf"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="win-btn"
            >
              Choose File...
            </button>
            <span className="truncate text-[12.5px] text-[#333333]">
              {fileName || 'No file selected (.xlsx, .csv, .pdf)'}
            </span>
          </div>

          {sheetNames.length > 1 && (
            <div className="flex items-center gap-[6px]">
              <label htmlFor="imp-sheet" className="shrink-0">
                Sheet:
              </label>
              <select
                id="imp-sheet"
                value={selectedSheet}
                onChange={(e) => {
                  const next = e.target.value;
                  setSelectedSheet(next);
                  const guessed = guessSectionFromName(next);
                  if (guessed) setImportType(guessed);
                }}
                className="win-select flex-1 min-w-0"
              >
                {sheetNames.map((n) => (
                  <option key={n} value={n}>
                    {n} ({(rowsBySheet[n] || []).length})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="text-[12.5px] text-[#333333]">
          Tip: Pehle <strong>Clients</strong> import karein, fir <strong>Projects / AMC / Domains / Payments</strong> import karein taaki <em>Client Company</em> automatically match ho sake.
        </div>

        {importNote && (
          <div className="win-sunken bg-white px-[8px] py-[6px] text-[12.5px]">{importNote}</div>
        )}

        {previewRows.length > 0 && (
          <div className="space-y-[6px]">
            <div className="flex flex-wrap items-center justify-between gap-[6px]">
              <span className="font-bold">
                Preview (first {Math.min(10, previewRows.length)} of {previewRows.length} rows)
              </span>
              <button
                type="button"
                onClick={handleRunImport}
                disabled={importing}
                className="win-btn win-btn-default"
              >
                {importing ? 'Importing...' : `Import ${previewRows.length} Row(s) into ${DATA_SECTIONS.find((s) => s.key === importType)?.label}`}
              </button>
            </div>

            <div className="win-grid-wrap max-h-[260px] overflow-auto">
              <table className="win-grid">
                <thead>
                  <tr>
                    <th className="w-[36px] text-center">#</th>
                    {previewCols.map((col) => (
                      <th key={col}>{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {previewRows.slice(0, 10).map((row, idx) => (
                    <tr key={idx}>
                      <td className="text-center tabular-nums">{idx + 1}</td>
                      {previewCols.map((col) => (
                        <td key={col}>{String(row[col] ?? '') || '—'}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {importResult && (
          <div className="win-sunken bg-white p-[8px] space-y-[4px]">
            <div className="font-bold text-[#0A246A]">
              Import Summary — Inserted: {importResult.inserted} • Skipped: {importResult.skipped}
            </div>
            {importResult.errors.length > 0 && (
              <ul className="list-disc pl-[18px] text-[12.5px] text-[#991B1B] space-y-[2px]">
                {importResult.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <iframe
        ref={printFrameRef}
        title="Print Data Report"
        className="hidden"
        style={{ display: 'none' }}
      />
    </div>
  );
}

