import { Router } from "express";
import { z } from "zod";
import { eq, and, asc, inArray, desc } from "drizzle-orm";
import { db } from "../db/index.js";
import { boards, boardMembers, columns, cards, activityLogs, users } from "../db/schema.js";
import { requireAuth } from "../middleware/auth.js";
import { getBoardRole, hasAtLeastRole } from "../middleware/permissions.js";
import { logActivity } from "../utils/activityLog.js";
import { notifyBoardChanged } from "../utils/notifyBoardChanged.js";

export const boardsRouter = Router();

// Every route below requires a logged-in user.
boardsRouter.use(requireAuth);

// --- List boards the current user is a member of -----------------------------

boardsRouter.get("/", async (req, res) => {
  const rows = await db
    .select({
      id: boards.id,
      name: boards.name,
      ownerId: boards.ownerId,
      createdAt: boards.createdAt,
      role: boardMembers.role,
    })
    .from(boardMembers)
    .innerJoin(boards, eq(boardMembers.boardId, boards.id))
    .where(eq(boardMembers.userId, req.user!.userId));

  res.json(rows);
});

// --- Create a board (creator automatically becomes its owner) ----------------

const createBoardSchema = z.object({ name: z.string().min(1).max(150) });

boardsRouter.post("/", async (req, res) => {
  const parsed = createBoardSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }

  // A board and its first membership row must be created together — if the
  // second insert failed, we'd end up with an ownerless board. The
  // transaction makes both inserts succeed or both roll back.
  const board = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(boards)
      .values({ name: parsed.data.name, ownerId: req.user!.userId })
      .returning();
    await tx.insert(boardMembers).values({
      boardId: created.id,
      userId: req.user!.userId,
      role: "owner",
    });
    return created;
  });

  res.status(201).json({ ...board, role: "owner" as const });
});

// --- Get one board, with its columns and cards --------------------------------

boardsRouter.get("/:boardId", async (req, res) => {
  const role = await getBoardRole(req.params.boardId, req.user!.userId);
  // Members-only: a non-member gets a 404, not a 403, so we don't leak
  // whether a board with that id even exists.
  if (!role) {
    return res.status(404).json({ error: "Board not found" });
  }

  const board = await db.query.boards.findFirst({ where: eq(boards.id, req.params.boardId) });
  if (!board) {
    return res.status(404).json({ error: "Board not found" });
  }

  const boardColumns = await db
    .select()
    .from(columns)
    .where(eq(columns.boardId, board.id))
    .orderBy(asc(columns.position));

  const columnIds = boardColumns.map((c) => c.id);
  const boardCards = columnIds.length
    ? await db
        .select()
        .from(cards)
        .where(inArray(cards.columnId, columnIds))
        .orderBy(asc(cards.position))
    : [];

  const columnsWithCards = boardColumns.map((column) => ({
    ...column,
    cards: boardCards.filter((card) => card.columnId === column.id),
  }));

  res.json({ ...board, role, columns: columnsWithCards });
});

// --- Rename a board (editor or owner) -----------------------------------------

const renameBoardSchema = z.object({ name: z.string().min(1).max(150) });

boardsRouter.patch("/:boardId", async (req, res) => {
  const role = await getBoardRole(req.params.boardId, req.user!.userId);
  if (!role) return res.status(404).json({ error: "Board not found" });
  if (!hasAtLeastRole(role, "editor")) {
    return res.status(403).json({ error: "You don't have permission to edit this board" });
  }

  const parsed = renameBoardSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }

  const [updated] = await db
    .update(boards)
    .set({ name: parsed.data.name })
    .where(eq(boards.id, req.params.boardId))
    .returning();

  await logActivity(req.params.boardId, req.user!.userId, "board.renamed", { name: parsed.data.name });
  notifyBoardChanged(req, req.params.boardId);
  res.json({ ...updated, role });
});

// --- Board settings (owner only) -----------------------------------------------

const updateSettingsSchema = z.object({ activityVisible: z.boolean() });

boardsRouter.patch("/:boardId/settings", async (req, res) => {
  const role = await getBoardRole(req.params.boardId, req.user!.userId);
  if (!role) return res.status(404).json({ error: "Board not found" });
  if (!hasAtLeastRole(role, "owner")) {
    return res.status(403).json({ error: "Only the board owner can change board settings" });
  }

  const parsed = updateSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }

  const [updated] = await db
    .update(boards)
    .set({ activityVisible: parsed.data.activityVisible })
    .where(eq(boards.id, req.params.boardId))
    .returning();

  notifyBoardChanged(req, req.params.boardId);
  res.json({ ...updated, role });
});

// --- Delete a board (owner only) -----------------------------------------------

boardsRouter.delete("/:boardId", async (req, res) => {
  const role = await getBoardRole(req.params.boardId, req.user!.userId);
  if (!role) return res.status(404).json({ error: "Board not found" });
  if (!hasAtLeastRole(role, "owner")) {
    return res.status(403).json({ error: "Only the board owner can delete it" });
  }

  await db.delete(boards).where(eq(boards.id, req.params.boardId));
  res.status(204).send();
});

// --- Activity log for a board (hidden from non-owners if the owner turned it off) -

