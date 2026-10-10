import type { SQL } from 'bun';
import { ApiError, assertCurrentSession, audit, authenticatedMutation, jsonBody, value, type Session } from './core';

export async function accountProfileRoutes(db: SQL, request: Request, auth: Session | null, origin?: string): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== '/api/account/profile') return null;
  if (!auth) throw new ApiError(401, 'Sign in to continue.');
  if (request.method !== 'POST') throw new ApiError(404, 'This endpoint is unavailable.');
  const body = await jsonBody(request, origin);
  const name = value(body, 'name').trim();
  if (!name || name.length > 120) throw new ApiError(422, 'Check the highlighted fields.', { name: 'Enter a name of 1–120 characters.' });
  const user = await authenticatedMutation(db, auth, async tx => {
    // Different sessions can update this account; compare the locked current
    // row rather than the earlier authentication snapshot for no-op detection.
    const users = await tx`SELECT id::text,name,email FROM users WHERE id=${auth.user_id} FOR UPDATE`;
    await assertCurrentSession(tx, auth);
    if (!users[0]) throw new ApiError(401, 'Sign in to continue.');
    if (users[0].name !== name) {
      await tx`UPDATE users SET name=${name} WHERE id=${auth.user_id}`;
      await audit(tx, auth.user_id, null, auth.user_id, 'user.profile.updated');
    }
    await assertCurrentSession(tx, auth);
    return { id: auth.user_id, name, email: users[0].email as string };
  });
  return Response.json({ user }, { headers: { 'Cache-Control': 'no-store, private' } });
}
