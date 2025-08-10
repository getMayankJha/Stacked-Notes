// components/common/DeleteConfirmationModal.tsx

"use client";

import React from "react";

interface DeleteConfirmationModalProps {
  title: string;
  isOpen: boolean;
  onCancel: () => void;
  onDelete: () => Promise<void> | void;
  isDeleting?: boolean;
}

const DeleteConfirmationModal: React.FC<DeleteConfirmationModalProps> = ({
  title,
  isOpen,
  onCancel,
  onDelete,
  isDeleting = false,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center">
      <div className="bg-white dark:bg-zinc-800 p-6 rounded-lg shadow-lg w-[400px] max-w-full">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
          Confirm Deletion
        </h2>
        <p className="text-sm text-gray-700 dark:text-gray-300 mb-6">
          Are you sure you want to delete the note titled{" "}
          <strong>{title}</strong>?
        </p>
        <div className="flex justify-end gap-3">
          <button
            className="px-4 py-2 text-sm bg-gray-200 dark:bg-zinc-700 text-gray-800 dark:text-white rounded"
            onClick={onCancel}
            disabled={isDeleting}
          >
            Cancel
          </button>
          <button
            className="px-4 py-2 text-sm bg-red-600 text-white rounded hover:bg-red-700"
            onClick={onDelete}
            disabled={isDeleting}
          >
            {isDeleting ? "Deleting..." : "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default DeleteConfirmationModal;
