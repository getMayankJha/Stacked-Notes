"use client";

import React from "react";

interface RemoveFromShareModalProps {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void> | void;
  isProcessing?: boolean;
}

const RemoveFromShareModal: React.FC<RemoveFromShareModalProps> = ({
  isOpen,
  onCancel,
  onConfirm,
  isProcessing = false,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center backdrop-sm">
      <div className="bg-white dark:bg-zinc-800 p-6 rounded-lg shadow-lg w-[400px] max-w-full">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
          Remove from Shared Notes
        </h2>
        <p className="text-sm text-gray-700 dark:text-gray-300 mb-6">
          Are you sure you want to remove this note from shared notes?
        </p>
        <div className="flex justify-end gap-3">
          <button
            className="px-4 py-2 text-sm bg-gray-200 dark:bg-zinc-700 text-gray-800 dark:text-white rounded"
            onClick={onCancel}
            disabled={isProcessing}
          >
            Cancel
          </button>
          <button
            className="px-4 py-2 text-sm bg-red-600 text-white rounded hover:bg-red-700"
            onClick={onConfirm}
            disabled={isProcessing}
          >
            {isProcessing ? "Removing..." : "Remove"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default RemoveFromShareModal;
