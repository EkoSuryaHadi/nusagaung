"use client";

import { Modal } from "antd";

/**
 * Themed delete confirmation. Render `holder` next to the trigger.
 * `onDelete` throws with a user-facing message when the deletion fails.
 */
export function useConfirmDelete() {
  const [modal, contextHolder] = Modal.useModal();

  function confirmDelete({
    title,
    description,
    onDelete,
  }: {
    title: string;
    description: string;
    onDelete: () => Promise<void>;
  }) {
    modal.confirm({
      title,
      content: description,
      okText: "Hapus",
      cancelText: "Batal",
      okButtonProps: { danger: true },
      autoFocusButton: "cancel",
      onOk: async () => {
        try {
          await onDelete();
        } catch (err) {
          modal.error({
            title: "Gagal menghapus",
            content: err instanceof Error ? err.message : "Terjadi kesalahan jaringan.",
          });
        }
      },
    });
  }

  // Portal events bubble through React ancestors; stop them from triggering card or row clicks.
  const holder = <span onClick={(e) => e.stopPropagation()}>{contextHolder}</span>;

  return { confirmDelete, holder };
}
