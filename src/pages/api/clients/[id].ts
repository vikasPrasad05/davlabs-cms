import type { APIRoute } from 'astro';
import { getClientProfile, getDb } from '../../../lib/db';
import { clientSchema, errorResponse, jsonResponse } from '../../../lib/validation';

export const GET: APIRoute = async ({ params }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return errorResponse('Invalid client ID', 400);

  const profile = await getClientProfile(id);
  if (!profile) return errorResponse('Client not found', 404);
  return jsonResponse(profile);
};

export const PATCH: APIRoute = async ({ params, request }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return errorResponse('Invalid client ID', 400);

  try {
    const body = await request.json();
    const parsed = clientSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(parsed.error.issues[0]?.message ?? 'Invalid client data', 400);
    }

    const d = parsed.data;
    const db = await getDb();
    const res = await db
      .prepare(
        `
        UPDATE clients
        SET name = ?, company = ?, email = ?, phone = ?, whatsapp = ?, address = ?,
            status = ?, services_summary = ?, notes = ?, updated_at = datetime('now')
        WHERE id = ?
      `
      )
      .bind(d.name, d.company, d.email, d.phone, d.whatsapp, d.address, d.status, d.services_summary, d.notes, id)
      .run();

    if (res.meta.changes === 0) return errorResponse('Client not found', 404);
    return jsonResponse({ ok: true });
  } catch {
    return errorResponse('Failed to update client', 500);
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return errorResponse('Invalid client ID', 400);

  const db = await getDb();
  const res = await db.prepare('DELETE FROM clients WHERE id = ?').bind(id).run();
  if (res.meta.changes === 0) return errorResponse('Client not found', 404);
  return jsonResponse({ ok: true });
};
