import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import QRCode from 'qrcode';
import davlabsLogo from '../assets/davlabs-logo.jpg?inline';
import { WinDialog } from './WinDialog';
import { apiRequest } from '../lib/api';
import { addDaysIso, formatCurrency, formatDate, todayIso } from '../lib/format';
import type { AmcContract, ClientWithStats, Project } from '../lib/types';

interface QuoteItem {
  id: string;
  description: string;
  qty: number;
  rate: number;
}

interface CompanyProfile {
  logoDataUrl: string;
  logoSubtitle: string;
  address: string;
  tagline: string;
  contact: string;
  gstin: string;
  hsnSac: string;
  bankDetails: string;
  upiId: string;
}

interface QuoteDialogProps {
  open: boolean;
  onClose: () => void;
  client: ClientWithStats;
  project?: Project | null;
  amc?: AmcContract | null;
  mode?: 'quote' | 'amc-bill';
  onStatus?: (msg: string, isErr?: boolean) => void;
  onSaved?: () => void;
}

const DEFAULT_QUOTE_TERMS =
  '1. 50% advance payment required to initiate the project.\n2. Remaining 50% payable upon completion & before final handover.\n3. This quotation is valid for 15 days from the date of issue.\n4. Any additional features outside the agreed scope will be billed separately.';

const DEFAULT_AMC_BILL_TERMS =
  '1. Payment is due within 7 days of the bill date.\n2. Please mention the Bill # when making payment via UPI / Bank Transfer.\n3. AMC services continue as per the agreed billing cycle upon payment confirmation.\n4. Any out-of-scope work will be billed separately.';

const STORAGE_KEY = 'davlabs_quote_company_profile_v1';

const DEFAULT_COMPANY_PROFILE: CompanyProfile = {
  logoDataUrl: davlabsLogo,
  logoSubtitle: 'Solution',
  address:
    'H.O 111, Sadiani Plaza, Near Telephone Exchange, Opp Vimal Arced, Char Rasta, GIDC, Vapi - 396 195, Gujarat, India.',
  tagline: 'Software Development • Web Solutions • Digital Services',
  contact: '+91 7383149649',
  gstin: '',
  hsnSac: '998314',
  bankDetails: '',
  upiId: '',
};

function loadSavedCompanyProfile(): CompanyProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_COMPANY_PROFILE;
    const parsed = JSON.parse(raw) as Partial<CompanyProfile>;
    return {
      logoDataUrl: parsed.logoDataUrl || DEFAULT_COMPANY_PROFILE.logoDataUrl,
      logoSubtitle: parsed.logoSubtitle ?? DEFAULT_COMPANY_PROFILE.logoSubtitle,
      address: parsed.address ?? DEFAULT_COMPANY_PROFILE.address,
      tagline: parsed.tagline ?? DEFAULT_COMPANY_PROFILE.tagline,
      contact: parsed.contact ?? DEFAULT_COMPANY_PROFILE.contact,
      gstin: parsed.gstin ?? DEFAULT_COMPANY_PROFILE.gstin,
      hsnSac: parsed.hsnSac ?? DEFAULT_COMPANY_PROFILE.hsnSac,
      bankDetails: parsed.bankDetails ?? DEFAULT_COMPANY_PROFILE.bankDetails,
      upiId: parsed.upiId ?? DEFAULT_COMPANY_PROFILE.upiId,
    };
  } catch {
    return DEFAULT_COMPANY_PROFILE;
  }
}

function saveCompanyProfile(profile: CompanyProfile) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota errors
  }
}

