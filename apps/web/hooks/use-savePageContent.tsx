// import { useState } from "react";
// import { useDebouncedCallback } from "use-debounce";

// interface useSavePageContentProps {
//   selectedEditor: string | null;
// }

// const useSavePageContent = ({ selectedEditor }: useSavePageContentProps) => {
//   const [saveStatus, setSaveStatus] = useState<"Idle" | "Saving" | "Saved" | "Error">("Idle");

//   const debouncedSave = useDebouncedCallback(async (content: string) => {
//     // const json = content.getJSON();
//     const pageName = "hello.json";
//     if (!selectedEditor) return;

//     try {

//       const response = await fetch(`http://localhost:3000/api/uploadContent/${selectedEditor}`, {
//         method: "POST",
//         headers: {
//           "Content-Type": "application/json",
//           "x-vercel-pagename": pageName || "page.json",
//         },
//         body: JSON.stringify({ online_content: content, online_content_time: new Date() }),
//       });
//       console.log("After Stringify", content, selectedEditor);
//       setSaveStatus("Saved");
//       console.log(response);
//     } catch (err) {
//       console.log("Failed to save note", err);
//       setSaveStatus("Error");
//     }
//   }, 2000);

//   const handleEditorChange = (content: string) => {
//     if (!selectedEditor) return;
//     setSaveStatus("Saving");
//     debouncedSave(content);
//   };

//   return { handleEditorChange, saveStatus };
// };
// export default useSavePageContent;
