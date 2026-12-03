import type { APIRoute } from 'astro';
import { getDb, listAllPayments } from '../../../lib/db';
import { todayIso } from '../../../lib/format';
import { errorResponse, jsonResponse, paymentSchema } from '../../../lib/validation';

async function syncClientTotalCost(db: D1Database, clientId: number, newTotalCost: number, today: string) {
  const row = await db
    .prepare('SELECT COALESCE(SUM(cost), 0) AS total FROM projects WHERE client_id = ?')
    .bind(clientId)
    .first<{ total: number }>();
  const currentTotal = Number(row?.total ?? 0);
  if (Math.abs(newTotalCost - currentTotal) < 0.01) return;

  const firstProj = await db
    .prepare('SELECT id, cost FROM projects WHERE client_id = ? ORDER BY id ASC LIMIT 1')
    .bind(clientId)
    .first<{ id: number; cost: number }>();

  if (!firstProj) {
    if (newTotalCost > 0) {
      await db
        .prepare(
          "INSERT INTO projects (client_id, name, description, status, progress, cost, start_date, deadline) VALUES (?, 'Project / Service', 'Created from payment entry', 'In Progress', 30, ?, ?, '')"
        )
        .bind(clientId, newTotalCost, today)
        .run();
    }
  } else {
    const diff = newTotalCost - currentTotal;
    const updatedCost = Math.max(0, Number(firstProj.cost) + diff);
    await db.prepare('UPDATE projects SET cost = ? WHERE id = ?').bind(updatedCost, firstProj.id).run();
  }
}

export const GET: APIRoute = async () => {
  return jsonResponse({ payments: await listAllPayments() });
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const parsed = paymentSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(parsed.error.issues[0]?.message ?? 'Invalid payment data', 400);
    }
    const d = parsed.data;
    const today = todayIso();
    const db = await getDb();

    if (typeof d.total_cost === 'number') {
      await syncClientTotalCost(db, d.client_id, d.total_cost, today);
    }

    if (d.amount <= 0 && typeof d.total_cost !== 'number') {
      return errorResponse('Amount must be greater than 0', 400);
    }

    let insertedId = 0;
    if (d.amount > 0) {
      const isPending = d.status === 'Pending';
      const paymentDate = isPending ? '' : d.payment_date || today;
      const dueDate = isPending ? d.due_date || today : d.due_date || '';
      const isStandaloneDue = isPending && !d.project_id ? 1 : 0;

      const res = await db
        .prepare(
          `
          INSERT INTO payments (client_id, project_id, amount, payment_date, due_date, status, is_standalone_due, method, reference, notes)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `
        )
        .bind(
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
        )
        .run();
      insertedId = Number(res.meta.last_row_id);
    }

    await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ?").bind(d.client_id).run();
    return jsonResponse({ id: insertedId }, 201);
  } catch {
    return errorResponse('Failed to record payment', 500);
  }
};
