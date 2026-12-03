import type { APIRoute } from 'astro';
import { getDb } from '../../../lib/db';
import { todayIso } from '../../../lib/format';
import { errorResponse, jsonResponse, paymentSchema } from '../../../lib/validation';

export const PATCH: APIRoute = async ({ params, request }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return errorResponse('Invalid payment ID', 400);

  try {
    const body = await request.json();
    const db = await getDb();

    if (body.mark_paid === true) {
      const paymentDate = typeof body.payment_date === 'string' && body.payment_date ? body.payment_date : todayIso();
      const method = typeof body.method === 'string' && body.method ? body.method : 'UPI';
      const reference = typeof body.reference === 'string' ? body.reference : '';
      const res = await db
        .prepare(
          `
          UPDATE payments
          SET status = 'Received', payment_date = ?, method = ?, reference = CASE WHEN ? != '' THEN ? ELSE reference END
          WHERE id = ?
        `
        )
        .bind(paymentDate, method, reference, reference, id)
        .run();

      if (res.meta.changes === 0) return errorResponse('Payment not found', 404);
      return jsonResponse({ ok: true });
    }

    const parsed = paymentSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(parsed.error.issues[0]?.message ?? 'Invalid payment data', 400);
    }
    const d = parsed.data;
    if (d.amount <= 0) {
      return errorResponse('Amount must be greater than 0', 400);
    }

    const today = todayIso();
    if (typeof d.total_cost === 'number') {
      const row = await db
        .prepare('SELECT COALESCE(SUM(cost), 0) AS total FROM projects WHERE client_id = ?')
        .bind(d.client_id)
        .first<{ total: number }>();
      const currentTotal = Number(row?.total ?? 0);
      if (Math.abs(d.total_cost - currentTotal) >= 0.01) {
        const firstProj = await db
          .prepare('SELECT id, cost FROM projects WHERE client_id = ? ORDER BY id ASC LIMIT 1')
          .bind(d.client_id)
          .first<{ id: number; cost: number }>();
        if (firstProj) {
          const updatedCost = Math.max(0, Number(firstProj.cost) + (d.total_cost - currentTotal));
          await db.prepare('UPDATE projects SET cost = ? WHERE id = ?').bind(updatedCost, firstProj.id).run();
        } else if (d.total_cost > 0) {
          await db
            .prepare(
              "INSERT INTO projects (client_id, name, description, status, progress, cost, start_date, deadline) VALUES (?, 'Project / Service', 'Created from payment entry', 'In Progress', 30, ?, ?, '')"
            )
            .bind(d.client_id, d.total_cost, today)
            .run();
        }
      }
    }

    const res = await db
      .prepare(
        `
        UPDATE payments
        SET project_id = ?, amount = ?, payment_date = ?, due_date = ?, status = ?, method = ?, reference = ?, notes = ?
        WHERE id = ?
      `
      )
      .bind(d.project_id, d.amount, d.payment_date || today, d.due_date, d.status, d.method, d.reference, d.notes, id)
      .run();

    if (res.meta.changes === 0) return errorResponse('Payment not found', 404);
    await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ?").bind(d.client_id).run();
    return jsonResponse({ ok: true });
  } catch {
    return errorResponse('Failed to update payment', 500);
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return errorResponse('Invalid payment ID', 400);

  const db = await getDb();
  const res = await db.prepare('DELETE FROM payments WHERE id = ?').bind(id).run();
  if (res.meta.changes === 0) return errorResponse('Payment not found', 404);
  return jsonResponse({ ok: true });
};
