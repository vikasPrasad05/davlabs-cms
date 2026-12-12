import * as XLSX from 'xlsx';
import { formatCurrency, formatDate, todayIso } from './format';

export type DataSectionKey =
  | 'clients'
  | 'projects'
  | 'amcs'
  | 'domains'
  | 'payments'
  | 'expenses'
  | 'services'
  | 'reminders';

export interface SectionMeta {
  key: DataSectionKey;
  label: string;
  sheetName: string;
  columns: { key: string; label: string; sample: string }[];
}

export const DATA_SECTIONS: SectionMeta[] = [
  {
    key: 'clients',
    label: 'Clients',
    sheetName: 'Clients',
    columns: [
      { key: 'company', label: 'Company', sample: 'Acme Traders' },
      { key: 'name', label: 'Name', sample: 'Rahul Shah' },
      { key: 'phone', label: 'Phone', sample: '+91 98765 43210' },
      { key: 'whatsapp', label: 'WhatsApp', sample: '+91 98765 43210' },
      { key: 'email', label: 'Email', sample: 'rahul@acme.in' },
      { key: 'address', label: 'Address', sample: 'Vapi, Gujarat' },
      { key: 'status', label: 'Status', sample: 'Active' },
      { key: 'services_summary', label: 'Services', sample: 'Website, AMC' },
      { key: 'notes', label: 'Notes', sample: 'Key client' },
    ],
  },
  {
    key: 'projects',
    label: 'Projects',
    sheetName: 'Projects',
    columns: [
      { key: 'client_company', label: 'Client Company', sample: 'Acme Traders' },
      { key: 'name', label: 'Project Name', sample: 'Company Website' },
      { key: 'description', label: 'Description', sample: 'React + SEO site' },
      { key: 'status', label: 'Status', sample: 'In Progress' },
      { key: 'progress', label: 'Progress', sample: '60' },
      { key: 'cost', label: 'Cost', sample: '25000' },
      { key: 'start_date', label: 'Start Date', sample: '2026-01-10' },
      { key: 'deadline', label: 'Deadline', sample: '2026-02-28' },
    ],
  },
  {
    key: 'amcs',
    label: 'AMC Plans',
    sheetName: 'AMCs',
    columns: [
      { key: 'client_company', label: 'Client Company', sample: 'Acme Traders' },
      { key: 'plan_name', label: 'Plan Name', sample: 'Standard Annual AMC' },
      { key: 'billing_cycle', label: 'Billing Cycle', sample: 'Yearly' },
      { key: 'status', label: 'Status', sample: 'Active' },
      { key: 'start_date', label: 'Start Date', sample: '2026-01-01' },
      { key: 'expiry_date', label: 'Expiry Date', sample: '2027-01-01' },
      { key: 'annual_fee', label: 'Fee', sample: '12000' },
      { key: 'covered_services', label: 'Covered Services', sample: 'Backups, Updates' },
      { key: 'notes', label: 'Notes', sample: '' },
    ],
  },
  {
    key: 'domains',
    label: 'Domains & Hosting',
    sheetName: 'Domains',
    columns: [
      { key: 'client_company', label: 'Client Company', sample: 'Acme Traders' },
      { key: 'type', label: 'Type', sample: 'Domain' },
      { key: 'domain_name', label: 'Domain Name', sample: 'acmetraders.in' },
      { key: 'provider', label: 'Provider', sample: 'Hostinger' },
      { key: 'plan_details', label: 'Plan Details', sample: '.in domain' },
      { key: 'start_date', label: 'Start Date', sample: '2026-01-01' },
      { key: 'duration_years', label: 'Years', sample: '1' },
      { key: 'expiry_date', label: 'Expiry Date', sample: '2027-01-01' },
      { key: 'renewal_cost', label: 'Renewal Cost', sample: '899' },
      { key: 'auto_renew', label: 'Auto Renew', sample: 'No' },
      { key: 'notes', label: 'Notes', sample: '' },
    ],
  },
  {
    key: 'payments',
    label: 'Payments',
    sheetName: 'Payments',
    columns: [
      { key: 'client_company', label: 'Client Company', sample: 'Acme Traders' },
      { key: 'amount', label: 'Amount', sample: '10000' },
      { key: 'status', label: 'Status', sample: 'Received' },
      { key: 'payment_date', label: 'Payment Date', sample: '2026-01-15' },
      { key: 'due_date', label: 'Due Date', sample: '' },
      { key: 'method', label: 'Method', sample: 'UPI' },
      { key: 'reference', label: 'Reference', sample: 'UTR123456' },
      { key: 'notes', label: 'Notes', sample: 'Advance' },
    ],
  },
  {
    key: 'expenses',
    label: 'Expenses',
    sheetName: 'Expenses',
    columns: [
      { key: 'client_company', label: 'Client Company', sample: 'Acme Traders' },
      { key: 'category', label: 'Category', sample: 'Hosting/Domain' },
      { key: 'title', label: 'Title', sample: 'Hostinger Renewal' },
      { key: 'amount', label: 'Amount', sample: '3500' },
      { key: 'expense_date', label: 'Date', sample: '2026-01-20' },
      { key: 'notes', label: 'Notes', sample: '' },
    ],
  },
  {
    key: 'services',
    label: 'Service History',
    sheetName: 'Services',
    columns: [
      { key: 'client_company', label: 'Client Company', sample: 'Acme Traders' },
      { key: 'service_name', label: 'Service Name', sample: 'SSL Setup' },
      { key: 'category', label: 'Category', sample: 'Maintenance' },
      { key: 'service_date', label: 'Date', sample: '2026-01-22' },
      { key: 'status', label: 'Status', sample: 'Completed' },
      { key: 'notes', label: 'Notes', sample: '' },
    ],
  },
  {
    key: 'reminders',
    label: 'Reminders',
    sheetName: 'Reminders',
    columns: [
      { key: 'client_company', label: 'Client Company', sample: 'Acme Traders' },
      { key: 'title', label: 'Title', sample: 'Follow up renewal' },
      { key: 'due_date', label: 'Due Date', sample: '2026-02-01' },
      { key: 'priority', label: 'Priority', sample: 'High' },
      { key: 'is_done', label: 'Done', sample: 'No' },
      { key: 'notes', label: 'Notes', sample: '' },
    ],
  },
];

