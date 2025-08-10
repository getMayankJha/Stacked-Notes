import { getWithAuth } from "@/lib/api-helpers";
import type { INoteWithContent } from "@/services/noteService";
import { useCallback, useEffect, useState } from "react";

// Type for cached nodes
export interface CachedNode {
  id: string;
  title: string;
  parentId: string;
  icon?: string;
  children: { _id: string; title: string; icon?: string; userId?: string; userEmail?: string }[];
  userId?: string;
  userEmail?: string;
  isPublicNote?: boolean;
}

// Interface for cached nodes by parent ID
export interface CachedNodes {
  [parentId: string]: CachedNode[];
}

interface Node {
  id: string;
  title: string;
  parentId: string | null;
  icon?: string;
  children?: { _id: string; title: string; icon?: string }[];
  isPublicNote?: boolean;
}

export default function useCachedNodes(rootNodes: Node[]) {
  const [cachedChildNodes, setCachedChildNodes] = useState<CachedNodes>({});
  const [fetchErrors, setFetchErrors] = useState<Record<string, string>>({});
  const getParentPublicStatus = useCallback(
    (parentId: string): boolean => {
      const rootNode = rootNodes.find((node) => node.id === parentId);
      if (rootNode) return rootNode.isPublicNote ?? false;

      for (const nodes of Object.values(cachedChildNodes)) {
        const parentNode = nodes.find((node) => node.id === parentId);
        if (parentNode) return parentNode.isPublicNote ?? false;
      }

      return false;
    },
    [rootNodes, cachedChildNodes]
  );

  // Pre-cache root nodes' children
  useEffect(() => {
    if (rootNodes && rootNodes.length > 0) {
      const newCache = { ...cachedChildNodes };
      let cacheUpdated = false;

      rootNodes.forEach((node) => {
        const parentStatus = node.isPublicNote ?? false;
        if (node.children && node.children.length > 0 && !newCache[node.id]) {
          // Filter out children without valid _id and map to CachedNode
          const children: CachedNode[] = node.children
            .filter((child) => child._id && child.title) // Only include children with valid _id and title
            .map((child) => ({
              id: child._id, // We know _id exists due to filter
              title: child.title,
              icon: child.icon || "",
              parentId: node.id,
              children: [],
              isPublicNote: parentStatus,
            }));

          if (children.length > 0) {
            newCache[node.id] = children;
            cacheUpdated = true;
          }
        }
      });

      if (cacheUpdated) {
        setCachedChildNodes(newCache);
      }
    }
  }, [rootNodes]);

  // Function to fetch and cache children for a node
  const fetchAndCacheChildren = useCallback(
    async (parentId: string) => {
      // Skip if parentId is not a valid ID (e.g., if it's 'notes')
      if (parentId === "notes" || !parentId || parentId === "undefined") {
        console.warn(`Invalid parentId: ${parentId}. Skipping fetch.`);
        return;
      }

      // Skip if already in cache
      if (cachedChildNodes[parentId]) {
        return;
      }

      try {
        // Use getWithAuth for authenticated request
        const data = await getWithAuth<INoteWithContent>(`/api/getNote/${parentId}`);

        // Check if the response is an error
        if ("error" in data) {
          console.error(`Error fetching children for ${parentId}:`, data.error);
          setFetchErrors((prev) => ({
            ...prev,
            [parentId]: data.error || "Failed to fetch children",
          }));
          return;
        }
        const parentStatus = getParentPublicStatus(parentId);

        // Now TypeScript knows data is INoteWithContent
        const noteData = data as INoteWithContent;
        if (noteData.children && Array.isArray(noteData.children)) {
          const mappedChildren: CachedNode[] = noteData.children.map((child) => ({
            id: child._id,
            title: child.title,
            icon: child.icon || "",
            parentId,
            children: [],
            userId: child.userId,
            userEmail: child.userEmail,
            isPublicNote: parentStatus,
          }));

          setCachedChildNodes((prev) => ({
            ...prev,
            [parentId]: mappedChildren,
          }));

          // Clear any previous error for this parentId
          if (fetchErrors[parentId]) {
            setFetchErrors((prev) => {
              const newErrors = { ...prev };
              delete newErrors[parentId];
              return newErrors;
            });
          }
          await Promise.all(
            mappedChildren.map((child) => fetchAndCacheChildren(child.id))
          );
        }
      } catch (error) {
        
        setFetchErrors((prev) => ({
          ...prev,
          [parentId]: error instanceof Error ? error.message : "Failed to fetch children",
        }));
      }
    },
    [cachedChildNodes, fetchErrors,getParentPublicStatus],
  );

  const fetchAndCacheChildrenForNode = useCallback(
    async (childId: string): Promise<string | null> => {
      // Call your API to get the *note* by ID
      const data = await getWithAuth<INoteWithContent>(`/api/getNote/${childId}`);
      if ("error" in data) {
        console.error(`Error fetching parent for ${childId}:`, data.error);
        return null;
      }
  
      const note = data as INoteWithContent;
      const parentId = note.parentId;
  
      if (parentId) {
        // ✅ Also fetch siblings for the parent
        await fetchAndCacheChildren(parentId);
        return parentId;
      }
  
      return null;
    },
    [fetchAndCacheChildren]
  );

  // Function to add a new child to the cache
  const addChildToCache = useCallback(
    (
      parentId: string,
      childId: string,
      childTitle: string,
      childIcon: string | null,
      userId?: string,
      userEmail?: string,
      isPublicNote?: boolean
    ) => {
      const isPublic = getParentPublicStatus(parentId);
      setCachedChildNodes((prev) => {
        // Create a copy of the current cache
        const newCache = { ...prev };
        newCache[parentId] = newCache[parentId] || [];

      

        // Check if child already exists to avoid duplicates
        const parentArray = newCache[parentId];
        if (!parentArray) return newCache;

        const exists = parentArray.some((child) => child.id === childId);
        if (!exists) {
          newCache[parentId] = [
            ...parentArray,
            {
              id: childId,
              title: childTitle,
              parentId,
              icon: childIcon || "",
              children: [],
              userId,
              userEmail,
              isPublicNote: isPublic ?? false,
            },
          ];
        }

        return newCache;
      });
    },
    [getParentPublicStatus],
  );

  // Function to update a node's title in the cache
  const updateNodeInCache = useCallback((nodeId: string, newTitle: string, newIcon: string) => {
    setCachedChildNodes((prev) => {
      const newCache = { ...prev };

      // Find the parent that contains this child
      for (const parentId in newCache) {
        const parentArray = newCache[parentId];
        if (!parentArray) continue;

        const childIndex = parentArray.findIndex((child) => child.id === nodeId);
        if (childIndex !== -1) {
          const existingChild = parentArray[childIndex];
          if (!existingChild) continue;

          // Update the child's title with proper typing
          const updatedChild: CachedNode = {
            ...existingChild,
            title: newTitle,
            icon: newIcon,
          };

          newCache[parentId] = [
            ...parentArray.slice(0, childIndex),
            updatedChild,
            ...parentArray.slice(childIndex + 1),
          ];
          break;
        }
      }

      return newCache;
    });
  }, []);

  // Function to remove a node from the cache
  const removeNodeFromCache = useCallback((nodeId: string) => {
    setCachedChildNodes((prev) => {
      const newCache = { ...prev };

      // Remove node from any parent's children
      for (const parentId in newCache) {
        const parentArray = newCache[parentId];
        if (parentArray) {
          newCache[parentId] = parentArray.filter((child) => child.id !== nodeId);
        }
      }

      // Also remove the node's own children cache if it exists
      if (newCache[nodeId]) {
        delete newCache[nodeId];
      }

      return newCache;
    });
  }, []);

  return {
    cachedChildNodes,
    fetchErrors,
    setCachedChildNodes,
    fetchAndCacheChildren,
    addChildToCache,
    updateNodeInCache,
    removeNodeFromCache,
    fetchAndCacheChildrenForNode
  };
}
