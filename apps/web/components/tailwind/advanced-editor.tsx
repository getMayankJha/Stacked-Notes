"use client";
import RemoveFromShareModal from "@/components/tailwind/ui/removeFromShareModal";
import { NoAccessMessage } from "@/components/ui/no-access";
import { useShare } from "@/contexts/ShareContext";
import useCachedNodes from "@/hooks/use-cachedNodes";
// import { useSyncQueue } from "@/hooks/use-syncQueue";
import { usePromptForPageTitle } from "@/hooks/use-promptForPageTitle";
import useNoteActions from "@/hooks/use-updateNode";
import { useCollaborativeEditor } from "@/hooks/useCollaborativeEditor";
import { getWithAuth, postWithAuth } from "@/lib/api-helpers";
import type { publishResponse } from "@/lib/api-helpers";
import type { publishState } from "@/lib/api-helpers";
import { defaultEditorContent } from "@/lib/content";
import { FileText, Loader2, Lock, Paperclip, Trash2, X } from "lucide-react";
import {
  EditorCommand,
  EditorCommandEmpty,
  EditorCommandItem,
  EditorCommandList,
  EditorContent,
  EditorRoot,
  ImageResizer,
  type JSONContent,
  handleCommandNavigation,
  handleImageDrop,
  handleImagePaste,
} from "novel";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useDebouncedCallback } from "use-debounce";
import { ErrorPage } from "./ErrorPage";
import { NotFoundPage } from "./NotFoundPage";
import { defaultExtensions } from "./extensions";
import { uploadFn } from "./image-upload";
import { getSlashCommand, getSuggestionItems } from "./slash-command";

import { useNoteContext } from "@/contexts/NoteContext";
import { useRouter } from "next/navigation";
import GenerativeMenuSwitch from "./generative/generative-menu-switch";

import { ColorSelector } from "./selectors/color-selector";
import { LinkSelector } from "./selectors/link-selector";
import { MathSelector } from "./selectors/math-selector";
import { NodeSelector } from "./selectors/node-selector";
import { TableToolbar } from "./selectors/table-toolbar";
import { TextButtons } from "./selectors/text-buttons";

import type { Editor } from "@tiptap/core";

import { Separator } from "./ui/separator";

const hljs = require("highlight.js");

// Function to check if user has write access to a note
const checkUserWriteAccess = (note: NoteResponse, userId?: string, userEmail?: string): boolean => {
  if (!note || !userEmail) return false;

  if (note && note.isPublicNote && !note?.isRestrictedPage) {
    return true;
  }

  if (note && note.isPublish === true) return false;
  // Check if user is the owner (by email - primary check)
  if (note.userEmail && note.userEmail === userEmail) return true;

  if (note && note?.sharedWith) {
    // Check if user has write access through sharing (if userId is available)
    // Note: userId might not be available in localStorage, so this is secondary
    const sharedEntry = note.sharedWith.find((entry: { email: string; access: string }) => entry.email === userEmail);
    if (sharedEntry && sharedEntry.access === "write") return true;
  }
  // For notes without userEmail, only allow access if it's a newly created note (no id or content)
  // This prevents access to existing notes that might be missing user info
  if (!note.userEmail) {
    // If the note has content or a proper ID, it's an existing note - be more restrictive
    if (note.content || (note.id && note.id !== "undefined" && note.id !== "notes")) {
      return false;
    }
    // Only allow access for truly new/empty notes
    return true;
  }

  // Check public write access (isPublic === 2 means public read/write)
  if (note.isPublic === 2) return true;

  return false;
};
interface NoteContent {
  online_content: JSONContent;
  online_content_time: string;
}

type PendingTitle = {
  newTitle: string;
  parentId: string | null;
  titleIcon: string;
};

export interface NoteResponse {
  id: string;
  icon: string;
  title: string;
  content: NoteContent;
  userId?: string;
  userEmail?: string;
  isPublic?: number;
  sharedWith?: Array<{ email: string; access: string }>;
  status?: number;
  message?: string;
  error?: string;
  noteId?: string;
  noteTitle?: string;
  [key: string]: unknown;
  isPublish: boolean;
  approvalStatus: publishState;
  githubRawUrl: string;
  updatedAt: string;
}

interface ApiError {
  message: string;
  status: number;
  error?: string;
  noteId?: string;
  noteTitle?: string;
}

interface AdvancedEditorProps {
  editorKey: string;
  shareNoteId?: string | null;
  onShareComplete?: () => void;
}

type Invite = {
  email: string;
  permission: "read" | "write";
};


function isPublishResponse(response: unknown): response is publishResponse {
  return (
    typeof response === "object" &&
    response !== null &&
    "approvalStatus" in response &&
    typeof (response as any).approvalStatus === "string"
  );
}

