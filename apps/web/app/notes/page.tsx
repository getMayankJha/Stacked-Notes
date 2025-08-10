"use client";

import useFetchRootNodes from "@/hooks/use-fetchRootData";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function NotesPage() {
  const [isLoading, setIsLoading] = useState(true);
  const [hasRedirected, setHasRedirected] = useState(false);
  const router = useRouter();
  const { rootNodes, isLoading: isLoadingRootNodes } = useFetchRootNodes();

  useEffect(() => {
    // Only attempt to redirect if we've loaded the root nodes and haven't redirected yet
    if (!isLoadingRootNodes && !hasRedirected) {
      if (rootNodes.length > 0 && rootNodes[0]) {
        // Redirect to the first note if available
        router.push(`/notes/${rootNodes[0].id}`);
        setHasRedirected(true);
      } else {
        setIsLoading(false);
      }
    } else if (!isLoadingRootNodes) {
      // If we're done loading but there are no notes to redirect to
      setIsLoading(false);
    }
  }, [rootNodes, router, isLoadingRootNodes, hasRedirected]);

  // If still loading or if we've initiated a redirect, show loading state
  if (isLoading || isLoadingRootNodes || hasRedirected) {
    return (
      <div className="flex flex-col items-center justify-center h-[70vh] text-center px-4 w-full">
        <div className="flex items-center gap-2">
          <div className="relative w-5 h-5">
            <div className="absolute inset-0 border-2 border-gray-400 dark:border-gray-500 border-t-transparent rounded-full animate-spin" />
          </div>
          <span className="text-sm font-medium text-gray-600 dark:text-gray-300">Loading notes...</span>
        </div>
      </div>
    );
  }

  // No notes found state - only show when not loading and no notes exist
  return (
    <div className="flex flex-col items-center justify-center h-[70vh] text-center px-4 w-full">
      <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-200 mb-4">Welcome to BetaQue Notes</h1>
      <p className="text-lg text-gray-600 dark:text-gray-400 max-w-md mb-8">
        Select a note from the sidebar or create a new one to get started.
      </p>
      <div className="text-center">
        <p className="text-gray-600 dark:text-gray-400 mb-4">No notes found. Create your first note to get started.</p>
        <button
          type="button"
          onClick={() => {
            const addButton = document.querySelector(".sidebar-add-button");
            if (addButton) {
              (addButton as HTMLElement).click();
            }
          }}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          Create Your First Note
        </button>
      </div>
    </div>
  );
}
