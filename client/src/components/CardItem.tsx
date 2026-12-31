import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Card } from "../types";

type Props = {
  card: Card;
  onDelete: (cardId: string) => void;
  canEdit: boolean;
};

export function CardItem({ card, onDelete, canEdit }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} className="card-item" {...attributes} {...(canEdit ? listeners : {})}>
      <span>{card.title}</span>
      {canEdit && (
        <button
          className="card-delete"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(card.id);
          }}
          aria-label="Delete card"
        >
          ×
        </button>
      )}
    </div>
  );
}
