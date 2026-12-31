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
        <h1>Your boards</h1>
        <div>
          <span className="muted">{user?.name}</span>
          <button onClick={handleLogout}>Log out</button>
        </div>
      </header>

      <form className="inline-form" onSubmit={handleCreateBoard}>
        <input
          type="text"
          placeholder="New board name"
          value={newBoardName}
          onChange={(e) => setNewBoardName(e.target.value)}
        />
        <button type="submit">Create board</button>
      </form>

      {loading ? (
        <p>Loading...</p>
      ) : boards.length === 0 ? (
        <p className="muted">You don't have any boards yet — create one above.</p>
      ) : (
        <ul className="board-list">
          {boards.map((board) => (
            <li key={board.id}>
              <Link to={`/boards/${board.id}`}>{board.name}</Link>
              <span className="role-badge">{board.role}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
