"use client";

import { useRouter } from "next/navigation";
import { useCanMutate } from "@/hooks/useCanMutate";
import { Trash2 } from "lucide-react";
import { authFetch } from "@/lib/auth-client";
import { useConfirmDelete } from "@/hooks/useConfirmDelete";

export function DeletePipelineButton({
  pipelineId,
  pipelineName,
  onDeleted,
}: {
  pipelineId: number;
  pipelineName: string;
  onDeleted?: (id: number) => void;
}) {
  const router = useRouter();

  const canEdit = useCanMutate();
  const { confirmDelete, holder } = useConfirmDelete();

  function handleDelete() {
    confirmDelete({
      title: `Hapus pipeline "${pipelineName}"?`,
      description: "Pipeline beserta riwayat eksekusinya akan dihapus permanen.",
      onDelete: async () => {
        const res = await authFetch(`/api/pipelines/${pipelineId}`, { method: "DELETE" });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || "Gagal menghapus pipeline");
        }
        onDeleted?.(pipelineId);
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
      className="btn btn-ghost text-xs p-1.5"
      title="Hapus pipeline"
      aria-label="Hapus pipeline"
    >
      <Trash2 size={14} />
    </button>
    </>
  );
}