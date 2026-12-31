import { apiJson } from "./client";
import type { ActivityEntry, BoardDetail, BoardMember, BoardSummary, Card, Column } from "../types";

export const listBoards = () => apiJson<BoardSummary[]>("/api/boards");

export const createBoard = (name: string) =>
  apiJson<BoardSummary>("/api/boards", { method: "POST", body: JSON.stringify({ name }) });

export const getBoard = (boardId: string) => apiJson<BoardDetail>(`/api/boards/${boardId}`);

export const renameBoard = (boardId: string, name: string) =>
  apiJson<BoardSummary>(`/api/boards/${boardId}`, { method: "PATCH", body: JSON.stringify({ name }) });

export const deleteBoard = (boardId: string) => apiJson<void>(`/api/boards/${boardId}`, { method: "DELETE" });

export const updateBoardSettings = (boardId: string, settings: { activityVisible: boolean }) =>
  apiJson<BoardSummary>(`/api/boards/${boardId}/settings`, {
    method: "PATCH",
    body: JSON.stringify(settings),
  });

export const listMembers = (boardId: string) => apiJson<BoardMember[]>(`/api/boards/${boardId}/members`);

export const addMember = (boardId: string, email: string, role: "editor" | "viewer") =>
  apiJson<BoardMember>(`/api/boards/${boardId}/members`, {
    method: "POST",
    body: JSON.stringify({ email, role }),
  });

export const removeMember = (boardId: string, userId: string) =>
  apiJson<void>(`/api/boards/${boardId}/members/${userId}`, { method: "DELETE" });

export const listActivity = (boardId: string) => apiJson<ActivityEntry[]>(`/api/boards/${boardId}/activity`);

export const createColumn = (boardId: string, name: string) =>
  apiJson<Column>(`/api/boards/${boardId}/columns`, { method: "POST", body: JSON.stringify({ name }) });

export const deleteColumn = (columnId: string) => apiJson<void>(`/api/columns/${columnId}`, { method: "DELETE" });

export const createCard = (columnId: string, title: string) =>
  apiJson<Card>(`/api/columns/${columnId}/cards`, { method: "POST", body: JSON.stringify({ title }) });

export const moveCard = (cardId: string, columnId: string, position: number) =>
  apiJson<Card>(`/api/cards/${cardId}`, { method: "PATCH", body: JSON.stringify({ columnId, position }) });

export const updateCard = (cardId: string, data: { title?: string; description?: string }) =>
  apiJson<Card>(`/api/cards/${cardId}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteCard = (cardId: string) => apiJson<void>(`/api/cards/${cardId}`, { method: "DELETE" });
