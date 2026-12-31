import { useState } from "react";
import type { FormEvent } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CardItem } from "./CardItem";
import type { Column } from "../types";

type Props = {
  column: Column;
  canEdit: boolean;
  onAddCard: (columnId: string, title: string) => void;
  onDeleteCard: (cardId: string) => void;
  onDeleteColumn: (columnId: string) => void;
};

export function BoardColumn({ column, canEdit, onAddCard, onDeleteCard, onDeleteColumn }: Props) {
  const { setNodeRef } = useDroppable({ id: column.id });
  const [newCardTitle, setNewCardTitle] = useState("");

  function handleAddCard(e: FormEvent) {
    e.preventDefault();
    if (!newCardTitle.trim()) return;
    onAddCard(column.id, newCardTitle.trim());
    setNewCardTitle("");
  }

  return (
    <div className="board-column">
      <div className="board-column-header">
        <h3>{column.name}</h3>
        {canEdit && (
          <button className="column-delete" onClick={() => onDeleteColumn(column.id)} aria-label="Delete column">
            ×
          </button>
        )}
      </div>

      <div ref={setNodeRef} className="card-list">
        <SortableContext items={column.cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          {column.cards.map((card) => (
            <CardItem key={card.id} card={card} onDelete={onDeleteCard} canEdit={canEdit} />
          ))}
        </SortableContext>
      </div>

      {canEdit && (
        <form className="inline-form" onSubmit={handleAddCard}>
          <input
            type="text"
            placeholder="New card title"
            value={newCardTitle}
            onChange={(e) => setNewCardTitle(e.target.value)}
          />
          <button type="submit">Add</button>
        </form>
      )}
    </div>
  );
}
