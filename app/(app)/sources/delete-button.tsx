"use client";

import { useRouter } from "next/navigation";
import { useCanMutate } from "@/hooks/useCanMutate";
import { Trash2 } from "lucide-react";
import { authFetch } from "@/lib/auth-client";
import { useConfirmDelete } from "@/hooks/useConfirmDelete";

export default function DeleteSourceButton({
  sourceId,
  sourceName,
  onDeleted,
}: {
  sourceId: number;
  sourceName: string;
  onDeleted?: (id: number) => void;
}) {
  const router = useRouter();

  const canEdit = useCanMutate();
  const { confirmDelete, holder } = useConfirmDelete();

  function handleDelete() {
    confirmDelete({
      title: `Hapus sumber data "${sourceName}"?`,
      description: "Tindakan ini tidak dapat dibatalkan.",
      onDelete: async () => {
        const res = await authFetch(`/api/sources/${sourceId}`, { method: "DELETE" });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || "Gagal menghapus sumber data");
        }
        onDeleted?.(sourceId);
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
      className="btn btn-danger"
      style={{ padding: "6px 10px", fontSize: 13 }}
      title="Hapus sumber data"
      aria-label="Hapus sumber data"
    >
      <Trash2 size={15} />
    </button>
    </>
  );
}
