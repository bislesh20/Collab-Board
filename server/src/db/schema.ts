import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  integer,
  boolean,
  pgEnum,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// --- Enums -----------------------------------------------------------------

// A member's permission level on a specific board.
export const boardRoleEnum = pgEnum("board_role", ["owner", "editor", "viewer"]);

// --- Users -------------------------------------------------------------------

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 100 }).notNull(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// --- Boards ------------------------------------------------------------------

export const boards = pgTable("boards", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 150 }).notNull(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  // Owner-controlled: when false, only the owner can see this board's
  // activity log — editors/viewers have it hidden entirely.
  activityVisible: boolean("activity_visible").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Who can access a board, and with what role. A board has many members;
// a user can belong to many boards — this is the join table between them.
export const boardMembers = pgTable(
  "board_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: boardRoleEnum("role").notNull().default("editor"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [uniqueIndex("board_members_board_user_idx").on(table.boardId, table.userId)],
);

// --- Columns (the vertical lists on a board, e.g. "To Do", "In Progress") ---

export const columns = pgTable("columns", {
  id: uuid("id").defaultRandom().primaryKey(),
  boardId: uuid("board_id")
    .notNull()
    .references(() => boards.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 100 }).notNull(),
  // Determines left-to-right order of columns on the board.
  position: integer("position").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// --- Cards (the draggable tasks inside a column) ------------------------------

export const cards = pgTable("cards", {
  id: uuid("id").defaultRandom().primaryKey(),
  columnId: uuid("column_id")
    .notNull()
    .references(() => columns.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 200 }).notNull(),
  description: text("description"),
  // Determines top-to-bottom order of cards within a column.
  position: integer("position").notNull(),
  createdById: uuid("created_by_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// --- Activity log (audit trail of actions taken on a board) -------------------

export const activityLogs = pgTable("activity_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  boardId: uuid("board_id")
    .notNull()
    .references(() => boards.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  // e.g. "card.created", "card.moved", "member.added"
  action: varchar("action", { length: 100 }).notNull(),
  // Free-form JSON-as-text details about the action (kept simple on purpose).
  details: text("details"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// --- Refresh tokens (for JWT-based auth with refresh/rotate flow) ------------

export const refreshTokens = pgTable("refresh_tokens", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  // We store a hash of the token, never the raw token, so a leaked database
  // can't be used to impersonate users.
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
