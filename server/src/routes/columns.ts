import { Router } from "express";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { columns, cards } from "../db/schema.js";
import { requireAuth } from "../middleware/auth.js";
import { getBoardIdForColumn, getBoardRole, hasAtLeastRole } from "../middleware/permissions.js";
import { logActivity } from "../utils/activityLog.js";
import { notifyBoardChanged } from "../utils/notifyBoardChanged.js";

export const columnsRouter = Router();
columnsRouter.use(requireAuth);

// --- Rename or reorder a column -------------------------------------------------

const updateColumnSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  position: z.number().int().min(0).optional(),
});

columnsRouter.patch("/:columnId", async (req, res) => {
  const boardId = await getBoardIdForColumn(req.params.columnId);
  if (!boardId) return res.status(404).json({ error: "Column not found" });

  const role = await getBoardRole(boardId, req.user!.userId);
  if (!role || !hasAtLeastRole(role, "editor")) {
    return res.status(403).json({ error: "You don't have permission to edit this board" });
  }

  const parsed = updateColumnSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }

  const [updated] = await db
    .update(columns)
    .set(parsed.data)
    .where(eq(columns.id, req.params.columnId))
    .returning();

  notifyBoardChanged(req, boardId);
  res.json(updated);
});

// --- Delete a column (and, via cascade, its cards) -------------------------------

columnsRouter.delete("/:columnId", async (req, res) => {
  const boardId = await getBoardIdForColumn(req.params.columnId);
  if (!boardId) return res.status(404).json({ error: "Column not found" });

  const role = await getBoardRole(boardId, req.user!.userId);
  if (!role || !hasAtLeastRole(role, "editor")) {
    return res.status(403).json({ error: "You don't have permission to edit this board" });
  }

  await db.delete(columns).where(eq(columns.id, req.params.columnId));
  notifyBoardChanged(req, boardId);
  res.status(204).send();
});

// --- Create a card inside a column -------------------------------------------------

const createCardSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(5000).optional(),
});

columnsRouter.post("/:columnId/cards", async (req, res) => {
  const boardId = await getBoardIdForColumn(req.params.columnId);
  if (!boardId) return res.status(404).json({ error: "Column not found" });

  const role = await getBoardRole(boardId, req.user!.userId);
  if (!role || !hasAtLeastRole(role, "editor")) {
    return res.status(403).json({ error: "You don't have permission to edit this board" });
  }

  const parsed = createCardSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }

  const existingCards = await db
    .select({ id: cards.id })
    .from(cards)
    .where(eq(cards.columnId, req.params.columnId));

  const [card] = await db
    .insert(cards)
    .values({
      columnId: req.params.columnId,
      title: parsed.data.title,
      description: parsed.data.description,
      position: existingCards.length,
      createdById: req.user!.userId,
    })
    .returning();

  await logActivity(boardId, req.user!.userId, "card.created", { title: card.title });
  notifyBoardChanged(req, boardId);
  res.status(201).json(card);
});
