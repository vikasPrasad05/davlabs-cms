import { z } from 'zod';

export const clientSchema = z
  .object({
    name: z.string().trim().min(1, 'Contact name is required').max(120),
    company: z.string().trim().min(1, 'Company name is required').max(160),
    email: z.string().trim().max(160).optional().default(''),
    phone: z.string().trim().max(40).optional().default(''),
    whatsapp: z.string().trim().max(40).optional().default(''),
    address: z.string().trim().max(240).optional().default(''),
    status: z.enum(['Active', 'Onboarding', 'On Hold', 'Completed']).default('Active'),
    services_summary: z.string().trim().max(300).optional().default(''),
    notes: z.string().trim().max(2000).optional().default(''),
    initial_total_cost: z.coerce.number().min(0).optional().default(0),
    initial_paid_amount: z.coerce.number().min(0).optional().default(0),
    initial_payment_method: z
      .enum(['UPI', 'Bank Transfer', 'Card', 'Cash', 'Cheque', 'Other'])
      .optional()
      .default('UPI'),
    initial_domain_name: z.string().trim().max(160).optional().default(''),
    initial_domain_provider: z.string().trim().max(120).optional().default(''),
    initial_domain_start_date: z.string().trim().max(20).optional().default(''),
    initial_domain_years: z.coerce.number().int().min(1).max(20).optional().default(1),
    initial_domain_cost: z.coerce.number().min(0).optional().default(0),
    initial_domain_expiry: z.string().trim().max(20).optional().default(''),
    initial_amc_enabled: z.boolean().optional().default(false),
    initial_amc_plan_name: z.string().trim().max(160).optional().default(''),
    initial_amc_billing_cycle: z.enum(['Monthly', 'Quarterly', 'Yearly']).optional().default('Yearly'),
    initial_amc_status: z.enum(['Active', 'Expired', 'Not Subscribed']).optional().default('Active'),
    initial_amc_start_date: z.string().trim().max(20).optional().default(''),
    initial_amc_expiry_date: z.string().trim().max(20).optional().default(''),
    initial_amc_annual_fee: z.coerce.number().min(0).optional().default(0),
    initial_amc_covered_services: z.string().trim().max(2000).optional().default(''),
    initial_amc_notes: z.string().trim().max(1000).optional().default(''),
  })
  .superRefine((data, ctx) => {
    if (data.initial_domain_name && !data.initial_domain_expiry) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Domain expiry date is required when adding a domain',
        path: ['initial_domain_expiry'],
      });
    }
    if (data.initial_amc_enabled && !data.initial_amc_plan_name) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'AMC plan name is required when AMC is enabled',
        path: ['initial_amc_plan_name'],
      });
    }
  });

export const projectSchema = z.object({
  client_id: z.coerce.number().int().positive(),
  name: z.string().trim().min(1, 'Project name is required').max(160),
  description: z.string().trim().max(1000).optional().default(''),
  status: z.enum(['Planning', 'In Progress', 'Review', 'Completed', 'On Hold']).default('In Progress'),
  progress: z.coerce.number().int().min(0).max(100).default(0),
  cost: z.coerce.number().min(0).default(0),
  start_date: z.string().trim().max(20).optional().default(''),
  deadline: z.string().trim().max(20).optional().default(''),
});

export const serviceSchema = z.object({
  client_id: z.coerce.number().int().positive(),
  service_name: z.string().trim().min(1, 'Service name is required').max(160),
  category: z.string().trim().min(1).max(80).default('Development'),
  service_date: z.string().trim().min(1, 'Service date is required').max(20),
  status: z.enum(['Completed', 'In Progress', 'Scheduled']).default('Completed'),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const amcSchema = z.object({
  client_id: z.coerce.number().int().positive(),
  plan_name: z.string().trim().min(1, 'Plan name is required').max(160),
  billing_cycle: z.enum(['Monthly', 'Quarterly', 'Yearly']).optional().default('Yearly'),
  status: z.enum(['Active', 'Expired', 'Not Subscribed']).default('Active'),
  start_date: z.string().trim().max(20).optional().default(''),
  expiry_date: z.string().trim().max(20).optional().default(''),
  annual_fee: z.coerce.number().min(0).default(0),
  covered_services: z.string().trim().max(2000).optional().default(''),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const domainSchema = z.object({
  client_id: z.coerce.number().int().positive(),
  type: z.enum(['Domain', 'Hosting', 'Domain & Hosting', 'SSL / Email']).default('Domain'),
  domain_name: z.string().trim().min(1, 'Domain or asset name is required').max(160),
  provider: z.string().trim().max(120).optional().default(''),
  plan_details: z.string().trim().max(200).optional().default(''),
  start_date: z.string().trim().max(20).optional().default(''),
  expiry_date: z.string().trim().min(1, 'Expiry date is required').max(20),
  duration_years: z.coerce.number().int().min(1).max(20).optional().default(1),
  renewal_cost: z.coerce.number().min(0).default(0),
  auto_renew: z.coerce.number().int().min(0).max(1).optional().default(0),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const paymentSchema = z.object({
  client_id: z.coerce.number().int().positive(),
  project_id: z
    .union([z.coerce.number().int().positive(), z.literal(''), z.null()])
    .optional()
    .transform((v) => (typeof v === 'number' ? v : null)),
  amount: z.coerce.number().min(0, 'Amount cannot be negative').optional().default(0),
  total_cost: z.coerce.number().min(0).optional(),
  payment_date: z.string().trim().max(20).optional().default(''),
  due_date: z.string().trim().max(20).optional().default(''),
  status: z.enum(['Received', 'Pending']).optional().default('Received'),
  method: z.enum(['UPI', 'Bank Transfer', 'Card', 'Cash', 'Cheque', 'Other']).optional().default('Bank Transfer'),
  reference: z.string().trim().max(120).optional().default(''),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const reminderSchema = z.object({
  client_id: z
    .union([z.coerce.number().int().positive(), z.literal(''), z.null(), z.undefined()])
    .transform((v) => (typeof v === 'number' ? v : null)),
  title: z.string().trim().min(1, 'Reminder title is required').max(200),
  due_date: z.string().trim().min(1, 'Due date is required').max(20),
  priority: z.enum(['Normal', 'High']).default('Normal'),
  is_done: z.coerce.number().int().min(0).max(1).optional().default(0),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const expenseSchema = z.object({
  client_id: z
    .union([z.coerce.number().int().positive(), z.literal(''), z.null(), z.undefined()])
    .optional()
    .transform((v) => (typeof v === 'number' ? v : null)),
  project_id: z
    .union([z.coerce.number().int().positive(), z.literal(''), z.null(), z.undefined()])
    .optional()
    .transform((v) => (typeof v === 'number' ? v : null)),
  category: z
    .enum([
      'Domain',
      'Hosting',
      'Project Cost',
      'Tools/License',
      'Office / Rent',
      'Salary / Staff',
      'Marketing / Ads',
      'Other',
    ])
    .default('Other'),
  title: z.string().trim().min(1, 'Expense title is required').max(200),
  amount: z.coerce.number().positive('Expense amount must be greater than 0'),
  expense_date: z.string().trim().max(20).optional().default(''),
  notes: z.string().trim().max(1000).optional().default(''),
});

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function errorResponse(message: string, status = 400): Response {
  return jsonResponse({ error: message }, status);
}