boardsRouter.get("/:boardId/activity", async (req, res) => {
  const role = await getBoardRole(req.params.boardId, req.user!.userId);
  if (!role) return res.status(404).json({ error: "Board not found" });

  if (role !== "owner") {
    const board = await db.query.boards.findFirst({ where: eq(boards.id, req.params.boardId) });
    if (!board?.activityVisible) {
      return res.status(403).json({ error: "The board owner has turned off activity visibility" });
    }
  }

  const rows = await db
    .select({
      id: activityLogs.id,
      action: activityLogs.action,
      details: activityLogs.details,
      createdAt: activityLogs.createdAt,
      userName: users.name,
    })
    .from(activityLogs)
    .innerJoin(users, eq(activityLogs.userId, users.id))
    .where(eq(activityLogs.boardId, req.params.boardId))
    .orderBy(desc(activityLogs.createdAt))
    .limit(50);

  res.json(rows);
});

// --- Members: list / add / change role / remove --------------------------------

boardsRouter.get("/:boardId/members", async (req, res) => {
  const role = await getBoardRole(req.params.boardId, req.user!.userId);
  if (!role) return res.status(404).json({ error: "Board not found" });

  const rows = await db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      role: boardMembers.role,
    })
    .from(boardMembers)
    .innerJoin(users, eq(boardMembers.userId, users.id))
    .where(eq(boardMembers.boardId, req.params.boardId));

  res.json(rows);
});

const addMemberSchema = z.object({
  email: z.string().email(),
  role: z.enum(["editor", "viewer"]),
});

boardsRouter.post("/:boardId/members", async (req, res) => {
  const role = await getBoardRole(req.params.boardId, req.user!.userId);
  if (!role) return res.status(404).json({ error: "Board not found" });
  if (!hasAtLeastRole(role, "owner")) {
    return res.status(403).json({ error: "Only the board owner can add members" });
  }

  const parsed = addMemberSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }

  const user = await db.query.users.findFirst({ where: eq(users.email, parsed.data.email) });
  if (!user) {
    return res.status(404).json({ error: "No user with that email" });
  }

  const existing = await db.query.boardMembers.findFirst({
    where: and(eq(boardMembers.boardId, req.params.boardId), eq(boardMembers.userId, user.id)),
  });
  if (existing) {
    return res.status(409).json({ error: "User is already a member of this board" });
  }

  await db.insert(boardMembers).values({
    boardId: req.params.boardId,
    userId: user.id,
    role: parsed.data.role,
  });

  await logActivity(req.params.boardId, req.user!.userId, "member.added", {
    email: user.email,
    role: parsed.data.role,
  });
  notifyBoardChanged(req, req.params.boardId);

  res.status(201).json({ userId: user.id, name: user.name, email: user.email, role: parsed.data.role });
});

const updateMemberRoleSchema = z.object({ role: z.enum(["editor", "viewer"]) });

boardsRouter.patch("/:boardId/members/:userId", async (req, res) => {
  const role = await getBoardRole(req.params.boardId, req.user!.userId);
  if (!role) return res.status(404).json({ error: "Board not found" });
  if (!hasAtLeastRole(role, "owner")) {
    return res.status(403).json({ error: "Only the board owner can change member roles" });
  }

  const parsed = updateMemberRoleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }

  const board = await db.query.boards.findFirst({ where: eq(boards.id, req.params.boardId) });
  if (board?.ownerId === req.params.userId) {
    return res.status(400).json({ error: "The board owner's role can't be changed" });
  }

  await db
    .update(boardMembers)
    .set({ role: parsed.data.role })
    .where(and(eq(boardMembers.boardId, req.params.boardId), eq(boardMembers.userId, req.params.userId)));

  notifyBoardChanged(req, req.params.boardId);
  res.status(204).send();
});

boardsRouter.delete("/:boardId/members/:userId", async (req, res) => {
  const role = await getBoardRole(req.params.boardId, req.user!.userId);
  if (!role) return res.status(404).json({ error: "Board not found" });
  if (!hasAtLeastRole(role, "owner")) {
    return res.status(403).json({ error: "Only the board owner can remove members" });
  }

  const board = await db.query.boards.findFirst({ where: eq(boards.id, req.params.boardId) });
  if (board?.ownerId === req.params.userId) {
    return res.status(400).json({ error: "The board owner can't be removed" });
  }

  await db
    .delete(boardMembers)
    .where(and(eq(boardMembers.boardId, req.params.boardId), eq(boardMembers.userId, req.params.userId)));

  notifyBoardChanged(req, req.params.boardId);
  res.status(204).send();
});

// --- Create a column on a board (editor or owner) -----------------------------

const createColumnSchema = z.object({ name: z.string().min(1).max(100) });

boardsRouter.post("/:boardId/columns", async (req, res) => {
  const role = await getBoardRole(req.params.boardId, req.user!.userId);
  if (!role) return res.status(404).json({ error: "Board not found" });
  if (!hasAtLeastRole(role, "editor")) {
    return res.status(403).json({ error: "You don't have permission to edit this board" });
  }

  const parsed = createColumnSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }

  // New columns go to the end: one more than however many already exist.
  const existingColumns = await db
    .select({ id: columns.id })
    .from(columns)
    .where(eq(columns.boardId, req.params.boardId));

  const [column] = await db
    .insert(columns)
    .values({
      boardId: req.params.boardId,
      name: parsed.data.name,
      position: existingColumns.length,
    })
    .returning();

  await logActivity(req.params.boardId, req.user!.userId, "column.created", { name: column.name });
  notifyBoardChanged(req, req.params.boardId);
  res.status(201).json(column);
});