export interface ExportPayload {
  exported_at: string;
  company_name: string;
  clients: Record<string, unknown>[];
  projects: Record<string, unknown>[];
  amcs: Record<string, unknown>[];
  domains: Record<string, unknown>[];
  payments: Record<string, unknown>[];
  expenses: Record<string, unknown>[];
  services: Record<string, unknown>[];
  reminders: Record<string, unknown>[];
}

function escapeHtml(str: unknown): string {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatCellForExport(key: string, val: unknown): string | number {
  if (val === null || val === undefined) return '';
  if (key === 'auto_renew' || key === 'is_done') {
    return Number(val) ? 'Yes' : 'No';
  }
  if (typeof val === 'number') return val;
  return String(val);
}

function formatCellForPdf(key: string, val: unknown): string {
  if (val === null || val === undefined || val === '') return '—';
  if (key === 'auto_renew' || key === 'is_done') {
    return Number(val) ? 'Yes' : 'No';
  }
  if (
    key === 'cost' ||
    key === 'annual_fee' ||
    key === 'renewal_cost' ||
    key === 'amount' ||
    key === 'total_project_cost' ||
    key === 'total_paid' ||
    key === 'outstanding_balance'
  ) {
    return formatCurrency(Number(val));
  }
  if (key.includes('date') || key === 'deadline') {
    return formatDate(String(val));
  }
  return String(val);
}

export function downloadExcelWorkbook(
  data: ExportPayload,
  selectedKeys: DataSectionKey[],
  filePrefix = 'DAVLABS-Export'
): string {
  const wb = XLSX.utils.book_new();
  const keys = selectedKeys.length > 0 ? selectedKeys : DATA_SECTIONS.map((s) => s.key);

  for (const key of keys) {
    const meta = DATA_SECTIONS.find((s) => s.key === key);
    if (!meta) continue;
    const rawRows = (data[key] || []) as Record<string, unknown>[];
    const sheetRows = rawRows.map((row) => {
      const out: Record<string, string | number> = {};
      for (const col of meta.columns) {
        out[col.label] = formatCellForExport(col.key, row[col.key]);
      }
      return out;
    });

    const ws =
      sheetRows.length > 0
        ? XLSX.utils.json_to_sheet(sheetRows)
        : XLSX.utils.aoa_to_sheet([meta.columns.map((c) => c.label)]);

    ws['!cols'] = meta.columns.map((c) => ({ wch: Math.max(14, Math.min(34, c.label.length + 8)) }));
    XLSX.utils.book_append_sheet(wb, ws, meta.sheetName);
  }

  const filename = `${filePrefix}-${todayIso()}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

export function downloadSampleExcelTemplate(sectionKey: DataSectionKey): string {
  const meta = DATA_SECTIONS.find((s) => s.key === sectionKey) ?? DATA_SECTIONS[0];
  const wb = XLSX.utils.book_new();
  const row: Record<string, string> = {};
  for (const col of meta.columns) {
    row[col.label] = col.sample;
  }
  const ws = XLSX.utils.json_to_sheet([row]);
  ws['!cols'] = meta.columns.map((c) => ({ wch: Math.max(15, Math.min(30, c.label.length + 10)) }));
  XLSX.utils.book_append_sheet(wb, ws, meta.sheetName);
  const filename = `Template-${meta.sheetName}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

export interface ParsedWorkbook {
  fileName: string;
  sheets: string[];
  rowsBySheet: Record<string, Record<string, unknown>[]>;
}

export async function parseExcelOrCsvFile(file: File): Promise<ParsedWorkbook> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const rowsBySheet: Record<string, Record<string, unknown>[]> = {};
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    rowsBySheet[name] = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
      defval: '',
      raw: false,
    });
  }
  return {
    fileName: file.name,
    sheets: wb.SheetNames,
    rowsBySheet,
  };
}

