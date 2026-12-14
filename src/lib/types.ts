export type ClientStatus = 'Active' | 'Onboarding' | 'On Hold' | 'Completed';
export type ProjectStatus = 'Planning' | 'In Progress' | 'Review' | 'Completed' | 'On Hold';
export type ServiceStatus = 'Completed' | 'In Progress' | 'Scheduled';
export type AmcStatus = 'Active' | 'Expired' | 'Not Subscribed';
export type AmcBillingCycle = 'Monthly' | 'Quarterly' | 'Yearly';
export type AssetType = 'Domain' | 'Hosting' | 'Domain & Hosting' | 'SSL / Email';
export type PaymentMethod = 'UPI' | 'Bank Transfer' | 'Card' | 'Cash' | 'Cheque' | 'Other';
export type PaymentStatus = 'Received' | 'Pending';
export type ReminderPriority = 'Normal' | 'High';
export type ExpenseCategory =
  | 'Domain'
  | 'Hosting'
  | 'Project Cost'
  | 'Tools/License'
  | 'Office / Rent'
  | 'Salary / Staff'
  | 'Marketing / Ads'
  | 'Other';

export interface Client {
  id: number;
  name: string;
  company: string;
  email: string;
  phone: string;
  whatsapp: string;
  address: string;
  status: ClientStatus;
  services_summary: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ClientWithStats extends Client {
  total_project_cost: number;
  amount_received: number;
  total_expenses: number;
  net_profit: number;
  bill_outstanding: number;
  amc_outstanding: number;
  pending_dues: number;
  active_projects_count: number;
  amc_status: string;
  amc_expiry_date: string | null;
  next_renewal_date: string | null;
  next_renewal_label: string | null;
  overdue_count: number;
  due_soon_count: number;
}

export interface Project {
  id: number;
  client_id: number;
  name: string;
  description: string;
  status: ProjectStatus;
  progress: number;
  cost: number;
  start_date: string;
  deadline: string;
  created_at: string;
}

export interface ServiceRecord {
  id: number;
  client_id: number;
  service_name: string;
  category: string;
  service_date: string;
  status: ServiceStatus;
  notes: string;
  created_at: string;
}

export interface AmcContract {
  id: number;
  client_id: number;
  plan_name: string;
  billing_cycle?: AmcBillingCycle;
  status: AmcStatus;
  start_date: string;
  expiry_date: string;
  annual_fee: number;
  covered_services: string;
  notes: string;
  created_at: string;
}

export interface DomainHosting {
  id: number;
  client_id: number;
  type: AssetType;
  domain_name: string;
  provider: string;
  plan_details: string;
  start_date?: string;
  expiry_date: string;
  duration_years?: number;
  renewal_cost: number;
  auto_renew: number;
  notes: string;
  created_at: string;
}

export interface Payment {
  id: number;
  client_id: number;
  project_id: number | null;
  project_name?: string | null;
  client_name?: string;
  client_company?: string;
  amount: number;
  payment_date: string;
  due_date: string;
  status: PaymentStatus;
  is_standalone_due: number;
  method: PaymentMethod;
  reference: string;
  notes: string;
  created_at: string;
}

export interface Reminder {
  id: number;
  client_id: number | null;
  client_name?: string | null;
  client_company?: string | null;
  title: string;
  due_date: string;
  priority: ReminderPriority;
  is_done: number;
  notes: string;
  created_at: string;
}

export interface RenewalItem {
  kind: 'domain' | 'amc' | 'project';
  id: number;
  client_id: number;
  client_name: string;
  client_company: string;
  client_status: string;
  title: string;
  subtitle: string;
  due_date: string;
  days_remaining: number;
  cost: number;
  auto_renew?: boolean;
}

export interface AuthUser {
  id: number;
  username: string;
  role: string;
  company_id: number;
  company_name: string;
  company_code: string;
}

export interface Expense {
  id: number;
  client_id: number | null;
  client_name?: string | null;
  client_company?: string | null;
  project_id: number | null;
  project_name?: string | null;
  category: ExpenseCategory;
  title: string;
  amount: number;
  expense_date: string;
  notes: string;
  created_at: string;
}

export type QuoteBillStatus = 'Draft' | 'Sent' | 'Accepted' | 'Paid';
export type QuoteBillType = 'quote' | 'amc-bill';

export interface QuoteBillRecord {
  id: number;
  client_id: number;
  project_id: number | null;
  amc_id: number | null;
  doc_type: QuoteBillType;
  doc_no: string;
  doc_date: string;
  due_date: string;
  subject: string;
  items_json: string;
  discount: number;
  tax_percent: number;
  grand_total: number;
  status: QuoteBillStatus;
  terms: string;
  created_at: string;
}

export type CredentialCategory =
  | 'Hosting'
  | 'Domain'
  | 'cPanel'
  | 'WordPress'
  | 'FTP'
  | 'Database'
  | 'Email'
  | 'Other';

export interface ClientCredential {
  id: number;
  client_id: number;
  label: string;
  category: CredentialCategory;
  url: string;
  username: string;
  password: string;
  notes: string;
  created_at: string;
}

export interface TeamMember {
  id: number;
  username: string;
  role: 'Admin' | 'Staff' | string;
  created_at: string;
}

export interface AuditLogRecord {
  id: number;
  user_id: number | null;
  username: string;
  action: string;
  entity_type: string;
  entity_id: number | null;
  details: string;
  created_at: string;
}


