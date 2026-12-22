"use client";

import { useRouter } from "next/navigation";
import { useCanMutate } from "@/hooks/useCanMutate";
import { Trash2 } from "lucide-react";
import { authFetch } from "@/lib/auth-client";
import { useConfirmDelete } from "@/hooks/useConfirmDelete";

export default function LakehouseDeleteButton({
  layer,
  tableName,
  displayName,
  onDeleted,
}: {
  layer: string;
  tableName: string;
  displayName: string;
  onDeleted?: (tableName: string) => void;
}) {
  const router = useRouter();

  const canEdit = useCanMutate();
  const { confirmDelete, holder } = useConfirmDelete();

  function handleDelete(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    confirmDelete({
      title: `Hapus tabel "${displayName}" dari layer ${layer}?`,
      description: "Seluruh data tabel akan dihapus permanen.",
      onDelete: async () => {
        const res = await authFetch(`/api/lakehouse/${layer.toLowerCase()}/${tableName}`, { method: "DELETE" });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || "Gagal menghapus tabel");
        }
        onDeleted?.(tableName);
        router.refresh();
      },
    });
  }

  if (!canEdit) return null;

  return (
    <>
    {holder}
    <button
      onClick={handleDelete}
      className="btn btn-ghost"
      style={{
        padding: "4px 8px",
        position: "absolute",
        top: "10px",
        right: "10px",
        zIndex: 2,
      }}
      title="Hapus tabel"
      aria-label="Hapus tabel"
    >
      <Trash2 size={14} />
    </button>
    </>
  );
}
