"use client";

import NoteModal from "@/components/tailwind/ui/updateModal";
import DeleteConfirmationModal from "./deleteConfirmationModal.tsx";
import MoveToPublicModal from './moveToPublicModal';
import { useNoteContext } from "@/contexts/NoteContext";
import { useAuth } from "@/hooks/use-auth";
import type { CachedNode, CachedNodes } from "@/hooks/use-cachedNodes";
import type { Node as CustomNode } from "@/hooks/use-fetchRootData";
import useRenderNode from "@/hooks/use-renderNode";
import { putWithAuth } from "@/lib/api-helpers";
import clsx from "clsx";
import EmojiPicker, { Theme } from "emoji-picker-react";
import { ChevronsLeft, ChevronsRight, Copy, Edit, Loader2, Share2, Smile, Trash , ArrowLeftRight, SquarePen as Add} from "lucide-react";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useRef, useState, useMemo } from "react";
import { createPortal } from "react-dom";
import useRenderPublishNode from "@/hooks/renderpublishPage";

interface SidebarProps {
  fallbackNotes: CustomNode[];
  onAddEditor: (title: string, parentId?: string | null,isRestrictedPage?:boolean, icon?: string | null, isPublicNote?: boolean ) => void;
  onSelectEditor: (id: string) => void;
  selectedEditor: string | null;
  cachedChildNodes: CachedNodes;
  setCachedChildNodes: React.Dispatch<React.SetStateAction<CachedNodes>>;
  fetchAndCacheChildren: (id: string) => Promise<void>;
  fetchAndCacheChildrenForNode: (id:string) => Promise<string|null>
  isOpen: boolean;
  onClose: () => void;
  onOpen: () => void;
  onShare: (noteId: string) => void;
}

// Dropdown Tooltip component (positions below the button)
const DropdownTooltip = ({
  children,
  content,
  disabled = false,
}: { children: React.ReactNode; content: string; disabled?: boolean }) => {
  const [isVisible, setIsVisible] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLDivElement>(null);

  if (disabled) return <>{children}</>;

  const handleMouseEnter = () => {
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setPosition({
        top: rect.bottom + 4,
        left: rect.left + rect.width / 2,
      });
    }
    setIsVisible(true);
  };

  const handleMouseLeave = () => {
    setIsVisible(false);
  };

  return (
    <div className="relative block w-full">
      <div ref={triggerRef} onMouseEnter={handleMouseEnter} onMouseLeave={handleMouseLeave}>
        {children}
      </div>
      {isVisible &&
        typeof window !== "undefined" &&
        createPortal(
          <div
            className="fixed px-2 py-1 text-xs text-white bg-gray-800 rounded whitespace-nowrap z-[9999] pointer-events-none"
            style={{
              top: position.top,
              left: position.left,
              transform: "translateX(-50%)",
            }}
          >
            {content}
            <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 border-4 border-transparent border-b-gray-800" />
          </div>,
          document.body,
        )}
    </div>
  );
};

interface ScrollableContainerProps {
  children: React.ReactNode;
  preserveScroll?: boolean;
  className?: string;
}

const ScrollableContainer = React.forwardRef<HTMLDivElement, ScrollableContainerProps>(
  ({ children, preserveScroll = true, className }, ref) => {
    return (
      <div
        ref={ref}
        className={`overflow-y-auto ${className || ''}`}
        style={{
          maxHeight: "300px",
          scrollbarWidth: "none",
          msOverflowStyle: "none",
          scrollBehavior: preserveScroll ? "smooth" : "auto",
        }}
      >
        <style jsx>{`
          div::-webkit-scrollbar {
            display: none;
          }
        `}</style>
        {children}
      </div>
    );
  }
);
ScrollableContainer.displayName = "ScrollableContainer";

