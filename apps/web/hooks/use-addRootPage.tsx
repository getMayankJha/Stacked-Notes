// hooks/use-addRootPage.ts
import { getWithAuth, postWithAuth } from "@/lib/api-helpers";
import { defaultEditorContent } from "@/lib/content";
import { useState } from "react";
import { v4 as uuidv4 } from "uuid"; // for temp optimistic ID
import { ObjectId } from 'bson';
import { useAuth } from "@/hooks/use-auth";
import { toast } from "sonner";


export interface Node {
  id: string;
  noteId:string
  title: string;
  parentId: string | null;
  gitPath: string;
  commitSha: string;
  createdAt: string;
  updatedAt: string;
  content: string;
  icon?: string;
  children: { _id: string; title: string; icon?: string }[];
  isPublicNote: boolean;
  userEmail?: string;
  isPublish?: boolean
  isRestrictedPage?: boolean
}

interface CreateNoteResponse {
  id: string;
  noteId:string
  title: string;
  parentId: string | null;
  contentPath: string;
  commitSha: string;
  children: Array<{ _id: string; title: string; icon: string }>;
  content: string;
  [key: string]: unknown;
  isPublicNote: boolean;
}

export default function useAddRootPage() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { user } = useAuth();


  let newPageID = "";
  let newPageTitle = "";

  const addRootPage = async (
    title: string,
    parentId: string | null = null,
    isRestrictedPage:boolean,
    icon: string | null = null,
    isPublicNote: boolean,
  ): Promise<{ data: Node[] | null; newPageID: string; tempId:string; error: string | null }> => {
    // setIsLoading(true);
    console.log("444");
    setError(null);

    // Step 1: Optimistically create a new page
    const newObjId = new ObjectId();
    const tempId = `${newObjId}`; // temporary ID
    const optimisticNode: Node = {
      id: tempId,
      noteId:tempId,
      title,
      parentId,
      gitPath: "",
      commitSha: "",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      content: "",
      icon: "",
      children: [],
      isPublicNote,
      userEmail: user?.email,
      isPublish: false,
      isRestrictedPage
    };
      // Update localStorage immediately
      const localRootNodes = JSON.parse(localStorage.getItem("rootNodes") || "[]") as Node[];
      const updatedRootNodes = [...localRootNodes, optimisticNode];

    localStorage.setItem("rootNodes", JSON.stringify(updatedRootNodes));
    localStorage.setItem(`novel-content-${tempId}`, JSON.stringify(defaultEditorContent));

    // Save in a list of optimistic note IDs
    const optimisticIds = JSON.parse(localStorage.getItem("optimistic-note-ids") || "[]");
    localStorage.setItem("optimistic-note-ids", JSON.stringify([...optimisticIds, tempId]));

    console.log("555");
    console.log('Optimistic Node ', optimisticNode);
    // return { newPageID, addRootPage, isLoading, error };

    ( async ()=> {
    try {
      // Use postWithAuth to include authentication headers
      const responseObject = await postWithAuth<CreateNoteResponse>("/api/createNote", {
        title,
        parentId,
        isRestrictedPage,
        icon,
        isPublicNote,
        noteId:tempId,   
      });

      // Check if the response is an error
      if ("error" in responseObject) {
        console.error("Error creating note:", responseObject.error);
        return { data: null, newPageID: "", error: "Failed to create note" };
      }

      console.log("IIFE FUNCTION RESPONSE", responseObject);

      // Now TypeScript knows responseObject is CreateNoteResponse
      const successResponse = responseObject as CreateNoteResponse;
      newPageID = successResponse.id;
      newPageTitle = successResponse.title;
      const contentData = successResponse.content;

      const parsedContent = typeof contentData === "string" ? JSON.parse(contentData) : contentData;

      const localRootNodes = JSON.parse(localStorage.getItem("rootNodes") || "[]") as Node[];
      const updatedRootNodes =localRootNodes.map((node) =>
        node.id === tempId ? {  ...node,
          id: successResponse.id,
          noteId: successResponse.noteId || successResponse.id,
          title: successResponse.title,
          parentId: successResponse.parentId,
          gitPath: successResponse.contentPath,
          commitSha: successResponse.commitSha,
          createdAt: successResponse.createdAt,
          updatedAt: successResponse.updatedAt,
          content: JSON.stringify(parsedContent),
          icon: successResponse.icon || "",
          children: successResponse.children || [],
          isPublicNote: successResponse.isPublicNote,
          isRestrictedPage: successResponse.isRestrictedPage,
          userEmail: successResponse.userEmail } : node
      );

      window.localStorage.setItem(`novel-content-${tempId}`, JSON.stringify(parsedContent));
      window.localStorage.setItem("rootNodes", JSON.stringify(updatedRootNodes));
      // window.localStorage.setItem(`novel-content-${newPageID}` , JSON.stringify(contentData));

      const optimisticIds = JSON.parse(localStorage.getItem("optimistic-note-ids") || "[]");
      const filteredIds = optimisticIds.filter((id) => id !== tempId);
      localStorage.setItem("optimistic-note-ids", JSON.stringify(filteredIds));

      console.log("Content Data , UpdatedContent",contentData, updatedRootNodes);
      // localStorage.removeItem(`novel-content-${tempId}`);


      // try {
      //   const pageName = `docs/notes/${newPageID}`;

      //   // Also use postWithAuth for this request
      //   await postWithAuth(
      //     "/api/uploadContent",
      //     {
      //       online_content: defaultEditorContent,
      //       online_content_time: new Date(),
      //     },
      //     {
      //       headers: {
      //         "x-vercel-pagename": pageName,
      //       },
      //     },
      //   );
      // } catch (err) {
      //   console.error("Failed to save default content:", err);
      // }

      // Re-fetch root nodes after adding
      // const data = await getWithAuth<Node[]>("/api/getNoteParent");

      // // Check if the response is an error
      // if ("error" in data) {
      //   console.error("Error fetching updated notes:", data.error);
      //   return { data: null, newPageID, error: "Failed to fetch updated notes" };
      // }

      return { data: updatedRootNodes as Node[], newPageID, error: null };
    } catch (err) {
      toast.error("Error in making page ", err);
      console.error("Error creating note:", err);

      // Set the error message
      if (err instanceof Error) {
        setError(err.message || "Failed to create note");
      } else {
        setError("An unknown error occurred");
      }

      return { data: null, newPageID: "", error: err instanceof Error ? err.message : "An unknown error occurred" };
    } finally {
      setIsLoading(false);
    }
    })()

    // Return immediately with optimistic state
    return {
      data: updatedRootNodes,
      newPageID: tempId,
      tempId,
      error: null,
    };
  };

  return { newPageID, addRootPage, isLoading, error };
}