/**
 * Extracts text lines from a PDF file.
 * Supports PDFs containing an embedded JSON data stream (exported by this app)
 * as well as simple uncompressed text-based PDFs.
 */
export async function parsePdfForImport(file: File): Promise<{
  mode: 'json' | 'text' | 'unsupported';
  sectionGuess?: DataSectionKey;
  rows: Record<string, unknown>[];
  message?: string;
}> {
  const buf = await file.arrayBuffer();
  const decoder = new TextDecoder('latin1');
  const raw = decoder.decode(buf);

  // Check for DAVLABS embedded JSON payload comment
  const markerStart = '%%DAVLABS_JSON_START%%';
  const markerEnd = '%%DAVLABS_JSON_END%%';
  const sIdx = raw.indexOf(markerStart);
  const eIdx = raw.indexOf(markerEnd);
  if (sIdx !== -1 && eIdx > sIdx) {
    try {
      const jsonStr = raw.slice(sIdx + markerStart.length, eIdx).trim();
      const parsed = JSON.parse(jsonStr) as {
        type?: DataSectionKey;
        rows?: Record<string, unknown>[];
      };
      if (Array.isArray(parsed.rows) && parsed.rows.length > 0) {
        return {
          mode: 'json',
          sectionGuess: parsed.type,
          rows: parsed.rows,
        };
      }
    } catch {
      // fall through
    }
  }

  // Fallback: extract simple PDF string literals (...) inside BT..ET blocks
  const textMatches = raw.match(/\(([^()\\]{2,200})\)\s*Tj/g);
  if (textMatches && textMatches.length > 0) {
    const lines = textMatches
      .map((m) => m.replace(/^\(/, '').replace(/\)\s*Tj$/, '').trim())
      .filter(Boolean);
    if (lines.length >= 2) {
      return {
        mode: 'text',
        rows: lines.map((line, i) => ({ Row: i + 1, Text: line })),
        message:
          'PDF se text lines nikali gayi hain. Best accuracy ke liye Excel (.xlsx / .csv) file use karein.',
      };
    }
  }

  return {
    mode: 'unsupported',
    rows: [],
    message:
      'Yeh PDF compressed ya scanned image format me hai. Kripya Excel (.xlsx / .csv) format me import karein, ya DAVLABS se export kiya hua PDF use karein.',
  };
}

