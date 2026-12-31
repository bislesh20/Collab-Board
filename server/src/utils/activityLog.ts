import { db } from "../db/index.js";
import { activityLogs } from "../db/schema.js";

// Records one line of audit history for a board, e.g. "alice created card
// 'Fix login bug'". `details` is any small JSON-serializable object with
// context about the action; it's stored as a text column kept deliberately
// simple rather than a separate typed column per action type.
export async function logActivity(
  boardId: string,
  userId: string,
  action: string,
  details?: Record<string, unknown>,
) {
  await db.insert(activityLogs).values({
    boardId,
    userId,
    action,
    details: details ? JSON.stringify(details) : null,
  });
}