export function Sidebar({
  fallbackNotes,
  onAddEditor,
  onSelectEditor,
  selectedEditor,
  cachedChildNodes,
  setCachedChildNodes,
  fetchAndCacheChildren,
  fetchAndCacheChildrenForNode,
  isOpen,
  onClose,
  onOpen,
  onShare,
}: SidebarProps) {
  const router = useRouter();
  const { user } = useAuth();

  // Function to check if current user owns a note
  const isOwner = (noteUserId?: string, noteUserEmail?: string, isRootNote = false) => {
    if (!user) return false;

    // If we have user email, check it directly
    if (noteUserEmail && user.email) {
      return noteUserEmail === user.email;
    }

    // For root notes, if no user information is available, assume the current user owns it
    // This handles cases where newly created notes might not have user info populated yet
    if (!noteUserEmail && !noteUserId && isRootNote) return true;

    // For child notes without user info, deny access
    return false;
  };

  const [showModal, setShowModal] = useState(false);
  const [newEditorTitle, setNewEditorTitle] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const [parentIdForNewPage, setParentIdForNewPage] = useState<string | null>(null);
  const [openNodeIds, setOpenNodeIds] = useState<Set<string>>(new Set());
  const [selectedEmoji, setSelectedEmoji] = useState<string>("");

  const [editData, setEditData] = useState<Record<string, unknown> | null>(null);
  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, left: 0 });
  const [updateId, setupdateId] = useState<string | null>(null);
  const [dropdownOpen, setdropdownOpen] = useState<boolean>(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const [sidebarScrollPosition, setSidebarScrollPosition] = useState(0);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [publishedPageisOpen, setPublishedPageisOpen] = useState(false);
  const [reviewPageisOpen, setReviewPageisOpen] = useState(false);
  const [sharedPageisOpen, setSharedPageisOpen] = useState(false);
  const [pages, setPages] = useState([]);
  const [isPublicPage, setisPublicPage] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteTitle, setConfirmDeleteTitle] = useState<string>("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [isRestrictedPage , setIsRestrictedPage] = useState<boolean>(false);
  const { notes, updateNote, deleteNote, moveNote, setNotes } = useNoteContext();

  const [movePageId , setMovePageId] = useState<string|null>(null);
  const [movePageLoading , setMovePageLoading] = useState<boolean>(false);

  let editorTitles: CustomNode[] = (notes.length > 0 ? notes : fallbackNotes) ?? []

  if(editorTitles.length === 0 || notes.length === 0){
    const rootNodesRaw = window.localStorage.getItem("rootNodes");
    if (rootNodesRaw) {
      const rootNodes = JSON.parse(rootNodesRaw);
      editorTitles = [...rootNodes]
      // setNotes(rootNodes);
      // localStorage.setItem("rootNodes", JSON.stringify(updatedRootNodes));
    }  
  }

  console.log("Sidebar context notes:", notes, editorTitles);
  
  // Restore scroll position after operations
  const preserveScrollPosition = (callback: () => void) => {
    const currentScroll = sidebarRef.current?.scrollTop || 0;
    callback();
    // Use requestAnimationFrame for smoother scroll restoration
    requestAnimationFrame(() => {
      if (sidebarRef.current && sidebarRef.current.scrollTop !== currentScroll) {
        sidebarRef.current.scrollTop = currentScroll;
      }
    });
  };

  useEffect(() => {
    const adminEmailsEnv = process.env.ADMINS || "";
    const adminEmails = adminEmailsEnv.split(",").map((email) => email.trim().toLowerCase());

    try {
      const userString = window.localStorage.getItem("auth_user");
      const user = userString ? JSON.parse(userString) : null;
      const email = user?.email;
      if (email) {
        // Store the current user's email in localStorage
        localStorage.setItem("currentUserEmail", email);
        if (email && adminEmails.includes(email)) {
          setIsAdmin(true);
        }
      }
    } catch (error) {
      console.error("Failed to parse user-auth from localStorage", error);
    }
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as HTMLElement)) {
        setdropdownOpen(false);
        setEditData(null);
      }
    };
    if (dropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [dropdownOpen]);

  // function to handle dropdown toggle
  const handleDropdownToggle = useCallback(
    (e: React.MouseEvent, nodeId: CustomNode | CachedNode | null) => {
      e.stopPropagation();
      if (sidebarRef.current) {
        setSidebarScrollPosition(sidebarRef.current.scrollTop);
      }
      setdropdownOpen(true);
      if (nodeId) {
        const rect = e.currentTarget.getBoundingClientRect();
        const dropdownHeight = 200;
        const windowHeight = window.innerHeight;
        const positionBelow = rect.bottom + dropdownHeight <= windowHeight;

        setDropdownPosition({
          top: positionBelow ? rect.bottom + window.scrollY : rect.top + window.scrollY - dropdownHeight,
          left: rect.left + window.scrollX,
        });
        setEditData(nodeId as unknown as Record<string, unknown>);
      }
    },
    [editData],
  );

  // function to handle Dropdown Action
  const handleDropdownAction = useCallback(
    (action: string, Data: Record<string, unknown> | null) => {
      preserveScrollPosition(() => {
        setdropdownOpen(false);
        if (action === "rename" && Data) {
          setEditData(Data);
          setParentIdForNewPage(Data.parentId as string);
          setupdateId(Data.id as string);
          setNewEditorTitle(Data.title as string);
          setSelectedEmoji(Data.icon as string);
          setShowModal(true);
        }
        if (action === "share" && Data) {
          onShare(Data.id as string);
          setEditData(null);
        }
        if (action === "duplicate" && Data) {
          setEditData(null);
        }
        if (action === "deletion" && Data) {
          setConfirmDeleteId(Data.id as string);
          setConfirmDeleteTitle(Data.title as string);
        }
        if (action === "movePage" && Data) {
          console.log(Data)
          setMovePageId(Data.id as string)
          setNewEditorTitle(Data.title as string)
          setisPublicPage(Data.isPublicNote as boolean)
          // setConfirmDeleteId(Data.id as string);
          // setConfirmDeleteTitle(Data.title as string);
        }
      });
    },
    [onShare],
  );

  const handleupdate = () => {
    if (newEditorTitle.trim() && updateId) {
      preserveScrollPosition(() => {
        setIsLoading(true);
        try {
          updateNote(updateId, newEditorTitle.trim(), parentIdForNewPage, selectedEmoji);
        } finally {
          setTimeout(() => {
            setIsLoading(false);
            setNewEditorTitle("");
            setSelectedEmoji("");
            setShowModal(false);
            setParentIdForNewPage(null);
            setEditData(null);
          }, 800);
        }
      });
    }
  };

  // Function to find the path from a node to root
  const findPathToRoot = useCallback(
    async (nodeId: string, path: Set<string> = new Set()): Promise<Set<string>> => {
      path.add(nodeId);

      // Look through all cached nodes to find the parent
      for (const [parentId, children] of Object.entries(cachedChildNodes)) {
        const isChild = children.some((child) => child.id === nodeId);
        if (isChild) {
          // Add this parent to the path and continue up the tree
          return findPathToRoot(parentId, path);
        }
      }

      // Also check root nodes
      const rootNode = editorTitles.find((node) => node.children?.some((child) => child._id === nodeId));

      if (rootNode) {
        path.add(rootNode.id);
      }
      else{
        // Maybe the parent isn't loaded yet, so look for possible parent
        const possibleParent =  await fetchAndCacheChildrenForNode(nodeId);
        if (possibleParent) {
          return findPathToRoot(possibleParent, path);
        }
      }

      return path;
    },
    [cachedChildNodes, editorTitles,fetchAndCacheChildrenForNode],
  );

  // Expand the path to the selected node when it changes
  useEffect(() => {
    if (selectedEditor && selectedEditor !== "notes") {
      const expandPath = async () => {
        // First, ensure we have the children of all root nodes
        await Promise.all(
          editorTitles.map((node) => {
            if (node.children && node.children.length > 0 && !cachedChildNodes[node.id]) {
              return fetchAndCacheChildren(node.id);
            }
            return Promise.resolve();
          })
        );
  
        // ✅ Now correctly await the path:
        const pathToRoot = await findPathToRoot(selectedEditor);
        // pathToRoot.delete(selectedEditor);
  
        setOpenNodeIds((prev) => {
          let changed = false;      
          const newSet = new Set(prev);
          pathToRoot.forEach((id) => {
            if ( id !== selectedEditor &&  !newSet.has(id)) {
              newSet.add(id);
              changed = true;
            }
          });
          return changed ? newSet : prev;
        });
  
        // Ensure we fetch any missing nodes in the path
        await Promise.all(
          Array.from(pathToRoot).map((id) => {
            if (id && id !== "notes" && !cachedChildNodes[id]) {
              return fetchAndCacheChildren(id);
            }
            return Promise.resolve();
          })
        );
      };
  
      expandPath();
    }
  }, [selectedEditor, editorTitles, cachedChildNodes, fetchAndCacheChildren, findPathToRoot]);

  const handleAdd = (
    parentIdForNewPage:string|null , 
    newEditorTitle:string,
    isRestrictedPage:boolean, 
    isPublicPage: boolean, 
    editData: Record<string,unknown>|null
  ) => {
    setShowModal(false);
    const title = newEditorTitle.trim() || "Untitled";
    if (title.trim()) {
      preserveScrollPosition(() => {
        setIsLoading(true);
        try {
          console.log("111")
          console.log("here i am 2", selectedEmoji,parentIdForNewPage, isRestrictedPage, newEditorTitle, isPublicPage,editData)
    
          onAddEditor(title.trim(), parentIdForNewPage,isRestrictedPage, selectedEmoji, isPublicPage);
        } finally {
          // Allow a slight delay for a better UX
          setTimeout(() => {
            setIsLoading(false);
            setNewEditorTitle("");
            setSelectedEmoji("");
            setisPublicPage(false);
            setIsRestrictedPage(false);
          }, 800);
        }
      });
    }
  };

  const handleModalSubmit = () => {
    console.log("ParentID for new page", parentIdForNewPage);
    handleAdd(
      parentIdForNewPage,
      newEditorTitle,
      isRestrictedPage,
      isPublicPage,
      editData
    );
  };

  const toggleNode = useCallback(
    (id: string) => {
      preserveScrollPosition(() => {
        setOpenNodeIds((prev) => {
          const newSet = new Set(prev);
          if (newSet.has(id)) {
            newSet.delete(id);
          } else {
            newSet.add(id);
            // If opening and not in cache, fetch children
            if (!cachedChildNodes[id]) {
              fetchAndCacheChildren(id);
            }
          }
          return newSet;
        });
      });
    },
    [cachedChildNodes, fetchAndCacheChildren],
  );

  // Initial fetching of top-level nodes' children
  useEffect(() => {
    editorTitles.forEach((node) => {
      if (node.children && node.children.length > 0 && !cachedChildNodes[node.id]) {
        // Pre-cache children for root nodes
        const children = node.children.map((child) => ({
          id: child._id,
          title: child.title,
          parentId: node.id,
          icon: child.icon || "",
          children: [],
          userId: child.userId,
          userEmail: child.userEmail,
        }));

        setCachedChildNodes((prev) => ({
          ...prev,
          [node.id]: children,
        }));
      }
    });
  }, [editorTitles, cachedChildNodes, setCachedChildNodes]);

  // const handleNodeSelect = useCallback(
  //   (id: string) => {
  //     preserveScrollPosition(() => {
  //       onSelectEditor(id);
  //       router.push(`/notes/${id}`);
  //     });
  //   },
  //   [onSelectEditor, router],
  // );

  const toggleDropdownForSharedPage = async () => {
    const nextOpen = !sharedPageisOpen;
    preserveScrollPosition(() => {
      setSharedPageisOpen(nextOpen);
      // Reload data **only when opening**
      if (nextOpen) {
        const data: any = sharedPages;
        setPages(data);
      }
    });
  };

  const toggleDropdownForReviewPage = async () => {
    const nextOpen = !reviewPageisOpen;
    setReviewPageisOpen(nextOpen);
    // Reload data **only when opening**
    if (nextOpen) {
      const data: any = inReviewPages;
      setPages(data);
    }
  };

  const toggleDropdownForPublishedPage = async () => {
    const nextOpen = !publishedPageisOpen;
    setPublishedPageisOpen(nextOpen);
    // Reload data **only when opening**
    if (nextOpen) {
      const data: any = publishedPages; // your API or fetch method
      setPages(data);
    }
  };

  const handleReorderRoot = async (ids: string[]) => {
    try {
      localStorage.setItem("rootOrder", JSON.stringify({ ids, time: Date.now() }));

      const cached = localStorage.getItem("rootNodes");
      if (cached) {
        try {
          const parsed = JSON.parse(cached) as CustomNode[];
          const map = new Map(parsed.map((n: CustomNode) => [n.id, n]));
          const ordered = ids.map((id) => map.get(id)).filter(Boolean) as CustomNode[];
          const rest = parsed.filter((n: CustomNode) => !ids.includes(n.id));
          localStorage.setItem("rootNodes", JSON.stringify([...ordered, ...rest]));
        } catch (e) {
          console.error("Error updating local cache:", e);
        }
      }

      const response = await putWithAuth("/api/reorderRootNotes", {
        orderedIds: ids
      });
    } catch (err) {
      console.error("reorder failed", err);
    }
  };

  const NodeRenderer = ({
    nodes,
    onReorder,
    isPublic
  }: {
    nodes: CustomNode[];
    onReorder: (ids: string[]) => void;
    isPublic?: boolean
  }) => {
    const [ordered, setOrdered] = useState<CustomNode[]>(nodes);
    const dragItem = useRef<number | null>(null);
    const dragOverItem = useRef<number | null>(null);
    const [draggingIdx, setDraggingIdx] = useState<number | null>(null);

    useEffect(() => {
      setOrdered(nodes);
    }, [nodes]);

    const handleDragStart = (e: React.DragEvent, index: number) => {
      dragItem.current = index;
      setDraggingIdx(index);
      const node = ordered[index];
      if (node) {
        e.dataTransfer.setData('text/plain', node.id);
      }

      (e.currentTarget as HTMLElement).style.opacity = '0.5';
    };

    const handleDragOver = (e: React.DragEvent, index: number) => {
      e.preventDefault();
      dragOverItem.current = index;
    };

    const handleDragEnd = (e: React.DragEvent) => {
      (e.currentTarget as HTMLElement).style.opacity = '1';

      if (dragItem.current !== null &&
        dragOverItem.current !== null &&
        dragItem.current !== dragOverItem.current) {
        const newOrder = [...ordered];
        const [moved] = newOrder.splice(dragItem.current, 1);
        if (moved) {
          newOrder.splice(dragOverItem.current, 0, moved);

          setOrdered(newOrder);

          onReorder(newOrder.map(n => n.id));
        }
      }

      dragItem.current = null;
      dragOverItem.current = null;
      setDraggingIdx(null);
    };

    const renderedNodes = useRenderNode({
      editorTitles: ordered,
      openNodeIds,
      selectedEditor,
      onSelectEditor: onSelectEditor,
      toggleNode,
      onAddEditor: (parentId: string) => {
        // console.log("ParentId", parentId);
        setParentIdForNewPage(parentId);
        // setShowModal(true);
        // setIsRestrictedPage(false)
        // setNewEditorTitle("Untitled");
        // setisPublicPage(false);
        // setEditData(null);
        // console.log("isPublic", isPublic);
        isPublic ? setisPublicPage(true) : setisPublicPage(false);
        // console.log("here i am ", parentIdForNewPage, isRestrictedPage, newEditorTitle, isPublicPage,editData)
        setShowModal(isPublic ? true : false);
        if(isPublic){
          setShowModal(true);
        }
        else{
          handleAdd(parentId, "Untitled", false, isPublic as boolean, null)
        }
      },
      cachedChildNodes,
      setCachedChildNodes,
      onDropdownToggle: handleDropdownToggle,
    });

    return (
      <>
        {renderedNodes.map((child, index) => {
          const node = ordered[index];
          if (!node) return null;

          return React.cloneElement(child as React.ReactElement<any>, {
            draggable: true,
            onDragStart: (e: React.DragEvent) => handleDragStart(e, index),
            onDragOver: (e: React.DragEvent) => handleDragOver(e, index),
            onDragEnd: handleDragEnd,
            onDragLeave: () => { },
            className: clsx(
              (child as React.ReactElement<any>).props.className,
              draggingIdx === index && "opacity-50"
            ),
            key: node.id,
          });
        })}
      </>
    );
  };

  const PublishNodeRenderer = ({ nodes }: { nodes: CustomNode[] }) => {
    const renderedNodes = useRenderPublishNode({
      editorTitles: nodes,
      openNodeIds,
      selectedEditor,
      onSelectEditor: onSelectEditor,
      toggleNode,
    });
    return <>{renderedNodes}</>;
  };

  useEffect(() => {
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  useEffect(() => {
    const sidebar = sidebarRef.current;
    if (!sidebar) return;

    if (dropdownOpen) {
      sidebar.style.overflowY = "scroll";
      sidebar.style.pointerEvents = "none";
      sidebar.scrollTop = sidebarScrollPosition;
    } else {
      sidebar.style.overflowY = "auto";
      sidebar.style.pointerEvents = "auto";
      sidebar.scrollTop = sidebarScrollPosition;
    }
  }, [dropdownOpen, sidebarScrollPosition]);

  const privatePages = editorTitles.filter(
    (entry) => entry.userEmail === user?.email && entry.isPublish === false && entry.isPublicNote === false,
  );
  const sharedPages = editorTitles.filter(
    (entry) => entry.userEmail !== user?.email && entry.isPublish === false && entry.isPublicNote === false,
  );
  const Admin = false;

  const inReviewPages = editorTitles.filter((entry) => entry.isPublish == true && entry.approvalStatus == "pending");
  const publishedPages = editorTitles.filter((entry) => entry.isPublish == true && entry.approvalStatus == "accepted");

  const publicPages = editorTitles.filter((entry) => entry.isPublicNote === true && entry.isPublish === false);

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 lg:hidden"
          onClick={onClose}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
          }}
          role="button"
          tabIndex={0}
        />
      )}

      {/* Sidebar */}
      <aside
        className={clsx(
          "fixed top-0 bottom-0 z-50 w-60 bg-[#f8f8f7] shadow-[inset_-1px_0_0_0_#eeeeec] dark:bg-[#202020] dark:sidebar-shadow transition-transform transform",
          {
            "-translate-x-full": !isOpen,
            "translate-x-0": isOpen,
          },
        )}
        style={{ width: "250px" }}

      >
        <div ref={sidebarRef} className="absolute inset-0 z-10 overflow-auto pr-2 pb-10">
          <div className="flex justify-end p-4 pr-0 pl-2">
            <button
              type="button"
              className=" p-2 mr-1 border  border-gray-200 dark:border-gray-600 rounded-lg"
              onClick={onClose}
            >
              <ChevronsLeft className="w-5 h-5 text-gray-800 dark:text-gray-200" />
            </button>
          </div>

          {/*Render Public Pages */}
          <div className="relative text-sm leading-5 mb-8 ">
            <div className="flex items-center justify-between ">
              <span className="pl-4 text-xs text-[#5F5E5B] dark:text-[#9B9B9B] f-500">Public Pages</span>
              <button
                type="button"
                className="p-1 hover:bg-gray-200 dark:hover:bg-zinc-700 rounded sidebar-add-button"
                onClick={() => {
                  setParentIdForNewPage(null);
                  setShowModal(true);
                  setisPublicPage(true);
                  setNewEditorTitle("Untitled");
                  setEditData(null);
                }}
              >
                <Add className="w-5 h-5" />
              </button>
            </div>
            <ScrollableContainer>
              <ul className="space-y-4 mt-1 pl-2" id="navigation-items">
                <NodeRenderer nodes={publicPages} onReorder={handleReorderRoot} isPublic={true}/>
              </ul>
            </ScrollableContainer>
          </div>

          {/*Render Private Pages */}
          <div className="relative text-sm leading-5 mb-8 ">
            <div className="flex items-center justify-between ">
              <span className="pl-4 text-xs text-[#5F5E5B] dark:text-[#9B9B9B] f-500">Private Pages</span>
              <button
                type="button"
                className="p-1 hover:bg-gray-200 dark:hover:bg-zinc-700 rounded sidebar-add-button"
                onClick={() => {
                  // setParentIdForNewPage(null);
                  // setShowModal(true);
                  // setNewEditorTitle("Untitled");
                  // setIsRestrictedPage(false);
                  // setisPublicPage(false);
                  // setEditData(null);
                  handleAdd(null, "Untitled", false, false, null);
                }}
              >
                <Add className="w-5 h-5" />
              </button>
            </div>
            <ScrollableContainer>
              <ul className="space-y-4 mt-1 pl-2" id="navigation-items">
                <NodeRenderer nodes={privatePages} onReorder={handleReorderRoot} />
              </ul>
            </ScrollableContainer>
          </div>

          {/*Render shared Pages */}

          <div className="relative text-sm leading-5 mb-8">
            <div
              className="flex items-center justify-between gap-2 cursor-pointer hover:bg-muted/30 py-2 px-2 ml-2 rounded-md"
              onClick={toggleDropdownForSharedPage}
            >
              <span className="text-xs text-[#5F5E5B] dark:text-[#9B9B9B]">Shared pages</span>
              <ChevronsRight
                className={`w-4 h-4 text-gray-400 transition-transform duration-300 ${sharedPageisOpen ? "rotate-90" : ""
                  }`}
              />
            </div>

            {sharedPageisOpen && (
              <>
                <ScrollableContainer>
                  <ul className="space-y-4 mt-1 pl-2" id="navigation-items">
                    <NodeRenderer nodes={sharedPages} onReorder={handleReorderRoot} />
                  </ul>
                </ScrollableContainer>
              </>
            )}
          </div>

          {/*Render inReview Pages */}
          {isAdmin && (
            <div className="relative text-sm leading-5 mb-8">
              <div
                className="flex items-center justify-between gap-2 cursor-pointer hover:bg-muted/30 py-2 px-2 ml-2 rounded-md"
                onClick={toggleDropdownForReviewPage}
              >
                <span className="text-xs text-[#5F5E5B] dark:text-[#9B9B9B]">Review pages</span>
                <ChevronsRight
                  className={`w-4 h-4 text-gray-400 transition-transform duration-300 ${reviewPageisOpen ? "rotate-90" : ""
                    }`}
                />
              </div>

              {reviewPageisOpen && (
                <>
                  <ScrollableContainer>
                    <ul className="space-y-4 mt-1 pl-2" id="navigation-items">
                      <PublishNodeRenderer nodes={inReviewPages} />
                    </ul>
                  </ScrollableContainer>
                </>
              )}
            </div>
          )}

          {/*Render published Pages */}
          {isAdmin && (
            <div className="relative text-sm leading-5 mb-8">
              <div
                className="flex items-center justify-between gap-2 cursor-pointer hover:bg-muted/30 py-2 px-2 ml-2 rounded-md"
                onClick={toggleDropdownForPublishedPage}
              >
                <span className="text-xs text-[#5F5E5B] dark:text-[#9B9B9B]">Published pages</span>
                <ChevronsRight
                  className={`w-4 h-4 text-gray-400 transition-transform duration-300 ${publishedPageisOpen ? "rotate-90" : ""
                    }`}
                />
              </div>

              {publishedPageisOpen && (
                <>
                  <ScrollableContainer>
                    <ul className="space-y-4 mt-1 pl-2" id="navigation-items">
                      <PublishNodeRenderer nodes={publishedPages} />
                    </ul>
                  </ScrollableContainer>
                </>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Modal */}
      {showModal && (
        <NoteModal
          isLoading={isLoading}
          title={newEditorTitle}
          setTitle={setNewEditorTitle}
          selectedEmoji={selectedEmoji}
          setSelectedEmoji={setSelectedEmoji}
          showEmojiPicker={showEmojiPicker}
          setShowEmojiPicker={setShowEmojiPicker}
          setIsRestrictedPage={setIsRestrictedPage}
          isRestrictedPage={isRestrictedPage}
          isPublicPage={isPublicPage}
          onClose={() => {
            setShowModal(false);
            setEditData(null);
            setNewEditorTitle("");
            setSelectedEmoji("");
            setParentIdForNewPage(null);
            setisPublicPage(false);
            setIsRestrictedPage(false);
          }}
          onSubmit={editData ? handleupdate : handleModalSubmit}
          isEdit={!!editData}
        />
      )}

      {/*Deletion Modal */}
      {confirmDeleteId && (
        <DeleteConfirmationModal
          title={confirmDeleteTitle}
          isOpen={!!confirmDeleteId}
          isDeleting={isDeleting}
          onCancel={() => {
            setConfirmDeleteId(null);
            setConfirmDeleteTitle("");
          }}
          onDelete={async () => {
            if (deleteNote && confirmDeleteId) {
              setConfirmDeleteId(null);
              setConfirmDeleteTitle("");
              setIsDeleting(true);
              try {
                await deleteNote(confirmDeleteId);
              } catch (err) {
                console.error("Error deleting editor:", err);
              } finally {
                setIsDeleting(false);
                setConfirmDeleteId(null);
                setConfirmDeleteTitle("");
              }
            }
          }}
        />
      )}

      {/* Move Page Modal */}
      {
        movePageId && (
          <MoveToPublicModal
            isLoading={movePageLoading}
            editorTitle={newEditorTitle}
            isPublicPage={isPublicPage}
            onCancel={() => {
              setMovePageId(null)
              setIsRestrictedPage(false);
              setNewEditorTitle("");
            }}
            onConfirm={async () => {
              try{
                setMovePageId(null);
                setMovePageLoading(true);
                await moveNote(movePageId, isPublicPage, isRestrictedPage);
              }
              catch(err){
                console.error("error in moving Note", err)
              }
              finally{
                setMovePageId(null)
                setIsRestrictedPage(false);
                setNewEditorTitle("");
                setMovePageLoading(false);
              }
            }}
            isRestrictedPage={isRestrictedPage}
            setIsRestrictedPage={setIsRestrictedPage}
          />
        )
      }

      {/*dropdown model */}
      {dropdownOpen && (
        <div
          ref={dropdownRef}
          className="fixed w-60 bg-white dark:bg-zinc-800 rounded-md shadow-lg z-50 border border-gray-200 dark:border-zinc-700"
          style={{
            top: `${Math.max(0, dropdownPosition.top)}px`,
            left: `${dropdownPosition.left}px`,
            maxHeight: "calc(100vh - 20px)",
            overflowY: "auto",
          }}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setdropdownOpen(false);
            }
          }}
          role="menu"
          tabIndex={-1}
        >
          <div className="py-2">
            <div className=" flex items-center gap-2 w-full text-left px-4 py-2 text-sm text-gray-700 dark:text-gray-300">
              {editData ? (editData?.title as string) : "page"}
            </div>
            <hr />
            {(() => {
              const userOwnsNote = isOwner(editData?.userId as string, editData?.userEmail as string, false) || (editData?.isPublicNote as boolean  && !editData?.isRestrictedPage);
              const isAbleToMovePage  = isOwner(editData?.userId as string, editData?.userEmail as string, false)
              return (
                <>
                  <DropdownTooltip content="You are not the owner of this note" disabled={userOwnsNote}>
                    <div className="w-full">
                      <button
                        type="button"
                        onClick={() => userOwnsNote && handleDropdownAction("rename", editData)}
                        disabled={!userOwnsNote}
                        className={`flex items-center gap-4 w-full text-left px-4 py-2 text-sm transition-colors ${userOwnsNote
                          ? "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-zinc-700 cursor-pointer"
                          : "text-gray-400 dark:text-gray-500 cursor-not-allowed pt-1"
                          }`}
                      >
                        <Edit className="h-4 w-4" />
                        Rename
                      </button>
                    </div>
                  </DropdownTooltip>

                  {!editData?.isPublicNote && (
                    <DropdownTooltip content="You are not the owner of this note" disabled={userOwnsNote}>
                      <div className="w-full">
                        <button
                          type="button"
                          onClick={() => userOwnsNote && handleDropdownAction("share", editData)}
                          disabled={!userOwnsNote}
                          className={`flex items-center gap-4 w-full text-left px-4 py-2 text-sm transition-colors ${userOwnsNote
                            ? "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-zinc-700 cursor-pointer"
                            : "text-gray-400 dark:text-gray-500 cursor-not-allowed"
                            }`}
                        >
                          <Share2 className="h-4 w-4" />
                          Share
                        </button>
                      </div>
                    </DropdownTooltip>
                  )}

                  {/* <DropdownTooltip content="You are not the owner of this note" disabled={userOwnsNote}>
                    <div className="w-full">
                      <button
                        type="button"
                        onClick={() => userOwnsNote && handleDropdownAction("duplicate", editData)}
                        disabled
                        className={`flex items-center gap-4 w-full text-left px-4 py-2 text-sm transition-colors ${userOwnsNote
                          ? "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-zinc-700 cursor-pointer"
                          : "text-gray-400 dark:text-gray-500 cursor-not-allowed"
                          }`}
                      >
                        <Copy className="h-4 w-4" />
                        Duplicate
                      </button>
                    </div>
                  </DropdownTooltip> */}
                  <DropdownTooltip content="You are not the owner of this note" disabled={userOwnsNote}>
                    <div className="w-full">
                      <button
                        type="button"
                        onClick={() => userOwnsNote && handleDropdownAction("movePage", editData)}
                        disabled={!isAbleToMovePage}
                        className={`flex items-center gap-4 w-full text-left px-4 py-2 text-sm transition-colors ${isAbleToMovePage
                          ? "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-zinc-700 cursor-pointer"
                          : "text-gray-400 dark:text-gray-500 cursor-not-allowed"
                          }`}
                      >
                        <ArrowLeftRight className="h-4 w-4" />
                        Move to {editData?.isPublicNote ? 'Private' : 'Public' } Pages
                      </button>
                    </div>
                  </DropdownTooltip>
                  <DropdownTooltip content="You are not the owner of this note" disabled={userOwnsNote}>
                    <div className="w-full">
                      <button
                        type="button"
                        onClick={() => userOwnsNote && handleDropdownAction("deletion", editData)}
                        disabled={!userOwnsNote}
                        className={`flex items-center gap-4 w-full text-left px-4 py-2 text-sm transition-colors ${userOwnsNote
                          ? "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-zinc-700 cursor-pointer hover:text-red-400 dark:hover:text-red-500"
                          : "text-gray-400 dark:text-gray-500 cursor-not-allowed"
                          }`}
                      >
                        <Trash className="h-4 w-4" />
                        Delete
                      </button>
                    </div>
                  </DropdownTooltip>
                </>
              );
            })()}
          </div>
        </div>
      )}
      {/* Loader overlay for deletion */}
      {(isDeleting || movePageLoading) && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[9999]">
          <div className="flex items-center gap-2 text-white text-lg">
            <Loader2 className="w-6 h-6 animate-spin" />
            {isDeleting ? "Deleting page..." : movePageLoading ? "Moving Page..." : "Loading..."}  
          </div>
        </div>
      )}
    </>
  );
}
