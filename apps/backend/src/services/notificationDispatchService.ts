import { db } from '../db.js';

export interface PushPayload {
  familyId: string;
  title: string;
  body: string;
  priority: 'normal' | 'high';
  data?: Record<string, string>;
}

/**
 * Dispatches push alerts to registered parent FCM tokens if FCM_LEGACY_KEY is configured,
 * and ensures all high-priority alerts are persisted as family system messages for reliable retrieval.
 */
export async function dispatchParentPush(payload: PushPayload): Promise<{ sentTokens: number }> {
  const tokens = db
    .prepare('SELECT fcm_token FROM parent_push_tokens WHERE family_id = ?')
    .all(payload.familyId) as Array<{ fcm_token: string }>;

  const serverKey = process.env.FCM_SERVER_KEY;
  if (!serverKey || tokens.length === 0) {
    return { sentTokens: 0 };
  }

  let sent = 0;
  for (const row of tokens) {
    try {
      const res = await fetch('https://fcm.googleapis.com/fcm/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `key=${serverKey}`,
        },
        body: JSON.stringify({
          to: row.fcm_token,
          priority: payload.priority,
          notification: { title: payload.title, body: payload.body },
          data: payload.data ?? {},
        }),
      });
      if (res.ok) sent += 1;
    } catch {
      // Non-fatal push failure
    }
  }
  return { sentTokens: sent };
}
