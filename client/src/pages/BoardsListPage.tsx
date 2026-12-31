import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import * as boardsApi from "../api/boards";
import type { BoardSummary } from "../types";

export function BoardsListPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [newBoardName, setNewBoardName] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    boardsApi
      .listBoards()
      .then(setBoards)
      .finally(() => setLoading(false));
  }, []);

  async function handleCreateBoard(e: FormEvent) {
    e.preventDefault();
    if (!newBoardName.trim()) return;
    const board = await boardsApi.createBoard(newBoardName.trim());
    setNewBoardName("");
    navigate(`/boards/${board.id}`);
  }

  async function handleLogout() {
    await logout();
    navigate("/login");
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Your boards</h1>
          <p className="muted">Pick a board to open it, or create a new one.</p>
        </div>
        <div className="page-header-user">
          <span className="avatar">{user?.name.charAt(0).toUpperCase()}</span>
          <span className="muted">{user?.name}</span>
          <button className="btn-ghost" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </header>

      <form className="inline-form board-toolbar" onSubmit={handleCreateBoard}>
        <input
          type="text"
          placeholder="New board name"
          value={newBoardName}
          onChange={(e) => setNewBoardName(e.target.value)}
        />
        <button type="submit" className="btn-primary">
          Create board
        </button>
      </form>

      {loading ? (
        <p className="muted">Loading...</p>
      ) : boards.length === 0 ? (
        <div className="card empty-state">You don't have any boards yet — create one above.</div>
      ) : (
        <div className="board-grid">
          {boards.map((board) => (
            <Link key={board.id} to={`/boards/${board.id}`} className="card board-card">
              <span className="board-card-name">{board.name}</span>
              <div className="board-card-footer">
                <span className="badge">{board.role}</span>
                <span className="muted">{new Date(board.createdAt).toLocaleDateString()}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
