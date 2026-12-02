import type { APIRoute } from 'astro';
import { getDb } from '../../../lib/db';
import { todayIso } from '../../../lib/format';
import { errorResponse, jsonResponse, paymentSchema } from '../../../lib/validation';

export const PATCH: APIRoute = async ({ params, request }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return errorResponse('Invalid payment ID', 400);

  try {
    const body = await request.json();
    const db = getDb();

    // Quick "Mark Paid" action
    if (body.mark_paid === true) {
      const paymentDate = typeof body.payment_date === 'string' && body.payment_date ? body.payment_date : todayIso();
      const method = typeof body.method === 'string' && body.method ? body.method : 'UPI';
      const reference = typeof body.reference === 'string' ? body.reference : '';
      const res = db
        .prepare(
          `
          UPDATE payments
          SET status = 'Received', payment_date = ?, method = ?, reference = CASE WHEN ? != '' THEN ? ELSE reference END
          WHERE id = ?
        `
        )
        .run(paymentDate, method, reference, reference, id);

      if (res.changes === 0) return errorResponse('Payment not found', 404);
      return jsonResponse({ ok: true });
    }

    const parsed = paymentSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(parsed.error.issues[0]?.message ?? 'Invalid payment data', 400);
    }
    const d = parsed.data;
    const res = db
      .prepare(
        `
        UPDATE payments
        SET project_id = ?, amount = ?, payment_date = ?, due_date = ?, status = ?, method = ?, reference = ?, notes = ?
        WHERE id = ?
      `
      )
      .run(d.project_id, d.amount, d.payment_date, d.due_date, d.status, d.method, d.reference, d.notes, id);

    if (res.changes === 0) return errorResponse('Payment not found', 404);
    return jsonResponse({ ok: true });
  } catch {
    return errorResponse('Failed to update payment', 500);
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return errorResponse('Invalid payment ID', 400);

  const db = getDb();
  const res = db.prepare('DELETE FROM payments WHERE id = ?').run(id);
  if (res.changes === 0) return errorResponse('Payment not found', 404);
  return jsonResponse({ ok: true });
};
