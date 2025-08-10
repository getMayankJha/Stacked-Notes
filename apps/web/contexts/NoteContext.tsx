"use client";
import { type ReactNode, createContext, useContext, useState, useRef, useEffect} from "react";
import { useRouter } from "next/navigation";
import type { Node } from "@/hooks/use-fetchRootData";
import useNoteActions from "@/hooks/use-updateNode";
import useCachedNodes from "@/hooks/use-cachedNodes";
import type { CachedNodes } from "@/hooks/use-cachedNodes";
import { usePathname } from "next/navigation";



interface NoteContextType {
  notes: Node[];
  setNotes: React.Dispatch<React.SetStateAction<Node[]>>;
  updateNote: (id: string, title: string, parentId: string | null, icon: string | null) => Promise<Node[] | null>;
  deleteNote: (id: string) => Promise<Node[] | null>;
  moveNote: (id:string, isPublicNote: boolean, isRestrictedPage: boolean) => Promise<Node[] | null>;
  activeTitle: string;
  setActiveTitle: React.Dispatch<React.SetStateAction<string>>;
  activeEmoji: string;
  setActiveEmoji: React.Dispatch<React.SetStateAction<string>>;
  selectedNoteId: string | null;
  setSelectedNoteId: React.Dispatch<React.SetStateAction<string | null>>;
  isContentSynced: boolean;
  setIsContentSynced: React.Dispatch<React.SetStateAction<boolean>>;
  isDirtyRef: React.MutableRefObject<boolean>; 
  updatedNoteId: string | null;
  setUpdatedNoteId: React.Dispatch<React.SetStateAction<string | null>>
  cachedChildNodes: CachedNodes;
  setCachedChildNodes: React.Dispatch<React.SetStateAction<CachedNodes>>;
  updateNodeInCache: (id: string, title: string, icon: string) => void;
  isTitleDirtyRef: React.MutableRefObject<boolean>
  previousNoteIdRef: React.MutableRefObject<string | null>
  socketConnected: boolean
  setSocketConnected: React.Dispatch<React.SetStateAction<boolean>>;
  // syncNoteTitle: (id: string, title: string, icon?: string) => void;
}

const NoteContext = createContext<NoteContextType | undefined>(undefined);

export function NoteProvider({ children }: { children: ReactNode }) {
  const [notes, setNotes] = useState<Node[]>([]);
  const { UpdateNote, DeleteNote, MoveNote } = useNoteActions();
  const [activeTitle, setActiveTitle] = useState("");
  const [activeEmoji, setActiveEmoji] = useState("");
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const router = useRouter();
  const { cachedChildNodes, setCachedChildNodes, fetchAndCacheChildren, addChildToCache, updateNodeInCache } =
        useCachedNodes(notes);
  const [isContentSynced, setIsContentSynced] = useState(true);
  const isDirtyRef = useRef(false); // true = has unsaved changes
  const [updatedNoteId, setUpdatedNoteId] = useState<string | null>(null);
  const isTitleDirtyRef = useRef(false); // true = title updated
  const previousNoteIdRef = useRef<string | null>(null);
  const [socketConnected , setSocketConnected] = useState<boolean>(false);
  const pathname = usePathname();


  // useEffect(() => {
  //   // Match URLs like /notes/noteId
  //   const match = pathname.match(/^\/notes\/([^\/\?]+)/);
  //   if (match && match[1]) {
  //     const noteId = match[1];
  //     setSelectedNoteId(noteId);
  //   } else {
  //     setSelectedNoteId(null);
  //   }
  // }, [pathname]);

  useEffect(()=>{
     // Match URLs like /notes/noteId
     const match = pathname.match(/^\/notes\/([^\/\?]+)/);
     if (match && match[1]) {
       const noteId = match[1];
       previousNoteIdRef.current = noteId;
     } else {
      previousNoteIdRef.current = null;

     }
  },[])



  const updateNote = async (id: string, title: string, parentId: string | null, icon: string | null) => {
    const updated = await UpdateNote(id, title, parentId, icon);

    if (updated) {
      setNotes(updated);
      
      window.localStorage.setItem("rootNodes", JSON.stringify(updated));
      updateNodeInCache(id, title, icon || "");
      
      const updatedNote = updated?.find((n) => n.id === id);
      const updatedTitle = updatedNote?.title as string;
      const updatedIcon = updatedNote?.icon as string;
     
      setActiveEmoji(updatedIcon);
      setActiveTitle(updatedTitle);
      setUpdatedNoteId(id)


      return updated;
    }

    return null;
  };

  const removeNodeFromCache = (id: string) => {
    try {
      // Remove cached content for editorKey = id
      localStorage.removeItem(`html-content-${id}`);
      localStorage.removeItem(`novel-content-${id}`);
      localStorage.removeItem(`markdown-${id}`);
      localStorage.removeItem(`offline_content_time-${id}`);
      localStorage.removeItem(`last_content_update_time-${id}`);
    } catch (error) {
      console.error("Failed to remove node from cache:", error);
    }
  };

  const deleteNote = async (id: string) => {
    const updated = await DeleteNote(id);
    if (updated){
      window.localStorage.setItem("rootNodes", JSON.stringify(updated));
      removeNodeFromCache(id);
      setNotes(updated);
      //Relaod the page 
      router.push('/')
      return updated;
    } 
    return null;
  };

  const moveNote = async (id : string , isPublicNote : boolean , isRestrictedPage : boolean)=>{

    if(!id) return null;
    const updated = await MoveNote(id, !isPublicNote, isRestrictedPage);
    console.log("Updated", updated);

    if (updated){
      window.localStorage.setItem("rootNodes", JSON.stringify(updated));
      setNotes(updated);  
      router.push(`/notes/${id}`)      
      return updated;
    } 
    return null;
  }

  // Function to sync note title from sidebar to editor or vice versa
  // const syncNoteTitle = (id: string, title: string, icon?: string) => {
  //   // Update the notes array
  //   setNotes((prevNotes) =>
  //     prevNotes.map((note) => (note.id === id ? { ...note, title, icon: icon || note.icon } : note)),
  //   );

  //   // Update active title and emoji if this is the currently selected note
  //   if (selectedNoteId === id) {
  //     setActiveTitle(title);
  //     if (icon) {
  //       setActiveEmoji(icon);
  //     }
  //   }
  // };

  return (
    <NoteContext.Provider
      value={{
        notes,
        setNotes,
        updateNote,
        deleteNote,
        activeTitle,
        setActiveTitle,
        activeEmoji,
        setActiveEmoji,
        selectedNoteId,
        setSelectedNoteId,
        isContentSynced,
        setIsContentSynced,
        isDirtyRef, 
        moveNote,
        updatedNoteId,
        setUpdatedNoteId,
        cachedChildNodes,
        setCachedChildNodes,
        updateNodeInCache,
        isTitleDirtyRef,
        previousNoteIdRef,
        socketConnected,
        setSocketConnected
      }}
    >
      {children}
    </NoteContext.Provider>
  );
}

export function useNoteContext() {
  const context = useContext(NoteContext);
  if (!context) {
    throw new Error("useNoteContext must be used within a NoteProvider");
  }
  return context;
}
