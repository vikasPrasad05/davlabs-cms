import type { APIRoute } from 'astro';
import { getDb, listAllPayments } from '../../../lib/db';
import { todayIso } from '../../../lib/format';
import { errorResponse, jsonResponse, paymentSchema } from '../../../lib/validation';

export const GET: APIRoute = async () => {
  return jsonResponse({ payments: listAllPayments() });
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const parsed = paymentSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(parsed.error.issues[0]?.message ?? 'Invalid payment data', 400);
    }
    const d = parsed.data;
    const isPending = d.status === 'Pending';
    const paymentDate = isPending ? '' : d.payment_date || todayIso();
    const dueDate = isPending ? d.due_date || todayIso() : d.due_date || '';
    const isStandaloneDue = isPending && !d.project_id ? 1 : 0;

    const db = getDb();
    const res = db
      .prepare(
        `
        INSERT INTO payments (client_id, project_id, amount, payment_date, due_date, status, is_standalone_due, method, reference, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        d.client_id,
        d.project_id,
        d.amount,
        paymentDate,
        dueDate,
        d.status,
        isStandaloneDue,
        d.method,
        d.reference,
        d.notes
      );

    db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ?").run(d.client_id);
    return jsonResponse({ id: Number(res.lastInsertRowid) }, 201);
  } catch {
    return errorResponse('Failed to record payment', 500);
  }
};
