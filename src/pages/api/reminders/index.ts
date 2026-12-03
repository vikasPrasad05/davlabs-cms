import type { APIRoute } from 'astro';
import { getDb, listReminders } from '../../../lib/db';
import { errorResponse, jsonResponse, reminderSchema } from '../../../lib/validation';

export const GET: APIRoute = async ({ url }) => {
  const includeDone = url.searchParams.get('all') === '1';
  return jsonResponse({ reminders: await listReminders(includeDone) });
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const parsed = reminderSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(parsed.error.issues[0]?.message ?? 'Invalid reminder data', 400);
    }
    const d = parsed.data;
    const db = await getDb();
    const res = await db
      .prepare(
        `
        INSERT INTO reminders (client_id, title, due_date, priority, is_done, notes)
        VALUES (?, ?, ?, ?, ?, ?)
      `
      )
      .bind(d.client_id, d.title, d.due_date, d.priority, d.is_done, d.notes)
      .run();

    return jsonResponse({ id: Number(res.meta.last_row_id) }, 201);
  } catch {
    return errorResponse('Failed to add reminder', 500);
  }
};