const TailwindAdvancedEditor = ({ editorKey, shareNoteId, onShareComplete }: AdvancedEditorProps) => {
  const [initialContent, setInitialContent] = useState<JSONContent | null>(null);
  const [saveStatus, setSaveStatus] = useState<"Saving..." | "Saved" | "Save Failed" | "Saved Online" | "Unsaved">(
    "Saved",
  );

  const [openNode, setOpenNode] = useState(false);
  const [openColor, setOpenColor] = useState(false);
  const [openLink, setOpenLink] = useState(false);
  const [openAI, setOpenAI] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [accessError, setAccessError] = useState<ApiError | null>(null);
  const [notFoundError, setNotFoundError] = useState<{
    noteId: string;
    message: string;
  } | null>(null);
  const [genericError, setGenericError] = useState<{
    status: number;
    message: string;
    noteId?: string;
  } | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newPermission, setNewPermission] = useState<"read" | "write">("read");
  const [invites, setInvites] = useState<Invite[]>([{ email: "", permission: "read" }]);
  const [generalAccess, setGeneralAccess] = useState("restricted");
  const [copied, setCopied] = useState(false);
  const [readOnly, setReadOnly] = useState(false);

  const { setShareNoteId, removeSharedPage } = useShare();
  const [publishLoading, setPublishLoading] = useState(false);
  const [approvalLoading, setApprovalLoading] = useState(false);
  const [approvalDirection, setApprovalDirection] = useState<"approve" | "reject" | null>(null);
  const [approvalStatus, setApprovalStatus] = useState("");
  const [githubRawUrl, setGithubRawUrl] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [publishStatus, setPublishStatus] = useState<publishState>();
  const [isPublish, setIsPublish] = useState(Boolean);
  const [noteOwnerMail, setNoteOwnerMail] = useState<string>("");
  const [editorTitle, setEditorTitle] = useState<string>("Untitled");
  const [titleIcon, setTitleIcon] = useState("");
  const [parentId, setParentId] = useState("");

  const prevContentRef = useRef<any>(null);
  const prevEditorKey = useRef(editorKey);
  const [isPublicNote, setIsPublicNote] = useState(false);
  const [noteType, setNoteType] = useState("original")
  const { UpdateNote, DeleteNote } = useNoteActions();

  const { promptForPageTitle, modal } = usePromptForPageTitle();
  const {
    notes,
    updateNote,
    activeTitle,
    activeEmoji,
    selectedNoteId,
    setIsContentSynced,
    isDirtyRef,
    setNotes,
    updateNodeInCache,
    isTitleDirtyRef,
    setSocketConnected
  } = useNoteContext();
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLDivElement | null>(null);
  const { cachedChildNodes, setCachedChildNodes, fetchAndCacheChildren, addChildToCache } = useCachedNodes(notes);

  const [showRemoveModal, setShowRemoveModal] = useState(false);
  const [removingNoteId, setRemovingNoteId] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [editorInstance, setEditorInstance] = useState<Editor | null>(null);
  const [isRestrictedPage, setIsRestrictedPage] = useState<boolean | undefined>(undefined);
  const [isLeader, setIsLeader] = useState(false);
  const isLeaderRef = useRef(isLeader);
  const [isSharedNote, setIsSharedNote] = useState<boolean>(false);
  const pendingTitleMap = useRef<Record<string, string>>({});
  const [pendingTitle, setPendingTitle] = useState<string>("");

  // Add a ref to track if we're already fetching to prevent duplicate calls
  const isFetchingRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const editorRef = useRef<any | null>(null); // Store editor instance - any needed for Novel editor API
  const router = useRouter();

  const { socketConnected } = useCollaborativeEditor({
    editor: editorInstance,
    editorKey,
    mode: isPublicNote ? true : false || isSharedNote,
    onSetLeader: setIsLeader,
    isRestrictedPage: isRestrictedPage as boolean,
    noteType,
  });

  useEffect(() => {
    setSocketConnected(socketConnected)
    if (socketConnected) {
      console.log("In the conntection Established")
    }
    if (!socketConnected) {
      toast.warning("Connection lost. You are now editing offline. Changes will sync when reconnected.");
      // Optionally, set a flag to disable real-time features, but DO NOT reset content.
    }
  }, [socketConnected]);

  const handlePageCreated = (href: string) => {
    router.push(href); //
  };

  const suggestionItems = useMemo(
    () => getSuggestionItems(editorKey, promptForPageTitle, handlePageCreated),
    [editorKey, promptForPageTitle],
  );
  const slashCommand = useMemo(() => getSlashCommand(editorKey, promptForPageTitle), [editorKey, promptForPageTitle]);
  const extensions = useMemo(() => [...defaultExtensions, slashCommand], [slashCommand]);

  //Apply Codeblock Highlighting on the HTML from editor.getHTML()
  const highlightCodeblocks = (content: string) => {
    const doc = new DOMParser().parseFromString(content, "text/html");
    doc.querySelectorAll("pre code").forEach((el) => {
      hljs.highlightElement(el);
    });
    return new XMLSerializer().serializeToString(doc);
  };

  function isEditorContentEmpty(json: any): boolean {
    if (!json || json.type !== "doc" || !Array.isArray(json.content)) {
      return true;
    }
  
    // Typical empty: a doc with one empty paragraph
    if (
      json.content.length === 1 &&
      json.content[0].type === "paragraph" &&
      (!json.content[0].content || json.content[0].content.length === 0)
    ) {
      return true;
    }
  
    // Fallback: no meaningful text nodes
    const hasText = JSON.stringify(json).includes("text");
    return !hasText;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const debouncedUpdates = useDebouncedCallback(async (editor: any) => {
    const json = editor.getJSON();
    window.localStorage.setItem(`html-content-${editorKey}`, highlightCodeblocks(editor.getHTML()));
    window.localStorage.setItem(`novel-content-${editorKey}`, JSON.stringify(json));
    window.localStorage.setItem(`markdown-${editorKey}`, editor.storage.markdown.getMarkdown());
    window.localStorage.setItem(`offline_content_time-${editorKey}`, JSON.stringify(new Date()));
    isDirtyRef.current = true;
    setIsContentSynced(false);
    setSaveStatus("Saved");
    
    if (isEditorContentEmpty(json)) {
      prevContentRef.current = json; // mark this structure as the baseline
      isDirtyRef.current = false;
      console.log("Editor is empty → not dirty");
      return;
    }
    
    if (JSON.stringify(json) === JSON.stringify(prevContentRef.current)) {
      // If the content didn't change, don't do anything.
      isDirtyRef.current = false;
      return;
    }
  }, 500);

  function updateTitleDeep(nodeList: any[], editorKey: string, newTitle: string): any[] {
    return nodeList.map((node) => {
      if (node.id === editorKey || node._id === editorKey) {
        return { ...node, title: newTitle };
      }

      if (node.children && Array.isArray(node.children)) {
        return {
          ...node,
          children: updateTitleDeep(node.children, editorKey, newTitle),
        };
      }

      return node;
    });
  }

  const handlePublish = async (editorKey: string, setPublishStatus) => {
    try {
      setPublishLoading(true); // Start loading
      const response = await postWithAuth(`/api/publishNote`, {
        id: editorKey,
      });

      if ("isError" in response && response.isError) {
        const errorResponse = response as any;
        toast.error(errorResponse.message || "Failed to Publish. Please try again.");
        return;
      }

      if (isPublishResponse(response) && response.approvalStatus) {
        setPublishStatus(response.approvalStatus);
      }
    } catch (error) {
      console.error("Error in Publishing:", error);
      toast.error("There is an error in publishing. Please check your connection and try again.");
    } finally {
      setPublishLoading(false); // Stop loading
    }
  };

  const handleInvite = async (editorKey: string, sharedWith: Invite[], isPublic: string) => {
    try {
      // console.log("EditorKey", editorKey)
      // console.log("SharedWith", sharedWith);
      // console.log("isPublic",isPublic);
      const response = await postWithAuth(`/api/share/${editorKey}`, {
        noteId: editorKey,
        sharedWith,
        isPublic,
      });

      // Check if response is an error
      if ("isError" in response && response.isError) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const errorResponse = response as any;
        toast.error(errorResponse.message || "Failed to send invites. Please try again.");
        return;
      }
      toast.success("Invitation Sent");
    } catch (err) {
      console.error("Error sending invites:", err);
      toast.error("Network error. Please check your connection and try again.");
    } finally {
      clearShareNoteId();
    }
  };

  const clearShareNoteId = () => {
    setShareNoteId(null);
  };

  const handleApproval = async (editorKey: string, approved: boolean) => {
    try {
      setApprovalLoading(true);
      setApprovalDirection(approved ? "approve" : "reject");

      if (!noteOwnerMail) {
        toast.error("Could not determine note owner. Please try publishing again.");
        return;
      }

      const response = await postWithAuth(`/api/give-approval`, {
        noteId: editorKey,
        approved,
        email: noteOwnerMail,
      });

      // Check if response is an error
      if ("isError" in response && response.isError) {
        toast.error((response.message as any) || "Failed to Approve or Reject. Please try again.");
        return;
      }

      // Safely access response.note if it exists
      if ("note" in response && response.note) {
        const note = response.note as NoteResponse;

        if (note.approvalStatus) {
          setApprovalStatus(note.approvalStatus);
        }

        if (note.githubRawUrl) {
          setGithubRawUrl(note.githubRawUrl);
        }
      }

      toast.success((response.message as any) || "Action successful!");
    } catch (error) {
      console.error("Error in Approval:", error);
      toast.error("There was an error. Please check your connection and try again.");
    } finally {
      setApprovalLoading(false);
      setApprovalDirection(null);
    }
  };


  const getAllContent = async (editorKey: string, abortController, commitSha = "", commitPath = "") => {
    getWithAuth<NoteResponse>(`/api/getNote/${editorKey}`, {
      headers: {
        "include-content": "true",
        commitSha: `${commitSha}`,
        commitPath: `${commitPath}`,
      },
    })
      .then((response) => {
        // Check if request was aborted
        if (abortController.signal.aborted) {
          return;
        }

        // Empty the invites for this note
        setInvites([]);

        // Store the API check time
        window.localStorage.setItem(`last-api-check-${editorKey}`, JSON.stringify(Date.now()));

        // Check if response is an error
        if ("isError" in response && response.isError) {
          if (response.status === 404) {
            // Cache the 404 error to prevent future API calls
            window.localStorage.setItem(`404-error-${editorKey}`, "true");
            window.localStorage.removeItem(`readOnly-${editorKey}`); // Clear cached access state
            setNotFoundError({
              noteId: editorKey,
              message: response.message || "Note not found",
            });
          } else if (response.status === 403) {
            window.localStorage.removeItem(`readOnly-${editorKey}`); // Clear cached access state
            setAccessError({
              message: response.message || "Access denied",
              status: 403,
              error: "NOT_AUTHORIZED",
              noteId: editorKey,
              noteTitle: undefined,
            });
          } else {
            // Handle other errors (500, network errors, etc.)
            window.localStorage.removeItem(`readOnly-${editorKey}`); // Clear cached access state
            setGenericError({
              status: response.status || 500,
              message: response.message || "An error occurred",
              noteId: editorKey,
            });
          }
          return;
        }

        // Clear any cached 404 error if the note is found
        window.localStorage.removeItem(`404-error-${editorKey}`);
        console.log("resposne 1", response);
        // Type guard to ensure we have a valid NoteResponse
        const noteResponse = response as NoteResponse;
        const approvalStatus = noteResponse?.approvalStatus;
        const isPublished = noteResponse?.isPublish;
        const noteUserEmail = noteResponse?.userEmail as string;
        const title = noteResponse?.title;
        const icon = noteResponse?.icon as string;
        const content = noteResponse?.content;
        const updatedAt = noteResponse?.updatedAt;
        const is_publicNote = noteResponse?.isPublicNote as boolean;
        const parentId = noteResponse?.parentId as string;
        const isRestrictedPage = noteResponse?.isRestrictedPage;
        const noteType = noteResponse?.NoteType as string;
        //set items in local storage
        window.localStorage.setItem(`last_content_update_time-${editorKey}`, JSON.stringify(updatedAt));

        setNoteOwnerMail(noteUserEmail);
        setPublishStatus(approvalStatus);
        setApprovalStatus(approvalStatus);
        setGithubRawUrl(noteResponse.githubRawUrl);
        setIsPublish(isPublished);
        setEditorTitle(title);
        setTitleIcon(icon);
        setIsPublicNote(is_publicNote);
        setParentId(parentId);
        setIsRestrictedPage(isRestrictedPage as boolean);
        setNoteType(noteType);

        // Get user info first to check access for all notes (including those without content)
        const userString = window.localStorage.getItem("auth_user");
        const user = userString ? JSON.parse(userString) : null;
        const email = user?.email;
        const userId = user?.id;

        if (noteResponse && noteResponse?.sharedWith) {
          const sharedEntry = noteResponse.sharedWith.find(
            (entry: { email: string; access: string }) => entry.email === email,
          );
          if (sharedEntry) setIsSharedNote(true);
        }

        // Check if user has write access to this note (regardless of content)
        const hasWriteAccess = checkUserWriteAccess(noteResponse, userId, email);

        if (!hasWriteAccess) {
          setReadOnly(true);
          window.localStorage.setItem(`readOnly-${editorKey}`, "true");
        } else {
          setReadOnly(false);
          window.localStorage.setItem(`readOnly-${editorKey}`, "false");
        }

        // Check if response content exists
        if (!noteResponse.content) {
          // Handle access denied response
          if (noteResponse.error === "NOT_AUTHORIZED") {
            setAccessError({
              message: noteResponse.message || "You don't have access to this note",
              status: 403,
              error: noteResponse.error,
              noteId: noteResponse.noteId,
              noteTitle: noteResponse.noteTitle,
            });
            return;
          }

          setInitialContent(defaultEditorContent);
          return;
        }

        const contentData = noteResponse.content;
        const parsedContent = typeof contentData === "string" ? JSON.parse(contentData) : contentData;
        const { online_content, online_content_time } = parsedContent;

        window.localStorage.setItem(`novel-content-${editorKey}`, JSON.stringify(online_content));
        setInitialContent(online_content ?? defaultEditorContent);

        // set the editor content in useRef
        prevContentRef.current = online_content;

        // if (
        //   offline_content_time &&
        //   online_content_time &&
        //   moment(offline_content_time).isBefore(moment(online_content_time))
        // ) {
        //   if (online_content) {
        //     setInitialContent(online_content);
        //     // Update localStorage with newer online content
        //     window.localStorage.setItem(`novel-content-${editorKey}`, JSON.stringify(online_content));
        //     window.localStorage.setItem(`offline_content_time-${editorKey}`, JSON.stringify(new Date()));
        //   } else {
        //     setInitialContent(defaultEditorContent);
        //   }
        // } else {
        //   if (offline_content) {
        //     setInitialContent(offline_content);
        //   } else if (online_content) {
        //     setInitialContent(online_content);
        //     // Store online content if we don't have offline content
        //     window.localStorage.setItem(`novel-content-${editorKey}`, JSON.stringify(online_content));
        //     window.localStorage.setItem(`offline_content_time-${editorKey}`, JSON.stringify(new Date()));
        //   } else {
        //     setInitialContent(defaultEditorContent);
        //   }
        // }
      })
      .catch((error) => {
        // Check if request was aborted
        if (abortController.signal.aborted) {
          return;
        }

        console.error("Error fetching or processing note:", error);
        window.localStorage.setItem(`last-api-check-${editorKey}`, JSON.stringify(Date.now()));

        // Handle network or other errors
        setGenericError({
          status: 0,
          message: "Network error. Please check your connection and try again.",
          noteId: editorKey,
        });
      })
      .finally(() => {
        // Check if request was aborted
        if (!abortController.signal.aborted) {
          isFetchingRef.current = false;
          setTimeout(() => setIsLoading(false), 300);
        }
      });
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const debouncedUpdatesOnline = useDebouncedCallback(async (editor: any) => {

    if(!socketConnected){ // it helps to prevent the content loss when socket not active 
      return ;
    }

    const json = editor.getJSON();

    // ✅ Do not run if not leader or not a publicNote for checking socket
    if (isPublicNote && !isLeaderRef.current) return;
    // Check if the content has changed
    if (isPublicNote && !isLeaderRef.current && JSON.stringify(json) === JSON.stringify(prevContentRef.current)) {
      isDirtyRef.current = false;
      return; // No changes, skip API call
    }

    if (!isPublicNote && JSON.stringify(json) === JSON.stringify(prevContentRef.current)) {
      isDirtyRef.current = false;
      return;
    }
    // if (!isPublicNote && !isLeaderRef.current) return;

    // Update the reference to current content
    isDirtyRef.current = true;
    const pageName = `docs/notes/${editorKey}`;

    try {
      const response = await postWithAuth(
        "/api/uploadContent",
        {
          online_content: json,
          online_content_time: new Date(),
        },
        {
          headers: {
            "x-vercel-pagename": pageName,
          },
        },
      );

      // Check if response is an error
      if ("isError" in response && response.isError) {
        console.error("Error saving content online:", response.message);
        setSaveStatus("Save Failed");
        return;
      }
      const uploadContentResponse = response as NoteResponse;
      const updatedAt = uploadContentResponse?.updatedAt;

      setPublishStatus("Publish");
      isDirtyRef.current = false;
      setIsContentSynced(true);

      window.localStorage.setItem(`html-content-${editorKey}`, highlightCodeblocks(editor.getHTML()));
      window.localStorage.setItem(`novel-content-${editorKey}`, JSON.stringify(json));
      window.localStorage.setItem(`markdown-${editorKey}`, editor.storage.markdown.getMarkdown());
      window.localStorage.setItem(`offline_content_time-${editorKey}`, JSON.stringify(new Date()));
      window.localStorage.setItem(`last_content_update_time-${editorKey}`, JSON.stringify(updatedAt));

      setSaveStatus("Saved Online");
      prevContentRef.current = json;

      let pendingTitle: string | undefined;
      let pendingTitleParentId: string | null = null;
      let titleIcon: string | null = null;
      const pendingTitleObj = localStorage.getItem(`pending-title-${editorKey}`);

      if (pendingTitleObj) {
        // const pendingTitleObj = localStorage.getItem(`pending-title-${editorKey}`)
        console.log("peding title", pendingTitleObj);
        if (pendingTitleObj) {
          try {
            const parsedObj = JSON.parse(pendingTitleObj) as PendingTitle;
            pendingTitle = parsedObj.newTitle;
            pendingTitleParentId = parsedObj.parentId;
            titleIcon = parsedObj.titleIcon;
          } catch (err) {
            console.error("Error in fetching new Title name", err);
          }
        }
        console.log("🔁 Performing pending title update:", pendingTitleObj);
        try {
          await updateNote(editorKey, pendingTitle as string, pendingTitleParentId, titleIcon);
          isTitleDirtyRef.current = false;
          localStorage.removeItem(`pending-title-${editorKey}`);
          delete pendingTitleMap.current[editorKey]; // ✅ Clear after successful update
        } catch (err) {
          toast.error("Error in updating name", err);
          console.error("❌ Failed to update title:", err);
        }
      }
    } catch (error) {
      console.error("Network error saving content online:", error);
      setSaveStatus("Save Failed");
    }
  }, 10000);

  useEffect(() => {
    const pendingTitle = localStorage.getItem(`pending-title-${editorKey}`);
    if (pendingTitle) {
      pendingTitleMap.current[editorKey] = pendingTitle;
      isTitleDirtyRef.current = true;
    }
  }, [editorKey]);

  useEffect(() => {
    isLeaderRef.current = isLeader;
  }, [isLeader]);

  useEffect(() => {
    console.log("Leader ", isLeader);
    console.log("888");

    if (!editorInstance || !isLeader) return;
    const handleUpdate = () => {
      debouncedUpdatesOnline(editorInstance); // 👈 Only leader will trigger
    };
    editorInstance.on("update", handleUpdate);

    return () => {
      editorInstance.off("update", handleUpdate);
    };
  }, [editorInstance, isLeader, debouncedUpdatesOnline]);

  useEffect(() => {
    // Skip invalid editorKey values to prevent unnecessary API calls
    if (!editorKey || editorKey === "notes" || editorKey === "undefined") {
      setInitialContent(defaultEditorContent);
      setTimeout(() => setIsLoading(false), 300);
      return;
    }

    // ✅ EARLY RETURN for temp optimistic notes
    const optimisticIds = JSON.parse(localStorage.getItem("optimistic-note-ids") || "[]");

    if (optimisticIds.includes(editorKey)) {
      console.log("📌 Skipping API call: Optimistic note still pending");

      try {
        const local = window.localStorage.getItem(`novel-content-${editorKey}`);
        if (local) {
          const parsed = JSON.parse(local);
          setInitialContent(parsed);
          setReadOnly(false);
          prevContentRef.current = parsed;
        } else {
          setInitialContent(defaultEditorContent);
        }
      } catch (err) {
        console.error("Failed to load optimistic content", err);
        setInitialContent(defaultEditorContent);
      }

      setIsLoading(false);
      return;
    }

    isDirtyRef.current = false;

    // Cancel any previous request
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    // Create new abort controller
    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    // Prevent multiple simultaneous calls
    if (isFetchingRef.current) {
      return;
    }
    setIsLoading(true);
    setAccessError(null);
    setNotFoundError(null);
    setGenericError(null);

    let offline_content = null;
    try {
      const raw = window.localStorage.getItem(`novel-content-${editorKey}`);
      if (raw && raw !== "undefined" && raw !== "null") {
        offline_content = JSON.parse(raw);
        prevContentRef.current = offline_content;
      }
    } catch (e) {
      console.error("Invalid JSON in localStorage for", editorKey, e);
      offline_content = null;
    }
    const offline_content_time = JSON.parse(window.localStorage.getItem(`offline_content_time-${editorKey}`) || "null");
    const last_api_check = JSON.parse(window.localStorage.getItem(`last-api-check-${editorKey}`) || "null");
    const cached_404 = window.localStorage.getItem(`404-error-${editorKey}`);
    const CACHE_DURATION = 1 * 1000; // decreased to 1 seconds
    let lastUpdateTimeOfflineRaw = window.localStorage.getItem(`last_content_update_time-${editorKey}`);
    if (!lastUpdateTimeOfflineRaw || lastUpdateTimeOfflineRaw === "undefined" || lastUpdateTimeOfflineRaw === "null") {
      lastUpdateTimeOfflineRaw = null;
    }
    const lastUpadteTimeOffline = lastUpdateTimeOfflineRaw ? JSON.parse(lastUpdateTimeOfflineRaw) : null;
    
    //check for content in local storage and getALLContent
    if (!offline_content || offline_content === undefined) {
      console.log("Calling till github");
      getAllContent(editorKey, abortController);
      return;
    }

    //call the api if the content is  present locally for getting last updated time of content
    getWithAuth<NoteResponse>(`/api/getNote/${editorKey}`, {
      headers: {
        "include-content": "false",
        "content-path": "",
      },
    })
      .then((response) => {
        // Check if response is an error
        if ("isError" in response && response.isError) {
          if (response.status === 404) {
            // Cache the 404 error to prevent future API calls
            window.localStorage.setItem(`404-error-${editorKey}`, "true");
            window.localStorage.removeItem(`readOnly-${editorKey}`); // Clear cached access state
            setNotFoundError({
              noteId: editorKey,
              message: response.message || "Note not found",
            });
          } else if (response.status === 403) {
            window.localStorage.removeItem(`readOnly-${editorKey}`); // Clear cached access state
            setAccessError({
              message: response.message || "Access denied",
              status: 403,
              error: "NOT_AUTHORIZED",
              noteId: editorKey,
              noteTitle: undefined,
            });
          } else {
            // Handle other errors (500, network errors, etc.)
            window.localStorage.removeItem(`readOnly-${editorKey}`); // Clear cached access state
            setGenericError({
              status: response.status || 500,
              message: response.message || "An error occurred",
              noteId: editorKey,
            });
          }
        }

        const noteResponseForTime = response as NoteResponse;
        const lastUpdateTimeOnline = noteResponseForTime?.updatedAt;
        const commitSha = noteResponseForTime?.commitsha as string;
        const commitPath = noteResponseForTime.commitPath as string;

        // Empty the invites for this note
        setInvites([]);

        if (lastUpadteTimeOffline < lastUpdateTimeOnline) {
          console.log("In Calling only for mongoDb time");
          getAllContent(editorKey, abortController, commitSha, commitPath);
          return;
        }
        console.log("resposne", response);
        console.log("Fetching content from Local");
        setInitialContent(offline_content);

        // Type guard to ensure we have a valid NoteResponse
        const noteResponse = response as NoteResponse;
        const approvalStatus = noteResponse?.approvalStatus;
        const isPublished = noteResponse?.isPublish;
        const noteUserEmail = noteResponse?.userEmail as string;
        const title = noteResponse?.title;
        const icon = noteResponse?.icon as string;
        const is_publicNote = noteResponse?.isPublicNote as boolean;
        const parentId = noteResponse?.parentId as string;
        const isRestrictedPage = noteResponse?.isRestrictedPage;
        const noteType = noteResponse?.NoteType as string;

        setNoteOwnerMail(noteUserEmail);
        setPublishStatus(approvalStatus);
        setApprovalStatus(approvalStatus);
        setGithubRawUrl(noteResponse.githubRawUrl);
        setIsPublish(isPublished);
        setEditorTitle(title);
        setTitleIcon(icon);
        setIsPublicNote(is_publicNote);
        setParentId(parentId);
        setIsRestrictedPage(isRestrictedPage as boolean);
        setNoteType(noteType);

        // Get user info first to check access for all notes (including those without content)
        const userString = window.localStorage.getItem("auth_user");
        const user = userString ? JSON.parse(userString) : null;
        const email = user?.email;
        const userId = user?.id;

        if (noteResponse && noteResponse?.sharedWith) {
          const sharedEntry = noteResponse.sharedWith.find(
            (entry: { email: string; access: string }) => entry.email === email,
          );
          if (sharedEntry) setIsSharedNote(true);
        }

        // Check if user has write access to this note (regardless of content)
        const hasWriteAccess = checkUserWriteAccess(noteResponse, userId, email);

        if (!hasWriteAccess) {
          setReadOnly(true);
          window.localStorage.setItem(`readOnly-${editorKey}`, "true");
        } else {
          setReadOnly(false);
          window.localStorage.setItem(`readOnly-${editorKey}`, "false");
        }

        // set the editor content in useRef
        if (prevEditorKey.current != editorKey){
          prevContentRef.current = offline_content;
        }


        prevEditorKey.current = editorKey;

        // Check if response content exists
        // if (!noteResponse.content) {
        //   // Handle access denied response
        //   if (noteResponse.error === "NOT_AUTHORIZED") {
        //     setAccessError({
        //       message: noteResponse.message || "You don't have access to this note",
        //       status: 403,
        //       error: noteResponse.error,
        //       noteId: noteResponse.noteId,
        //       noteTitle: noteResponse.noteTitle,
        //     });
        //     return;
        //   }
        // }

        setIsLoading(false);
        return;
      })
      .catch((error) => {
        setIsLoading(false);
        console.error("Error in fetching Last Upadted Online time ", error);
      });

    // // If we have a cached 404 error, show it immediately
    // if (cached_404 && last_api_check && Date.now() - last_api_check < CACHE_DURATION) {
    //   window.localStorage.removeItem(`readOnly-${editorKey}`); // Clear cached access state
    //   setNotFoundError({
    //     noteId: editorKey,
    //     message: "The note you're looking for doesn't exist or may have been deleted.",
    //   });
    //   setIsLoading(false);

    //   return;
    // }

    // If we have offline content and it's been less than 30 seconds since last API check
    // if (offline_content && last_api_check && Date.now() - last_api_check < CACHE_DURATION) {
    //   setInitialContent(offline_content);

    //   // Check cached readOnly state - if not available, we need to fetch to determine access

    //   const cachedReadOnly = window.localStorage.getItem(`readOnly-${editorKey}`);
    //   if (cachedReadOnly !== null) {
    //     setReadOnly(cachedReadOnly === "true");
    //     setIsLoading(false);
    //     return;
    //   }
    //   // If no cached readOnly state, continue to API call to determine access
    // }
    // // Set fetching flag
    // isFetchingRef.current = true;

    // Use getWithAuth for authenticated request

    // Cleanup function
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      isFetchingRef.current = false;
      // Clear cached readOnly state when editorKey changes to prevent stale cache
      window.localStorage.removeItem(`readOnly-${editorKey}`);
    };
  }, [editorKey, updateNote]);

  // Effect to handle share modal
  useEffect(() => {
    if (shareNoteId) {
      setShowModal(true);
    }
  }, [shareNoteId]);

  useEffect(() => {
    const pendingTitleObj = localStorage.getItem(`pending-title-${editorKey}`);
    if (pendingTitleObj) {
      try {
        const parsed = JSON.parse(pendingTitleObj);
        setPendingTitle(parsed.newTitle || "");
      } catch {
        setPendingTitle("");
      }
    } else {
      setPendingTitle("");
    }
  }, [editorKey]);

  useEffect(() => {
    setShowModal(false);
  }, []);

  // Update editor's editable state when readOnly changes
  useEffect(() => {
    if (editorRef.current) {
      editorRef.current.setEditable(!readOnly);
    }
  }, [readOnly]);

  // If there's a not found error, show the not found page
  if (notFoundError) {
    return <NotFoundPage noteId={notFoundError.noteId} message={notFoundError.message} />;
  }

  // If there's a generic error, show the error page
  if (genericError) {
    return (
      <ErrorPage
        errorCode={genericError.status}
        message={genericError.message}
        errorId={genericError.noteId}
        showRetry={true}
        onRetry={() => {
          setGenericError(null);
          window.location.reload();
        }}
      />
    );
  }

  // If there's an access error, show the no access message
  if (accessError) {
    return (
      <NoAccessMessage noteId={accessError.noteId} noteTitle={accessError.noteTitle} message={accessError.message} />
    );
  }

  if (!initialContent) {
    return (
      <div className="relative w-full p-12 pt-0">
        {isLoading && (
          <div className="min-h-[500px] w-full  bg-background dark:bg-background  sm:rounded-lg p-5">
            <div className="flex items-center gap-2 mb-4">
              <div className="relative w-4 h-4">
                <div className="absolute inset-0 border-2 border-gray-400 dark:border-gray-500 border-t-transparent rounded-full animate-spin" />
              </div>
              <span className="text-sm font-medium text-gray-600 dark:text-gray-300">Loading content...</span>
            </div>

            <div className="space-y-3">
              <div className="h-7 w-3/4 rounded animate-pulse bg-[rgb(225,225,224)] dark:bg-[rgb(45,45,45)]" />
              <div className="h-4 w-full rounded animate-pulse bg-[rgb(225,225,224)] dark:bg-[rgb(45,45,45)]" />
              <div className="h-4 w-full rounded animate-pulse bg-[rgb(225,225,224)] dark:bg-[rgb(45,45,45)]" />
              <div className="h-4 w-2/3 rounded animate-pulse bg-[rgb(225,225,224)] dark:bg-[rgb(45,45,45)]" />
              <div className="h-24 w-full rounded animate-pulse mt-6 bg-[rgb(225,225,224)] dark:bg-[rgb(45,45,45)]" />
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative w-full p-12 pt-0 sm:p-0 ">
      <div className=" fixed z-20  bg-background dark:bg-background  -mt-2 p-4 w-full" style={{ top: "56px" }}>
        <div className="flex justify-start gap-2  p-4 pt-0 max-w-screen-lg">
          {isPublish ? (
            <>
              {approvalStatus === "accepted" && (
                <>
                  <button
                    type="button"
                    className="px-3 py-1 text-sm bg-accent rounded-lg text-muted-foreground hover:text-gray-700 dark:hover:text-gray-100 font-semibold"
                    onClick={(e) => {
                      e.stopPropagation();
                      // navigator.clipboard.writeText(githubRawUrl);
                      navigator.clipboard.writeText(window.location.href);
                      toast.success("Link copied to clipboard!");
                    }}
                  >
                    Copy Link
                  </button>
                  <button
                    type="button"
                    className="px-3 py-1 text-sm bg-accent rounded-lg  text-red-500 text-muted-foreground hover:text-gray-700 dark:hover:text-gray-100 font-semibold"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmDeleteId(editorKey as string);
                      // setConfirmDeleteTitle(Data.title as string);
                      // DeleteNote(editorKey);
                    }}
                  >
                    Delete
                  </button>
                </>
              )}

              {approvalStatus === "rejected" && (
                <div className="px-3 py-1 text-sm bg-accent rounded-lg text-red-500 font-semibold">Rejected</div>
              )}
              <div className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-[#5F5E5B] dark:text-[#9B9B9B]">
                {readOnly ? (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Read Only</span>
                  </>
                ) : (
                  <span>{saveStatus}</span>
                )}
              </div>
              {approvalStatus === "pending" && (
                <>
                  <div
                    className=" pl-2 pr-2 rounded-lg px-2 py-1 text-sm text-muted-foregroun txt-btn dark:text-white  n hover:bg-[rgb(248,248,247)] dark:hover:bg-[rgb(39,39,42)] 
 transition-colors "
                  >
                    <button
                      type="button"
                      className=" text-gray-500  font-semibold rounded-sm txt-btn dark:text-white "
                      onClick={(e) => {
                        e.stopPropagation();
                        handleApproval(editorKey, true);
                      }}
                      disabled={approvalLoading}
                    >
                      {approvalLoading && approvalDirection === "approve" ? "Approving..." : "Approve"}
                    </button>
                  </div>

                  <div className="pl-2 pr-2 rounded-lg px-2 py-1 text-sm text-muted-foregroun txt-btn dark:text-white  d">
                    <button
                      type="button"
                      className=" text-gray-500  font-semibold rounded-sm txt-btn dark:text-white "
                      onClick={(e) => {
                        e.stopPropagation();
                        handleApproval(editorKey, false);
                      }}
                      disabled={approvalLoading}
                    >
                      {approvalLoading && approvalDirection === "reject" ? "Rejecting..." : "Reject"}
                    </button>
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              <div className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-[#5F5E5B] dark:text-[#9B9B9B]">
                {readOnly ? (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Read Only</span>
                  </>
                ) : (
                  <span>{saveStatus}</span>
                )}
              </div>
              {readOnly && !isPublicNote && (
                <div
                  className=" pl-2 pr-2 rounded-lg px-2 py-1 text-sm text-muted-foregroun txt-btn dark:text-white hover:bg-[rgb(248,248,247)] transition-colors  hover:bg-[rgb(248,248,247)] transition-colors  dark:hover:bg-[rgb(39,39,42)] 
 transition-colors"
                >
                  <button
                    type="button"
                    className="text-gray-500  font-semibold rounded-sm txt-btn dark:text-white "
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowRemoveModal(true);
                      setRemovingNoteId(editorKey);
                    }}
                  >
                    Remove
                  </button>
                </div>
              )}
              {!readOnly && !isPublicNote && (
                <div
                  className=" pl-2 pr-2 rounded-lg px-2 py-1 text-sm text-muted-foregroun txt-btn dark:text-white hover:bg-[rgb(248,248,247)] dark:hover:bg-[rgb(39,39,42)] 
 transition-colors  hover:bg-[rgb(248,248,247)] dark:hover:bg-[rgb(39,39,42)] 
 transition-colors"
                >
                  <button
                    type="button"
                    className="text-gray-500  font-semibold rounded-sm txt-btn dark:text-white "
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowModal(true);
                    }}
                  >
                    Share
                  </button>
                </div>
              )}
              {!readOnly && !isPublicNote && (
                <div
                  className=" pl-2 pr-2 rounded-lg px-2 py-1 text-sm text-muted-foregroun txt-btn dark:text-white   hover:bg-[rgb(248,248,247)] dark:hover:bg-[rgb(39,39,42)] 
 transition-colors "
                >
                  <button
                    disabled={publishStatus !== "Publish" || publishLoading}
                    type="button"
                    className={`text-gray-500  font-semibold rounded-sm txt-btn dark:text-white  ${publishStatus !== "Publish" || publishLoading ? "cursor-not-allowed" : "cursor-pointer"
                      }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePublish(editorKey, setPublishStatus);
                    }}
                  >
                    {publishLoading ? "Publishing..." : publishStatus}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <div className="gap-4 px-12 py-6 pb-0 pt-12 pl-16 bg-white text-gray-900 dark: bg-background dark:bg-background  dark:text-gray-100 flex items-center ">
        <div className="h-28 pt-1 text-gray-500 dark:text-gray-400 flex items-center justify-center">
          {titleIcon === "" ? (
            <FileText className="h-20 w-20 text-[4rem]" />
          ) : (
            <div
              className="h-20 w-20 flex items-center justify-center text-[4rem] text-gray-500 dark:text-gray-400"
              style={{ opacity: 0.6 }}
              onClick={() => setEditing(true)}
            >
              {selectedNoteId === editorKey && activeEmoji !== "" ? activeEmoji : titleIcon}
            </div>
          )}
        </div>
        <p
          className={`text-4xl font-semibold leading-tight tracking-tight break-words w-full outline-none transition-colors
                    ${editing && !readOnly ? "text-black dark:text-white" : ""}`}
          style={!editing ? { color: "rgb(225 225 224)" } : {}}
          ref={inputRef}
          contentEditable={!readOnly && editing}
          suppressContentEditableWarning
          onClick={() => setEditing(true)}
          onBlur={async (e) => {
            const newTitle = e.currentTarget.innerText.trim();
            if (newTitle !== editorTitle && editorKey) {
              console.log("💬 Title update deferred:", newTitle);
              // ✅ Mark title as dirty
              isTitleDirtyRef.current = true;
              console.log("Is titleDirty", isTitleDirtyRef.current);
              console.log("ParentId...", parentId);
              pendingTitleMap.current[editorKey] = newTitle;
              console.log("PendingTitle Map", pendingTitleMap);
              localStorage.setItem(`pending-title-${editorKey}`, JSON.stringify({ newTitle, parentId, titleIcon }));
              // Not an optimistic note, update immediately
              const optimisticIds = JSON.parse(localStorage.getItem("optimistic-note-ids") || "[]");
              if (!optimisticIds.includes(editorKey)) {
                try {
                  await updateNote(editorKey, newTitle, parentId, titleIcon);
                  isTitleDirtyRef.current = false;
                  const rootNodesRaw = localStorage.getItem("rootNodes");
                  if (rootNodesRaw) {
                    const rootNodes = JSON.parse(rootNodesRaw);
                    const updatedRootNodes = updateTitleDeep(rootNodes, editorKey, newTitle);
                    setNotes(updatedRootNodes);
                    localStorage.setItem("rootNodes", JSON.stringify(updatedRootNodes));
  
                    updateNodeInCache(editorKey, newTitle, titleIcon || "");
                  }
                } catch (err) {
                  toast.error("Error updating title",err);
                }
              }
              else{
                console.log("💬 Title update deferred:", newTitle);
                // ✅ Mark title as dirty
                isTitleDirtyRef.current = true;
                console.log("Is titleDirty", isTitleDirtyRef.current);
                console.log("ParentId...", parentId);
                pendingTitleMap.current[editorKey] = newTitle;
                console.log("PendingTitle Map", pendingTitleMap);
                localStorage.setItem(`pending-title-${editorKey}`, JSON.stringify({newTitle , parentId, titleIcon}));
                //Update localStorage to reflect immediately in sidebar
                try {
                  const rootNodesRaw = localStorage.getItem("rootNodes");
                  if (rootNodesRaw) {
                    const rootNodes = JSON.parse(rootNodesRaw);
                    const updatedRootNodes = updateTitleDeep(rootNodes, editorKey, newTitle);
                    setNotes(updatedRootNodes);
                    localStorage.setItem("rootNodes", JSON.stringify(updatedRootNodes));
  
                    updateNodeInCache(editorKey, newTitle, titleIcon || "");
                  }
                } catch (err) {
                  console.error("Failed to update localStorage title on blur:", err);
                  toast.error("Error in updating name ");
                }
              }
            }
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              (e.currentTarget as HTMLElement).blur(); // trigger onBlur
            }
          }}
        >
          {pendingTitle ? pendingTitle :
            selectedNoteId === editorKey && activeTitle !== "" ? activeTitle : editorTitle}
        </p>
      </div>

      <div className="flex-1 w-full pt-2">
        <EditorRoot>
          <EditorContent
            key={`editor-${editorKey}`}
            // contenteditable={!readOnly}
            initialContent={initialContent}
            extensions={extensions}
            onCreate={({ editor }) => {
              editorRef.current = editor;
              editor.setEditable(!readOnly);
              setEditorInstance(editor);
            }}
            className="w-full h-full  bg-background dark:bg-background  p-4"
            editorProps={{
              handleDOMEvents: {
                keydown: (_view, event) => handleCommandNavigation(event),
              },
              handlePaste: (view, event) => handleImagePaste(view, event, uploadFn),
              handleDrop: (view, event, _slice, moved) => handleImageDrop(view, event, moved, uploadFn),
              attributes: {
                class:
                  "prose prose-lg dark:prose-invert prose-headings:font-title font-default focus:outline-none max-w-full ",
              },
            }}
            onUpdate={({ editor }) => {
              if (!readOnly) {
                debouncedUpdates(editor);
                debouncedUpdatesOnline(editor);
                setSaveStatus("Unsaved");
              }
            }}
            slotAfter={<ImageResizer />}
          >
            <EditorCommand className="z-50 h-auto max-h-[330px] overflow-y-auto rounded-md border border-muted  bg-background dark:bg-background  px-1 py-2 shadow-md transition-all">
              <EditorCommandEmpty className="px-2 text-muted-foreground">No results</EditorCommandEmpty>
              <EditorCommandList>
                {suggestionItems.map((item) => (
                  <EditorCommandItem
                    value={item.title}
                    onCommand={(val) => item.command?.(val)}
                    className="flex w-full items-center space-x-2 rounded-md px-2 py-1 text-left text-sm hover:bg-accent aria-selected:bg-accent"
                    key={item.title}
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-md border border-muted  bg-background dark:bg-background ">
                      {item.icon}
                    </div>
                    <div>
                      <p className="font-medium">{item.title}</p>
                      <p className="text-xs text-muted-foreground">{item.description}</p>
                    </div>
                  </EditorCommandItem>
                ))}
              </EditorCommandList>
            </EditorCommand>

            <GenerativeMenuSwitch open={openAI} onOpenChange={setOpenAI}>
              <Separator orientation="vertical" />
              <NodeSelector open={openNode} onOpenChange={setOpenNode} />
              <Separator orientation="vertical" />
              <LinkSelector open={openLink} onOpenChange={setOpenLink} />
              <Separator orientation="vertical" />
              <MathSelector />
              <Separator orientation="vertical" />
              <TextButtons />
              <Separator orientation="vertical" />
              <ColorSelector open={openColor} onOpenChange={setOpenColor} />
            </GenerativeMenuSwitch>
          </EditorContent>
        </EditorRoot>
        {editorRef.current && <TableToolbar editor={editorRef.current} />}
      </div>
      {modal}

      {/* Modal for share button */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center">
          <div className="relative bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-xl w-full max-w-md space-y-4">
            {/* Header */}
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-semibold text-gray-800 dark:text-white">Share Note</h2>
              <button
                type="button"
                onClick={() => {
                  onShareComplete?.();
                  setShowModal(false);
                  setNewEmail("");
                  setInvites([]);
                  setNewPermission("read");
                  clearShareNoteId();
                }}
                className="text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white text-lg font-bold"
                aria-label="Close"
              >
                <X />
              </button>
            </div>

            {/* Add email + permission row */}
            <div className="relative w-full flex items-center gap-1">
              {/* Input with extra padding on right for select */}
              <input
                type="email"
                required
                pattern="^[^@\s]+@[^@\s]+\.[^@\s]+$"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Enter email or username"
                className="flex-1 pl-2 h-10 pr-20 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-200 rounded-md"
              />

              {/* Select absolutely inside input */}
              <select
                value={newPermission}
                onChange={(e) => setNewPermission(e.target.value as "read" | "write")}
                className="absolute right-[70px] h-8 top-1/2 -translate-y-1/2   border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-300 text-sm rounded-md"
              >
                <option value="read">Read</option>
                <option value="write">Write</option>
              </select>

              {/* Add Button */}
              <button
                type="button"
                onClick={() => {
                  if (!newEmail.trim()) return;
                  const email = newEmail.trim();
                  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

                  if (!email) return;

                  if (!emailRegex.test(email)) {
                    alert("Please enter a valid email address.");
                    return;
                  }
                  setInvites([...invites, { email: newEmail.trim(), permission: newPermission }]);
                  setNewEmail("");
                  setNewPermission("read");
                }}
                className="h-10 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md"
              >
                Add
              </button>
            </div>

            {/* Shared With List */}
            {invites.length > 0 && (
              <div className="mt-4 space-y-2">
                <h3 className="text-md font-semibold text-gray-700 dark:text-gray-300">Shared With</h3>

                {/* Scrollable container for list */}
                <div className="max-h-32 overflow-y-auto space-y-2 custom-scroll p-1">
                  {invites.map((invite, index) => (
                    <div
                      key={invite?.email}
                      className="flex items-center bg-gray-100 dark:bg-gray-600 rounded-lg p-2 gap-2"
                    >
                      {/* Scrollable Email Box */}
                      <div className="flex-1 overflow-x-hidden whitespace-nowrap text-gray-900 dark:text-gray-200 font-medium text-sm custom-scroll px-1">
                        {invite.email}
                      </div>

                      {/* Permission label */}
                      <span className="text-sm text-gray-500 dark:text-gray-400 px-2 shrink-0">
                        {invite.permission === "write" ? "Read & Write" : "Read"}
                      </span>

                      {/* Remove Button */}
                      <button
                        type="button"
                        onClick={() => {
                          setInvites(invites.filter((_, i) => i !== index));
                        }}
                        className="shrink-0 pr-1"
                      >
                        <Trash2 className="h-4 w-4-" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* General Access */}
            {/* <div className="space-y-2">
                <label htmlFor="generalAccess" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                  General Access
                </label>
                <select
                  value={generalAccess}
                  onChange={(e) => setGeneralAccess(e.target.value)}
                  className="w-full p-2 rounded-md border dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                >
                  <option value="1">Restricted</option>
                  <option value="0">Private</option>
                  <option value="2">Anyone with Link</option>
                </select>
              </div> */}

            {/* Footer */}
            <div className="flex justify-between items-center pt-2">
              <button
                type="button"
                onClick={() => {
                  const noteIdToShare = shareNoteId || editorKey;
                  handleInvite(noteIdToShare, invites, generalAccess);
                  setInvites([]);
                  setShowModal(false);
                  onShareComplete?.();
                }}
                disabled={invites.length === 0}
                className={`px-4 py-2 rounded-md font-semibold text-white 
                    ${invites.length === 0 ? "bg-gray-600 cursor-not-allowed" : "bg-blue-600 hover:bg-blue-700"}`}
              >
                Share
              </button>
              <button
                type="button"
                className="text-sm text-blue-500"
                onClick={() => {
                  const noteIdToShare = shareNoteId || editorKey;
                  navigator.clipboard.writeText(`${process.env.DOMAIN}/notes/${noteIdToShare}`);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
              >
                {copied ? (
                  <span className="text-blue-500 font-medium dark:text-blue-500">Copied!</span>
                ) : (
                  <div className="flex p-1 items-center hover:underline">
                    <Paperclip className="h-4" />
                    <span>Copy link</span>
                  </div>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      {/*Deletion Modal */}
      {confirmDeleteId && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center">
          <div className="bg-white dark:bg-zinc-800 p-6 rounded-lg shadow-lg w-[400px] max-w-full">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Confirm Deletion</h2>
            <p className="text-sm text-gray-700 dark:text-gray-300 mb-6">Are you sure you want to delete the note ?</p>
            <div className="flex justify-end gap-3">
              <button
                className="px-4 py-2 text-sm bg-gray-200 dark:bg-zinc-700 text-gray-800 dark:text-white rounded"
                onClick={() => {
                  setConfirmDeleteId(null);
                }}
              >
                Cancel
              </button>
              <button
                className="px-4 py-2 text-sm bg-red-600 text-white rounded hover:bg-red-700"
                onClick={async () => {
                  if (confirmDeleteId) {
                    setIsDeleting(true); // ⬅️ Show full page loader
                    setConfirmDeleteId(null);
                    try {
                      await DeleteNote(confirmDeleteId);

                      // await in case it's async
                    } catch (err) {
                      console.error("Error deleting editor:", err);
                    } finally {
                      setIsDeleting(false); // ⬅️ Hide loader
                    }
                  }
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
      {isDeleting && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[9999]">
          <div className="flex items-center gap-2 text-white text-lg">
            <Loader2 className="w-6 h-6 animate-spin" />
            Deleting page...
          </div>
        </div>
      )}
      {showRemoveModal && (
        <RemoveFromShareModal
          isOpen={showRemoveModal}
          isProcessing={isProcessing}
          onCancel={() => setShowRemoveModal(false)}
          onConfirm={async () => {
            if (!removingNoteId) return;
            setIsProcessing(true);
            try {
              await removeSharedPage(removingNoteId);
              setShowRemoveModal(false);
            } catch (err) {
              console.error(err);
            } finally {
              setIsProcessing(false);
              setRemovingNoteId(null);
            }
          }}
        />
      )}
    </div>
  );
};

export default TailwindAdvancedEditor;
