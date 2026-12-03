import type { APIRoute } from 'astro';
import { getDb } from '../../../lib/db';
import { errorResponse, jsonResponse, serviceSchema } from '../../../lib/validation';

export const PATCH: APIRoute = async ({ params, request }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return errorResponse('Invalid service ID', 400);

  try {
    const body = await request.json();
    const parsed = serviceSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(parsed.error.issues[0]?.message ?? 'Invalid service record', 400);
    }
    const d = parsed.data;
    const db = await getDb();
    const res = await db
      .prepare(
        `
        UPDATE service_history
        SET service_name = ?, category = ?, service_date = ?, status = ?, notes = ?
        WHERE id = ?
      `
      )
      .bind(d.service_name, d.category, d.service_date, d.status, d.notes, id)
      .run();

    if (res.meta.changes === 0) return errorResponse('Service record not found', 404);
    return jsonResponse({ ok: true });
  } catch {
    return errorResponse('Failed to update service record', 500);
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return errorResponse('Invalid service ID', 400);

  const db = await getDb();
  const res = await db.prepare('DELETE FROM service_history WHERE id = ?').bind(id).run();
  if (res.meta.changes === 0) return errorResponse('Service record not found', 404);
  return jsonResponse({ ok: true });
};
