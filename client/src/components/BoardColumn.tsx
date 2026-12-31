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
  const [isAddingCard, setIsAddingCard] = useState(false);

  function handleAddCard(e: FormEvent) {
    e.preventDefault();
    if (!newCardTitle.trim()) return;
    onAddCard(column.id, newCardTitle.trim());
    setNewCardTitle("");
    setIsAddingCard(false);
  }

  return (
    <div className="board-column">
      <div className="board-column-header">
        <h3>{column.name}</h3>
        {canEdit && (
          <button className="btn-icon" onClick={() => onDeleteColumn(column.id)} aria-label="Delete column">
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

      {canEdit && isAddingCard && (
        <form className="inline-form" onSubmit={handleAddCard}>
          <input
            autoFocus
            type="text"
            placeholder="Card title"
            value={newCardTitle}
            onChange={(e) => setNewCardTitle(e.target.value)}
            onBlur={() => {
              if (!newCardTitle.trim()) setIsAddingCard(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setIsAddingCard(false);
            }}
          />
          <button type="submit" className="btn-primary btn-sm">
            Add
          </button>
        </form>
      )}

      {canEdit && !isAddingCard && (
        <button className="btn-ghost btn-sm btn-start" onClick={() => setIsAddingCard(true)}>
          + Add a card
        </button>
      )}
    </div>
  );
}
