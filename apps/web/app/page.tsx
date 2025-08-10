"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function Page() {
  const router = useRouter();

  useEffect(() => {
    router.push("/notes");
  }, [router]);

  return (
    <div className="flex min-h-screen w-full items-center justify-center">
      <div className="flex items-center gap-2">
        <div className="relative w-5 h-5">
          <div className="absolute inset-0 border-2 border-gray-400 dark:border-gray-500 border-t-transparent rounded-full animate-spin"></div>
        </div>
        <span className="text-sm font-medium text-gray-600 dark:text-gray-300">Redirecting...</span>
      </div>
    </div>
  );
}
