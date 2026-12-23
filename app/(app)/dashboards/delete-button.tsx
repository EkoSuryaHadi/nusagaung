"use client";

import { useCanMutate } from "@/hooks/useCanMutate";
import { Trash2 } from "lucide-react";
import { authFetch } from "@/lib/auth-client";
import { useConfirmDelete } from "@/hooks/useConfirmDelete";

export default function DeleteButton({
  dashboardId,
  dashboardName,
  onDeleted,
}: {
  dashboardId: number;
  dashboardName: string;
  onDeleted?: (id: number) => void;
}) {
  const canEdit = useCanMutate();
  const { confirmDelete, holder } = useConfirmDelete();

  function handleDelete(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    confirmDelete({
      title: `Hapus dashboard "${dashboardName}"?`,
      description: "Dashboard dan seluruh widgetnya akan dihapus permanen.",
      onDelete: async () => {
        const res = await authFetch(`/api/dashboards/${dashboardId}`, { method: "DELETE" });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || "Gagal menghapus dashboard");
        }
        onDeleted?.(dashboardId);
      },
    });
  }

  if (!canEdit) return null;

  return (
    <>
    {holder}
    <button
      onClick={handleDelete}
      className="dash-action dash-action--danger"
      data-tooltip="Hapus"
      aria-label="Hapus dashboard"
    >
      <Trash2 size={14} />
    </button>
    </>
  );
}
