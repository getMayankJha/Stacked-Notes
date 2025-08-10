// hooks/useCollaborativeEditor.ts
import { useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import { ySyncPlugin, yCursorPlugin, yUndoPlugin } from "y-prosemirror";
import { Editor } from "@tiptap/core";


interface Props {
  editor: Editor | null;
  editorKey: string; // same as your current note ID
  mode: boolean;
  onSetLeader: (isLeader: boolean) => void; 
  isRestrictedPage : boolean
  noteType: string
}

export function useCollaborativeEditor({ editor, editorKey, mode,onSetLeader,isRestrictedPage, noteType}: Props) {
    const userString = window.localStorage.getItem("auth_user");
    const user = userString ? JSON.parse(userString) : null;
    const email = user?.email;
    const userId = user?.id;
    const randomColor = `hsl(${Math.floor(Math.random() * 360)}, 100%, 70%)`;

    const leaderIdRef = useRef<number | null>(null);
    const [socketConnected, setSocketConnected] = useState(true);

   

  useEffect(() => {
    if (!editor || !editorKey) return;
    //check if the note is public or not , if not return 
    // if(!mode) return ;


    if(noteType !== "original") return ;

    const ydoc = new Y.Doc();
    // ✅ STEP 1: Apply offline backup if any
    const localBackup = localStorage.getItem(`novel-yjs-${editorKey}`);
    if (localBackup) {
      try {
        const update = JSON.parse(localBackup);
        if (update) {
          Y.applyUpdate(ydoc, new Uint8Array(update));
          console.log("✅ Applied offline backup to Y.Doc");
        }
      } catch (err) {
        console.error("Failed to apply local Yjs backup:", err);
      }
    }
    const provider = new WebsocketProvider(process.env.SOCKET_SERVER_URL as string , editorKey, ydoc);
    const yXmlFragment = ydoc.getXmlFragment("prosemirror");

    // const leaderElection = new LeaderElection(provider.awareness);
    // leaderRef.current = leaderElection;
     // Listen for connection events
     provider.on("status", (event: { status: string }) => {
      setSocketConnected(event.status === "connected");
    });

    const localClientID = ydoc.clientID;

  
    provider.awareness.setLocalStateField("user", {
        name: email, // Change to dynamic username if needed
        color: randomColor, // Unique color per user (can generate randomly or from user ID)
        isRestrictedPage: isRestrictedPage
      });

    editor.registerPlugin(ySyncPlugin(yXmlFragment));
    editor.registerPlugin(yCursorPlugin(provider.awareness));
    editor.registerPlugin(yUndoPlugin());

    // Save local backup on every Y.Doc update
    const saveBackup = (update: Uint8Array) => {
      localStorage.setItem(`novel-yjs-${editorKey}`, JSON.stringify(Array.from(update)));
    };
  
    ydoc.on("update", saveBackup);

    // Leader detection
    const checkLeadership = () => {
      
      const states = provider.awareness.getStates();

      // Filter out restricted users
      const eligibleClientIds = Array.from(states.entries())
        .filter(([_, state]) => !state?.user?.isRestricted) // 👈 Only non-restricted users
        .map(([clientId]) => clientId);
    
      // If there are no eligible users, no leader
      if (eligibleClientIds.length === 0) {
        onSetLeader(false);
        return;
      }      
      const newLeader = Math.min(...eligibleClientIds);
      onSetLeader(localClientID === newLeader);
      leaderIdRef.current = newLeader;
      // const onlineUsers = Array.from(provider.awareness.getStates().entries())
      //               .map(([_, state]) => state?.user?.name)
      //               .filter(Boolean);

    };

    // Listen for awareness updates to re-check leader
    provider.awareness.on("update", checkLeadership);
    // Initial check
    checkLeadership();


    return () => {
      provider.awareness.setLocalState(null);
      provider.disconnect();
      ydoc.destroy();
    };
  }, [editor, editorKey,onSetLeader]);

  return { socketConnected };
}