export function buildPdfReportHtml(
  data: ExportPayload,
  selectedKeys: DataSectionKey[]
): string {
  const keys = selectedKeys.length > 0 ? selectedKeys : DATA_SECTIONS.map((s) => s.key);
  const totalRecords = keys.reduce((sum, k) => sum + ((data[k] || []).length), 0);

  const sectionsHtml = keys
    .map((key) => {
      const meta = DATA_SECTIONS.find((s) => s.key === key);
      if (!meta) return '';
      const rows = (data[key] || []) as Record<string, unknown>[];
      const headerCells = meta.columns
        .map((c) => `<th>${escapeHtml(c.label)}</th>`)
        .join('');
      const bodyRows =
        rows.length === 0
          ? `<tr><td colspan="${meta.columns.length}" style="text-align:center;color:#6B7280;padding:10px;">No records found.</td></tr>`
          : rows
              .map(
                (r) =>
                  `<tr>${meta.columns
                    .map((c) => `<td>${escapeHtml(formatCellForPdf(c.key, r[c.key]))}</td>`)
                    .join('')}</tr>`
              )
              .join('');

      return `
        <section class="report-section">
          <h3>${escapeHtml(meta.label)} (${rows.length})</h3>
          <table>
            <thead><tr>${headerCells}</tr></thead>
            <tbody>${bodyRows}</tbody>
          </table>
        </section>
      `;
    })
    .join('');

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(data.company_name || 'DAVLABS')} - Data Report (${todayIso()})</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body {
      font-family: "Segoe UI", Tahoma, Arial, sans-serif;
      color: #111827;
      margin: 0;
      padding: 20px;
      font-size: 13px;
      line-height: 1.45;
      background: #ffffff;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2px solid #0A246A;
      padding-bottom: 10px;
      margin-bottom: 18px;
    }
    .header h1 {
      margin: 0;
      font-size: 22px;
      color: #0A246A;
    }
    .header .meta {
      text-align: right;
      color: #374151;
      font-size: 12.5px;
    }
    .report-section {
      margin-bottom: 20px;
      page-break-inside: avoid;
    }
    .report-section h3 {
      margin: 0 0 8px;
      font-size: 15px;
      color: #0A246A;
      border-left: 4px solid #0A246A;
      padding-left: 8px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th {
      background: #0A246A;
      color: #ffffff;
      font-weight: 600;
      padding: 8px 8px;
      text-align: left;
      font-size: 12px;
      white-space: nowrap;
    }
    td {
      border-bottom: 1px solid #E5E7EB;
      padding: 7px 8px;
      vertical-align: top;
      font-size: 12px;
      word-break: break-word;
    }
    tr:nth-child(even) td { background: #F9FAFB; }
    .footer {
      margin-top: 22px;
      border-top: 1px solid #D1D5DB;
      padding-top: 8px;
      font-size: 11.5px;
      color: #4B5563;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>${escapeHtml(data.company_name || 'DAVLABS SOLUTIONS')} — Data Export Report</h1>
      <div style="color:#374151;font-size:12.5px;margin-top:2px;">Sections: ${keys.length} • Total Records: ${totalRecords}</div>
    </div>
    <div class="meta">
      <div><strong>Exported:</strong> ${escapeHtml(formatDate(todayIso()))}</div>
      <div>Generated via Client Management Suite</div>
    </div>
  </div>
  ${sectionsHtml}
  <div class="footer">
    <span>${escapeHtml(data.company_name || 'DAVLABS SOLUTIONS')}</span>
    <span>Printed on ${escapeHtml(new Date().toLocaleString('en-IN'))}</span>
  </div>
</body>
</html>`;
}

