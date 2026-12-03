import type { APIRoute } from 'astro';
import { getDb } from '../../../lib/db';
import { domainSchema, errorResponse, jsonResponse } from '../../../lib/validation';

export const PATCH: APIRoute = async ({ params, request }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return errorResponse('Invalid domain ID', 400);

  try {
    const body = await request.json();
    const parsed = domainSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(parsed.error.issues[0]?.message ?? 'Invalid domain/hosting data', 400);
    }
    const d = parsed.data;
    const db = await getDb();
    const res = await db
      .prepare(
        `
        UPDATE domains_hosting
        SET type = ?, domain_name = ?, provider = ?, plan_details = ?, expiry_date = ?, renewal_cost = ?, auto_renew = ?, notes = ?
        WHERE id = ?
      `
      )
      .bind(d.type, d.domain_name, d.provider, d.plan_details, d.expiry_date, d.renewal_cost, d.auto_renew, d.notes, id)
      .run();

    if (res.meta.changes === 0) return errorResponse('Record not found', 404);
    return jsonResponse({ ok: true });
  } catch {
    return errorResponse('Failed to update domain/hosting record', 500);
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return errorResponse('Invalid domain ID', 400);

  const db = await getDb();
  const res = await db.prepare('DELETE FROM domains_hosting WHERE id = ?').bind(id).run();
  if (res.meta.changes === 0) return errorResponse('Record not found', 404);
  return jsonResponse({ ok: true });
};