function escapeHtml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function QuoteDialog({
  open,
  onClose,
  client,
  project = null,
  amc = null,
  mode = 'quote',
  onStatus,
  onSaved,
}: QuoteDialogProps) {
  const isBill = mode === 'amc-bill';
  const [tab, setTab] = useState<'edit' | 'preview'>('edit');
  const [company, setCompany] = useState<CompanyProfile>(() => loadSavedCompanyProfile());
  const [showCompanyEditor, setShowCompanyEditor] = useState(false);

  const [quoteNo, setQuoteNo] = useState('');
  const [quoteDate, setQuoteDate] = useState(todayIso());
  const [validUntil, setValidUntil] = useState(addDaysIso(15));

  const [subject, setSubject] = useState('');
  const [items, setItems] = useState<QuoteItem[]>([]);
  const [discount, setDiscount] = useState('0');
  const [taxPercent, setTaxPercent] = useState('0');
  const [terms, setTerms] = useState(DEFAULT_QUOTE_TERMS);
  const [upiQrDataUrl, setUpiQrDataUrl] = useState('');
  const [savingHistory, setSavingHistory] = useState(false);

  const printFrameRef = useRef<HTMLIFrameElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    if (isBill && !amc) return;
    if (!isBill && !project) return;
    const today = todayIso();
    const compactDate = today.replaceAll('-', '');
    setTab('edit');
    setCompany(loadSavedCompanyProfile());
    setShowCompanyEditor(false);
    setQuoteDate(today);
    setDiscount('0');
    setTaxPercent('0');

    if (isBill && amc) {
      const cycle = amc.billing_cycle || 'Yearly';
      const covered = amc.covered_services?.replaceAll('\n', ', ').trim();
      setQuoteNo(`AMC-BILL-${compactDate}-${amc.id}`);
      setValidUntil(addDaysIso(7));
      setSubject(`AMC Bill for ${amc.plan_name} (${cycle})`);
      setItems([
        {
          id: `amc-${amc.id}-1`,
          description: covered
            ? `${amc.plan_name} (${cycle} AMC) — ${covered}`
            : `${amc.plan_name} (${cycle} AMC)`,
          qty: 1,
          rate: Number(amc.annual_fee || 0),
        },
      ]);
      setTerms(DEFAULT_AMC_BILL_TERMS);
    } else if (project) {
      setQuoteNo(`QT-${compactDate}-${project.id}`);
      setValidUntil(addDaysIso(15));
      setSubject(`Quotation for ${project.name}`);
      setItems([
        {
          id: `item-${project.id}-1`,
          description: project.description ? `${project.name} — ${project.description}` : project.name,
          qty: 1,
          rate: Number(project.cost || 0),
        },
      ]);
      setTerms(DEFAULT_QUOTE_TERMS);
    }
  }, [open, isBill, project, amc]);

  const subtotal = useMemo(
    () => items.reduce((sum, item) => sum + Number(item.qty || 0) * Number(item.rate || 0), 0),
    [items]
  );
  const discountAmt = Math.max(0, Number(discount || 0));
  const taxableAmt = Math.max(0, subtotal - discountAmt);
  const taxPct = Math.max(0, Number(taxPercent || 0));
  const taxAmt = Math.round((taxableAmt * taxPct) / 100);
  const grandTotal = taxableAmt + taxAmt;

  useEffect(() => {
    const upi = company.upiId.trim();
    if (!open || !upi || grandTotal <= 0) {
      setUpiQrDataUrl('');
      return;
    }
    const payeeName = encodeURIComponent(company.logoSubtitle.trim() || 'DAVLABS SOLUTIONS');
    const note = encodeURIComponent(quoteNo || 'Payment');
    const uri = `upi://pay?pa=${encodeURIComponent(upi)}&pn=${payeeName}&am=${grandTotal.toFixed(2)}&cu=INR&tn=${note}`;
    let active = true;
    QRCode.toDataURL(uri, { width: 130, margin: 1 })
      .then((url) => {
        if (active) setUpiQrDataUrl(url);
      })
      .catch(() => {
        if (active) setUpiQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, company.upiId, company.logoSubtitle, grandTotal, quoteNo]);

  function updateCompany(patch: Partial<CompanyProfile>) {
    setCompany((prev) => {
      const next = { ...prev, ...patch };
      saveCompanyProfile(next);
      return next;
    });
  }

  function handleLogoSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onStatus?.('Please select a valid image file (PNG, JPG, SVG, WebP).', true);
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      onStatus?.('Logo file is too large (max 2 MB).', true);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateCompany({ logoDataUrl: reader.result });
        onStatus?.(`Company logo updated (${file.name}).`);
      }
    };
    reader.onerror = () => {
      onStatus?.('Failed to read selected logo file.', true);
    };
    reader.readAsDataURL(file);
  }

  function resetCompanyToDefault() {
    setCompany(DEFAULT_COMPANY_PROFILE);
    saveCompanyProfile(DEFAULT_COMPANY_PROFILE);
    onStatus?.('Company logo and details reset to DAVLABS default.');
  }

  function addItem() {
    setItems((prev) => [
      ...prev,
      { id: `item-${Date.now()}-${prev.length + 1}`, description: '', qty: 1, rate: 0 },
    ]);
  }

  function updateItem(id: string, patch: Partial<QuoteItem>) {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }

  function removeItem(id: string) {
    setItems((prev) => (prev.length > 1 ? prev.filter((it) => it.id !== id) : prev));
  }

  function buildPrintableHtml(): string {
    const rowsHtml = items
      .map((it, idx) => {
        const lineTotal = Number(it.qty || 0) * Number(it.rate || 0);
        return `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td>${escapeHtml(it.description || '—')}</td>
            <td style="text-align:right;">${Number(it.qty || 0)}</td>
            <td style="text-align:right;">${escapeHtml(formatCurrency(it.rate))}</td>
            <td style="text-align:right;font-weight:700;">${escapeHtml(formatCurrency(lineTotal))}</td>
          </tr>
        `;
      })
      .join('');

    const clientContactLines = [
      client.company ? `<strong>${escapeHtml(client.company)}</strong>` : '',
      client.name ? `Attn: ${escapeHtml(client.name)}` : '',
      client.phone ? `Phone: ${escapeHtml(client.phone)}` : '',
      client.email ? `Email: ${escapeHtml(client.email)}` : '',
      client.address ? escapeHtml(client.address) : '',
    ]
      .filter(Boolean)
      .join('<br/>');

    const termsHtml = escapeHtml(terms).replaceAll('\n', '<br/>');

    return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(quoteNo)} - ${escapeHtml(client.company || client.name)}</title>
  <style>
    @page {
      size: A4;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    body {
      font-family: "Segoe UI", Tahoma, Arial, sans-serif;
      color: #111827;
      margin: 0;
      padding: 46px 40px 32px;
      font-size: 13px;
      line-height: 1.5;
      background: #ffffff;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0A246A;
      padding-bottom: 16px;
      margin-bottom: 22px;
    }
    .brand-lockup {
      display: inline-block;
      text-align: center;
      margin-bottom: 4px;
    }
    .brand-logo {
      height: 52px;
      width: auto;
      max-width: 220px;
      object-fit: contain;
      display: block;
      margin: 0 auto 2px;
    }
    .brand-sub {
      margin: 0;
      font-size: 13px;
      font-weight: 700;
      color: #0A246A;
      letter-spacing: 1.6px;
      text-transform: uppercase;
      line-height: 1.1;
    }
    .brand p {
      margin: 2px 0 0;
      color: #4B5563;
      font-size: 12px;
    }
    .brand-address {
      max-width: 380px;
      line-height: 1.4;
    }
    .quote-badge {
      text-align: right;
    }
    .quote-badge h2 {
      margin: 0;
      font-size: 22px;
      color: #0A246A;
      letter-spacing: 1px;
    }
    .quote-meta {
      margin-top: 8px;
      font-size: 12px;
      color: #374151;
    }
    .two-col {
      display: flex;
      justify-content: space-between;
      gap: 32px;
      margin-bottom: 20px;
    }
    .info-block {
      flex: 1;
      padding: 2px 0;
    }
    .info-title {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      color: #0A246A;
      margin-bottom: 6px;
      letter-spacing: 0.5px;
    }
    .subject {
      margin-bottom: 16px;
      padding: 8px 12px;
      background: #EFF6FF;
      border-left: 3px solid #0A246A;
      font-weight: 600;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 18px;
    }
    th {
      background: #0A246A;
      color: #ffffff;
      font-weight: 600;
      padding: 9px 10px;
      text-align: left;
      font-size: 12px;
    }
    td {
      border-bottom: 1px solid #E5E7EB;
      padding: 9px 10px;
      vertical-align: top;
    }
    .totals-wrap {
      display: flex;
      justify-content: flex-end;
      margin-bottom: 24px;
    }
    .totals {
      width: 280px;
    }
    .totals-row {
      display: flex;
      justify-content: space-between;
      padding: 6px 10px;
      font-size: 12.5px;
      color: #374151;
    }
    .totals-row.grand {
      margin-top: 4px;
      background: #0A246A;
      color: #ffffff;
      font-weight: 700;
      font-size: 14px;
      padding: 8px 10px;
    }
    .terms {
      padding-top: 10px;
      font-size: 12px;
      color: #374151;
    }
    .terms h4 {
      margin: 0 0 6px;
      font-size: 12px;
      color: #111827;
      text-transform: uppercase;
    }
    .footer {
      margin-top: auto;
      padding-top: 48px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      font-size: 12px;
      color: #4B5563;
    }
    .sig-line {
      border-top: 1px solid #6B7280;
      width: 180px;
      text-align: center;
      padding-top: 5px;
      color: #111827;
      font-weight: 600;
    }
    @media print {
      body {
        padding: 18mm 16mm 14mm;
      }
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      <div class="brand-lockup">
        <img src="${company.logoDataUrl}" alt="Company Logo" class="brand-logo" />
        ${company.logoSubtitle.trim() ? `<div class="brand-sub">${escapeHtml(company.logoSubtitle.trim())}</div>` : ''}
      </div>
      ${company.address.trim() ? `<p class="brand-address">${escapeHtml(company.address.trim())}</p>` : ''}
      ${company.tagline.trim() ? `<p>${escapeHtml(company.tagline.trim())}</p>` : ''}
      ${company.contact.trim() ? `<p>${escapeHtml(company.contact.trim())}</p>` : ''}
      ${company.gstin.trim() ? `<p><strong>GSTIN:</strong> ${escapeHtml(company.gstin.trim())}${company.hsnSac.trim() ? ` &nbsp;|&nbsp; <strong>HSN/SAC:</strong> ${escapeHtml(company.hsnSac.trim())}` : ''}</p>` : company.hsnSac.trim() ? `<p><strong>HSN/SAC:</strong> ${escapeHtml(company.hsnSac.trim())}</p>` : ''}
    </div>
    <div class="quote-badge">
      <h2>${isBill ? 'AMC BILL' : 'QUOTATION'}</h2>
      <div class="quote-meta">
        <div><strong>${isBill ? 'Bill #:' : 'Quote #:'}</strong> ${escapeHtml(quoteNo)}</div>
        <div><strong>Date:</strong> ${escapeHtml(formatDate(quoteDate))}</div>
        <div><strong>${isBill ? 'Due Date:' : 'Valid Until:'}</strong> ${escapeHtml(formatDate(validUntil))}</div>
      </div>
    </div>
  </div>

  <div class="two-col">
    <div class="info-block">
      <div class="info-title">${isBill ? 'Bill To' : 'Prepared For'}</div>
      <div>${clientContactLines}</div>
    </div>
    ${
      isBill && amc
        ? `<div class="info-block">
      <div class="info-title">AMC Details</div>
      <div><strong>Plan:</strong> ${escapeHtml(amc.plan_name || '—')}</div>
      <div><strong>Billing Cycle:</strong> ${escapeHtml(amc.billing_cycle || 'Yearly')}</div>
      ${amc.start_date ? `<div><strong>Start Date:</strong> ${escapeHtml(formatDate(amc.start_date))}</div>` : ''}
      ${amc.expiry_date ? `<div><strong>Expiry / Next Cycle:</strong> ${escapeHtml(formatDate(amc.expiry_date))}</div>` : ''}
      <div><strong>Status:</strong> ${escapeHtml(amc.status || '—')}</div>
    </div>`
        : `<div class="info-block">
      <div class="info-title">Project Details</div>
      <div><strong>Project:</strong> ${escapeHtml(project?.name || '—')}</div>
      ${project?.start_date ? `<div><strong>Start Date:</strong> ${escapeHtml(formatDate(project.start_date))}</div>` : ''}
      ${project?.deadline ? `<div><strong>Target Deadline:</strong> ${escapeHtml(formatDate(project.deadline))}</div>` : ''}
      <div><strong>Status:</strong> ${escapeHtml(project?.status || '—')}</div>
    </div>`
    }
  </div>

  <div class="subject">Subject: ${escapeHtml(subject)}</div>

  <table>
    <thead>
      <tr>
        <th style="width:44px;text-align:center;">#</th>
        <th>Description</th>
        <th style="width:65px;text-align:right;">Qty</th>
        <th style="width:110px;text-align:right;">Rate</th>
        <th style="width:120px;text-align:right;">Amount</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="totals-wrap">
    <div class="totals">
      <div class="totals-row">
        <span>Subtotal</span>
        <span>${escapeHtml(formatCurrency(subtotal))}</span>
      </div>
      ${
        discountAmt > 0
          ? `<div class="totals-row"><span>Discount</span><span>- ${escapeHtml(formatCurrency(discountAmt))}</span></div>`
          : ''
      }
      ${
        taxPct > 0
          ? `<div class="totals-row"><span>Tax / GST (${taxPct}%)</span><span>${escapeHtml(formatCurrency(taxAmt))}</span></div>`
          : ''
      }
      <div class="totals-row grand">
        <span>Grand Total</span>
        <span>${escapeHtml(formatCurrency(grandTotal))}</span>
      </div>
    </div>
  </div>

  ${
    company.bankDetails.trim() || upiQrDataUrl || company.upiId.trim()
      ? `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding:10px 12px;background:#F8FAFC;border:1px solid #E5E7EB;margin-bottom:14px;">
          <div style="font-size:11.5px;color:#374151;flex:1;">
            <div style="font-weight:700;color:#0A246A;text-transform:uppercase;font-size:11px;margin-bottom:4px;">Payment Details</div>
            ${company.bankDetails.trim() ? `<div style="white-space:pre-line;">${escapeHtml(company.bankDetails.trim())}</div>` : ''}
            ${company.upiId.trim() ? `<div style="margin-top:4px;"><strong>UPI ID:</strong> ${escapeHtml(company.upiId.trim())}</div>` : ''}
          </div>
          ${
            upiQrDataUrl
              ? `<div style="text-align:center;shrink:0;">
                  <img src="${upiQrDataUrl}" alt="UPI QR" style="width:96px;height:96px;border:1px solid #D1D5DB;background:#fff;padding:3px;" />
                  <div style="font-size:10px;color:#374151;font-weight:600;margin-top:2px;">Scan &amp; Pay (${escapeHtml(formatCurrency(grandTotal))})</div>
                </div>`
              : ''
          }
        </div>`
      : ''
  }

  ${
    terms.trim()
      ? `<div class="terms"><h4>Terms &amp; Conditions</h4><div>${termsHtml}</div></div>`
      : ''
  }

  <div class="footer">
    <div>Thank you for your business!</div>
    <div class="sig-line">Authorized Signatory</div>
  </div>
</body>
</html>`;
  }

  function handlePrint() {
    const html = buildPrintableHtml();
    const frame = printFrameRef.current;
    if (!frame) return;
    frame.onload = () => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
        onStatus?.(`${isBill ? 'AMC Bill' : 'Quotation'} ${quoteNo} ready to print / save as PDF.`);
      } catch {
        onStatus?.('Unable to open print dialog.', true);
      }
    };
    frame.srcdoc = html;
  }

  function handleDownloadHtml() {
    const html = buildPrintableHtml();
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${quoteNo || (isBill ? 'amc-bill' : 'quotation')}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onStatus?.(`Downloaded ${quoteNo}.html`);
  }

  async function handleSaveToHistory() {
    setSavingHistory(true);
    try {
      await apiRequest('/api/quotes', 'POST', {
        client_id: client.id,
        project_id: project?.id ?? null,
        amc_id: amc?.id ?? null,
        doc_type: isBill ? 'amc-bill' : 'quote',
        doc_no: quoteNo,
        doc_date: quoteDate,
        due_date: validUntil,
        subject,
        items_json: JSON.stringify(items),
        discount: discountAmt,
        tax_percent: taxPct,
        grand_total: grandTotal,
        status: 'Draft',
        terms,
      });
      onStatus?.(`Saved ${isBill ? 'AMC Bill' : 'Quotation'} ${quoteNo} to client history.`);
      onSaved?.();
    } catch (err) {
      onStatus?.(err instanceof Error ? err.message : 'Failed to save to history', true);
    } finally {
      setSavingHistory(false);
    }
  }

  function buildShareMessage(): string {
    const label = isBill ? 'AMC Bill' : 'Quotation';
    const lines = [
      `Hello ${client.name || client.company},`,
      `Please find your ${label} details from ${company.logoSubtitle.trim() || 'DAVLABS SOLUTIONS'}:`,
      `• ${label} #: ${quoteNo}`,
      `• Subject: ${subject}`,
      `• Total Amount: ${formatCurrency(grandTotal)}`,
      `• ${isBill ? 'Due Date' : 'Valid Until'}: ${formatDate(validUntil)}`,
    ];
    if (company.upiId.trim()) {
      lines.push(`• UPI ID: ${company.upiId.trim()}`);
    }
    if (company.bankDetails.trim()) {
      lines.push(`• Bank Details: ${company.bankDetails.trim().replaceAll('\n', ', ')}`);
    }
    lines.push('Thank you!');
    return lines.join('\n');
  }

  function handleSendWhatsApp() {
    const rawPhone = (client.whatsapp || client.phone || '').replace(/[^0-9]/g, '');
    if (!rawPhone) {
      onStatus?.('Client WhatsApp / Phone number is missing.', true);
      return;
    }
    const phone = rawPhone.length === 10 ? `91${rawPhone}` : rawPhone;
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(buildShareMessage())}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  function handleSendEmail() {
    if (!client.email?.trim()) {
      onStatus?.('Client email address is missing.', true);
      return;
    }
    const mailto = `mailto:${encodeURIComponent(client.email.trim())}?subject=${encodeURIComponent(`${quoteNo} — ${subject}`)}&body=${encodeURIComponent(buildShareMessage())}`;
    window.open(mailto, '_blank', 'noopener,noreferrer');
  }

  if (isBill ? !amc : !project) return null;

  const dialogTitle = isBill
    ? `Generate AMC Bill — ${amc?.plan_name ?? ''}`
    : `Generate Quotation — ${project?.name ?? ''}`;

  return (
    <WinDialog
      open={open}
      onClose={onClose}
      title={dialogTitle}
      maxWidth="max-w-[780px]"
    >
      <div className="p-[8px] space-y-[6px] max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-[6px]">
          <div className="flex items-center gap-[4px]">
            <button
              type="button"
              onClick={() => setTab('edit')}
              className={`win-btn win-btn-sm ${tab === 'edit' ? 'win-btn-default font-bold' : ''}`}
            >
              Edit Details
            </button>
            <button
              type="button"
              onClick={() => setTab('preview')}
              className={`win-btn win-btn-sm ${tab === 'preview' ? 'win-btn-default font-bold' : ''}`}
            >
              Print Preview
            </button>
          </div>
          <div className="text-[11px] font-bold">
            Total: <span className="tabular-nums text-[#0A246A]">{formatCurrency(grandTotal)}</span>
          </div>
        </div>

        {tab === 'edit' ? (
          <div className="space-y-[6px]">
            <div className="win-sunken bg-white px-[8px] py-[6px] space-y-[6px]">
              <div className="flex flex-wrap items-center justify-between gap-[8px]">
                <div className="flex items-center gap-[10px] min-w-0">
                  <img
                    src={company.logoDataUrl}
                    alt="Company Logo"
                    className="h-[34px] w-auto max-w-[120px] object-contain shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="font-bold text-[#0A246A] truncate">
                      {company.logoSubtitle.trim() || 'Company Header'}
                    </div>
                    <div className="text-[11px] text-[#404040] truncate">
                      {company.tagline} {company.contact ? `• ${company.contact}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-[4px] shrink-0">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleLogoSelect}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="win-btn win-btn-sm"
                  >
                    Select Logo...
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCompanyEditor((v) => !v)}
                    className="win-btn win-btn-sm"
                  >
                    {showCompanyEditor ? 'Hide Company' : 'Edit Company'}
                  </button>
                </div>
              </div>

              {showCompanyEditor && (
                <div className="pt-[6px] border-t border-[#D4D0C8] space-y-[4px]">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-[6px]">
                    <div className="flex items-center gap-[4px]">
                      <label htmlFor="qt-csub" className="w-[82px] shrink-0">Logo Title:</label>
                      <input
                        id="qt-csub"
                        type="text"
                        value={company.logoSubtitle}
                        onChange={(e) => updateCompany({ logoSubtitle: e.target.value })}
                        placeholder="e.g. Solution (optional)"
                        className="win-input flex-1 min-w-0"
                      />
                    </div>
                    <div className="flex items-center gap-[4px]">
                      <label htmlFor="qt-ccon" className="w-[82px] shrink-0">Contact:</label>
                      <input
                        id="qt-ccon"
                        type="text"
                        value={company.contact}
                        onChange={(e) => updateCompany({ contact: e.target.value })}
                        placeholder="Phone / Email"
                        className="win-input flex-1 min-w-0"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-[4px]">
                    <label htmlFor="qt-ctag" className="w-[82px] shrink-0">Services:</label>
                    <input
                      id="qt-ctag"
                      type="text"
                      value={company.tagline}
                      onChange={(e) => updateCompany({ tagline: e.target.value })}
                      className="win-input flex-1 min-w-0"
                    />
                  </div>
                  <div className="flex items-center gap-[4px]">
                    <label htmlFor="qt-caddr" className="w-[82px] shrink-0">Address:</label>
                    <input
                      id="qt-caddr"
                      type="text"
                      value={company.address}
                      onChange={(e) => updateCompany({ address: e.target.value })}
                      className="win-input flex-1 min-w-0"
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-[6px]">
                    <div className="flex items-center gap-[4px]">
                      <label htmlFor="qt-cgst" className="w-[62px] shrink-0">GSTIN:</label>
                      <input
                        id="qt-cgst"
                        type="text"
                        value={company.gstin}
                        onChange={(e) => updateCompany({ gstin: e.target.value })}
                        placeholder="Optional GSTIN"
                        className="win-input flex-1 min-w-0"
                      />
                    </div>
                    <div className="flex items-center gap-[4px]">
                      <label htmlFor="qt-chsn" className="w-[66px] shrink-0">HSN/SAC:</label>
                      <input
                        id="qt-chsn"
                        type="text"
                        value={company.hsnSac}
                        onChange={(e) => updateCompany({ hsnSac: e.target.value })}
                        placeholder="998314"
                        className="win-input flex-1 min-w-0"
                      />
                    </div>
                    <div className="flex items-center gap-[4px]">
                      <label htmlFor="qt-cupi" className="w-[54px] shrink-0">UPI ID:</label>
                      <input
                        id="qt-cupi"
                        type="text"
                        value={company.upiId}
                        onChange={(e) => updateCompany({ upiId: e.target.value })}
                        placeholder="name@upi (for QR)"
                        className="win-input flex-1 min-w-0"
                      />
                    </div>
                  </div>
                  <div className="flex items-start gap-[4px]">
                    <label htmlFor="qt-cbank" className="w-[82px] shrink-0 pt-[2px]">Bank Details:</label>
                    <textarea
                      id="qt-cbank"
                      rows={2}
                      value={company.bankDetails}
                      onChange={(e) => updateCompany({ bankDetails: e.target.value })}
                      placeholder="Bank Name, A/C No, IFSC (shown on bill)"
                      className="win-textarea flex-1 min-w-0"
                    />
                  </div>
                  <div className="flex items-center justify-between pt-[2px]">
                    <span className="text-[10px] text-[#404040]">
                      Saved automatically for all future quotations.
                    </span>
                    <button
                      type="button"
                      onClick={resetCompanyToDefault}
                      className="win-btn win-btn-sm"
                    >
                      Reset to DAVLABS
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-[6px]">
              <div className="flex items-center gap-[4px]">
                <label htmlFor="qt-no" className="w-[68px] shrink-0">{isBill ? 'Bill #:' : 'Quote #:'}</label>
                <input
                  id="qt-no"
                  type="text"
                  value={quoteNo}
                  onChange={(e) => setQuoteNo(e.target.value)}
                  className="win-input flex-1 min-w-0"
                />
              </div>
              <div className="flex items-center gap-[4px]">
                <label htmlFor="qt-date" className="w-[68px] shrink-0">{isBill ? 'Bill Date:' : 'Date:'}</label>
                <input
                  id="qt-date"
                  type="date"
                  value={quoteDate}
                  onChange={(e) => setQuoteDate(e.target.value)}
                  className="win-input flex-1 min-w-0"
                />
              </div>
              <div className="flex items-center gap-[4px]">
                <label htmlFor="qt-valid" className="w-[68px] shrink-0">{isBill ? 'Due Date:' : 'Valid Till:'}</label>
                <input
                  id="qt-valid"
                  type="date"
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                  className="win-input flex-1 min-w-0"
                />
              </div>
            </div>

            <div className="flex items-center gap-[4px]">
              <label htmlFor="qt-subj" className="w-[68px] shrink-0">Subject:</label>
              <input
                id="qt-subj"
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="win-input flex-1"
              />
            </div>

            <div className="space-y-[4px]">
              <div className="flex items-center justify-between">
                <span className="font-bold">Line Items</span>
                <button type="button" onClick={addItem} className="win-btn win-btn-sm">
                  + Add Item
                </button>
              </div>
              <div className="win-grid-wrap">
                <table className="win-grid">
                  <thead>
                    <tr>
                      <th>Description</th>
                      <th className="w-[70px] text-right">Qty</th>
                      <th className="w-[115px] text-right">Rate (₹)</th>
                      <th className="w-[100px] text-right">Amount</th>
                      <th className="w-[46px] text-center">Del</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((it) => (
                      <tr key={it.id}>
                        <td>
                          <input
                            type="text"
                            value={it.description}
                            onChange={(e) => updateItem(it.id, { description: e.target.value })}
                            placeholder="Item or service description..."
                            className="win-input w-full"
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min={1}
                            value={it.qty}
                            onChange={(e) => updateItem(it.id, { qty: Number(e.target.value || 0) })}
                            className="win-input w-full text-right tabular-nums"
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min={0}
                            value={it.rate}
                            onChange={(e) => updateItem(it.id, { rate: Number(e.target.value || 0) })}
                            className="win-input w-full text-right tabular-nums"
                          />
                        </td>
                        <td className="text-right tabular-nums font-bold">
                          {formatCurrency(Number(it.qty || 0) * Number(it.rate || 0))}
                        </td>
                        <td className="text-center">
                          <button
                            type="button"
                            onClick={() => removeItem(it.id)}
                            disabled={items.length <= 1}
                            className="win-btn win-btn-sm"
                            title="Remove item"
                          >
                            x
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-[6px]">
              <div className="flex items-center gap-[4px]">
                <label htmlFor="qt-disc" className="w-[82px] shrink-0">Discount (₹):</label>
                <input
                  id="qt-disc"
                  type="number"
                  min={0}
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="win-input flex-1 min-w-0 text-right tabular-nums"
                />
              </div>
              <div className="flex items-center gap-[4px]">
                <label htmlFor="qt-tax" className="w-[82px] shrink-0">GST / Tax (%):</label>
                <input
                  id="qt-tax"
                  type="number"
                  min={0}
                  max={100}
                  value={taxPercent}
                  onChange={(e) => setTaxPercent(e.target.value)}
                  className="win-input flex-1 min-w-0 text-right tabular-nums"
                />
              </div>
              <div className="win-sunken px-[8px] py-[4px] flex items-center justify-between font-bold">
                <span>Grand Total:</span>
                <span className="tabular-nums text-[#0A246A]">{formatCurrency(grandTotal)}</span>
              </div>
            </div>

            <div className="flex items-start gap-[6px]">
              <label htmlFor="qt-terms" className="w-[68px] shrink-0 pt-[2px]">Terms:</label>
              <textarea
                id="qt-terms"
                rows={3}
                value={terms}
                onChange={(e) => setTerms(e.target.value)}
                className="win-textarea flex-1"
              />
            </div>
          </div>
        ) : (
          <div className="win-sunken p-[2px] bg-white">
            <iframe
              title={isBill ? 'AMC Bill Preview' : 'Quotation Preview'}
              srcDoc={buildPrintableHtml()}
              className="w-full h-[460px] bg-white border-0"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-[6px] pt-[6px] border-t border-[#808080]">
          <div className="flex flex-wrap items-center gap-[4px]">
            <button type="button" onClick={handleSendWhatsApp} className="win-btn win-btn-sm">
              WhatsApp
            </button>
            <button type="button" onClick={handleSendEmail} className="win-btn win-btn-sm">
              Email
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-[6px]">
            <button
              type="button"
              onClick={handleSaveToHistory}
              disabled={savingHistory}
              className="win-btn"
            >
              {savingHistory ? 'Saving...' : 'Save to History'}
            </button>
            <button type="button" onClick={handleDownloadHtml} className="win-btn">
              Download HTML
            </button>
            <button type="button" onClick={handlePrint} className="win-btn win-btn-default">
              Print / Save PDF
            </button>
            <button type="button" onClick={onClose} className="win-btn">
              Close
            </button>
          </div>
        </div>
      </div>

      <iframe
        ref={printFrameRef}
        title={isBill ? 'Print AMC Bill' : 'Print Quotation'}
        className="hidden"
        style={{ display: 'none' }}
      />
    </WinDialog>
  );
}
