import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { DndContext, closestCorners, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";
import { BoardColumn } from "../components/BoardColumn";
import * as boardsApi from "../api/boards";
import { ApiError } from "../api/client";
import { hasAtLeastRole } from "../permissions";
import { connectSocket } from "../realtime";
import type { ActivityEntry, BoardDetail, BoardMember } from "../types";

export function BoardPage() {
  const { boardId } = useParams<{ boardId: string }>();
  const navigate = useNavigate();

  const [board, setBoard] = useState<BoardDetail | null>(null);
  const [members, setMembers] = useState<BoardMember[]>([]);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [newColumnName, setNewColumnName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState<"editor" | "viewer">("editor");

  const canEdit = board ? hasAtLeastRole(board.role, "editor") : false;
  const isOwner = board?.role === "owner";

  // Require the pointer to move 8px before a drag starts. Without this, a
  // plain click on the card's delete button would also register as a drag.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  async function loadAll() {
    if (!boardId) return;
    try {
      const [boardData, memberData, activityData] = await Promise.all([
        boardsApi.getBoard(boardId),
        boardsApi.listMembers(boardId),
        boardsApi.listActivity(boardId),
      ]);
      setBoard(boardData);
      setMembers(memberData);
      setActivity(activityData);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        navigate("/boards");
        return;
      }
      setError(err instanceof ApiError ? err.message : "Failed to load board");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId]);

  // Join this board's realtime "room" so that when someone else changes it
  // (adds a card, moves one, renames a column...), the server tells us and
  // we refresh. Leaving the page leaves the room so we stop getting events
  // for a board we're no longer looking at.
  useEffect(() => {
    if (!boardId) return;
    const socket = connectSocket();
    socket.emit("board:join", boardId);

    function handleChanged() {
      loadAll();
    }
    socket.on("board:changed", handleChanged);

    return () => {
      socket.emit("board:leave", boardId);
      socket.off("board:changed", handleChanged);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId]);

  async function handleAddColumn(e: FormEvent) {
    e.preventDefault();
    if (!boardId || !newColumnName.trim()) return;
    await boardsApi.createColumn(boardId, newColumnName.trim());
    setNewColumnName("");
    await loadAll();
  }

  async function handleDeleteColumn(columnId: string) {
    await boardsApi.deleteColumn(columnId);
    await loadAll();
  }

  async function handleAddCard(columnId: string, title: string) {
    await boardsApi.createCard(columnId, title);
    await loadAll();
  }

  async function handleDeleteCard(cardId: string) {
    await boardsApi.deleteCard(cardId);
    await loadAll();
  }

  async function handleAddMember(e: FormEvent) {
    e.preventDefault();
    if (!boardId || !memberEmail.trim()) return;
    try {
      await boardsApi.addMember(boardId, memberEmail.trim(), memberRole);
      setMemberEmail("");
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to add member");
    }
  }

  async function handleRemoveMember(userId: string) {
    if (!boardId) return;
    await boardsApi.removeMember(boardId, userId);
    await loadAll();
  }

  // Drag-and-drop: this fires when a card is dropped. We figure out which
  // column the card came from, which column it landed in (either directly
  // on a column, or on top of another card within one), update local state
  // immediately for a snappy UI, then tell the server about the move.
  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || !board) return;

    const cardId = String(active.id);
    const overId = String(over.id);
    if (cardId === overId) return;

    const columns = board.columns;
    const sourceColIndex = columns.findIndex((col) => col.cards.some((c) => c.id === cardId));
    if (sourceColIndex === -1) return;

    let destColIndex = columns.findIndex((col) => col.id === overId);
    let destCardIndex: number;
    if (destColIndex !== -1) {
      // Dropped directly on a column (e.g. an empty one): goes to the end.
      destCardIndex = columns[destColIndex].cards.length;
    } else {
      // Dropped on top of another card: find which column that card is in.
      destColIndex = columns.findIndex((col) => col.cards.some((c) => c.id === overId));
      if (destColIndex === -1) return;
      destCardIndex = columns[destColIndex].cards.findIndex((c) => c.id === overId);
    }

    const cardIndex = columns[sourceColIndex].cards.findIndex((c) => c.id === cardId);
    const movedCard = columns[sourceColIndex].cards[cardIndex];

    const newColumns = columns.map((col) => ({ ...col, cards: [...col.cards] }));
    newColumns[sourceColIndex].cards.splice(cardIndex, 1);

    const sameColumn = sourceColIndex === destColIndex;
    const insertIndex = sameColumn && destCardIndex > cardIndex ? destCardIndex - 1 : destCardIndex;
    newColumns[destColIndex].cards.splice(insertIndex, 0, {
      ...movedCard,
      columnId: newColumns[destColIndex].id,
    });

    setBoard({ ...board, columns: newColumns });

    boardsApi.moveCard(movedCard.id, newColumns[destColIndex].id, insertIndex).catch(() => {
      // If the server rejects the move (e.g. a permission change mid-drag),
      // re-fetch to show the real, authoritative state.
      loadAll();
    });
  }

  if (loading) return <p className="page">Loading board...</p>;
  if (!board) return <p className="page">Board not found.</p>;

  return (
    <div className="page board-page">
      <header className="page-header">
        <div>
          <Link to="/boards">← Boards</Link>
          <h1>{board.name}</h1>
        </div>
        <span className="role-badge">{board.role}</span>
      </header>

      {error && <p className="form-error">{error}</p>}

      <div className="board-layout">
        <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={handleDragEnd}>
          <div className="board-columns">
            {board.columns.map((column) => (
              <BoardColumn
                key={column.id}
                column={column}
                canEdit={canEdit}
                onAddCard={handleAddCard}
                onDeleteCard={handleDeleteCard}
                onDeleteColumn={handleDeleteColumn}
              />
            ))}

            {canEdit && (
              <form className="inline-form add-column-form" onSubmit={handleAddColumn}>
                <input
                  type="text"
                  placeholder="New column name"
                  value={newColumnName}
                  onChange={(e) => setNewColumnName(e.target.value)}
                />
                <button type="submit">Add column</button>
              </form>
            )}
          </div>
        </DndContext>

        <aside className="board-sidebar">
          <section>
            <h3>Members</h3>
            <ul className="member-list">
              {members.map((m) => (
                <li key={m.userId}>
                  <span>
                    {m.name} <span className="muted">({m.role})</span>
                  </span>
                  {isOwner && m.role !== "owner" && (
                    <button onClick={() => handleRemoveMember(m.userId)} aria-label="Remove member">
                      ×
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {isOwner && (
              <form className="inline-form" onSubmit={handleAddMember}>
                <input
                  type="email"
                  placeholder="Email to invite"
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                />
                <select value={memberRole} onChange={(e) => setMemberRole(e.target.value as "editor" | "viewer")}>
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                </select>
                <button type="submit">Invite</button>
              </form>
            )}
          </section>

          <section>
            <h3>Activity</h3>
            <ul className="activity-list">
              {activity.map((entry) => (
                <li key={entry.id}>
                  <strong>{entry.userName}</strong> {entry.action.replace(".", " ")}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
