import type { BoardRole } from "./types";

// Mirrors server/src/middleware/permissions.ts. The server is always the
// real authority — this is only used to decide what to show/hide in the UI
// (e.g. hiding the "Add column" button from viewers) so the app doesn't
// flash controls a request would immediately be rejected for.
const ROLE_RANK: Record<BoardRole, number> = { viewer: 0, editor: 1, owner: 2 };

export function hasAtLeastRole(role: BoardRole, minRole: BoardRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[minRole];
}
