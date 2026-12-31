export type User = {
  id: string;
  email: string;
  name: string;
};

export type BoardRole = "owner" | "editor" | "viewer";

export type BoardSummary = {
  id: string;
  name: string;
  ownerId: string;
  activityVisible: boolean;
  createdAt: string;
  role: BoardRole;
};

export type Card = {
  id: string;
  columnId: string;
  title: string;
  description: string | null;
  position: number;
  createdById: string;
  createdAt: string;
  updatedAt: string;
};

export type Column = {
  id: string;
  boardId: string;
  name: string;
  position: number;
  cards: Card[];
};

export type BoardDetail = BoardSummary & {
  columns: Column[];
};

export type BoardMember = {
  userId: string;
  name: string;
  email: string;
  role: BoardRole;
};

export type ActivityEntry = {
  id: string;
  action: string;
  details: string | null;
  createdAt: string;
  userName: string;
};
