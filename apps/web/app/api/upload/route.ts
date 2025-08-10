export const runtime = "nodejs";

import { Octokit } from "@octokit/core";
import { type NextRequest, NextResponse } from "next/server";
import { addOrUpdateImageStatus } from "../../../lib/mongo/imageStatus";
import { ObjectId } from "mongodb";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]/authOptions";
import { UserService } from "@/services/userService";


export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user?.email) {
    return new Response("Unauthorized", { status: 401 });
  }
  const user = await UserService.findUserByEmail(session.user.email);
  if (!user || !user.id) {
    return new Response("Unauthorized", { status: 401 });
  }
  const repo = process.env.GITHUB_REPO;
  const token = process.env.GITHUB_TOKEN;
  const username = process.env.GITHUB_USERNAME;
  const referer = req.headers.get("referer") || "";
  const noteId = referer.split("/").pop(); // extracts the last part of the URL

  console.log("Note ID from referer:", noteId);

  if (!token) {
    return new Response("Missing GITHUB_TOKEN. Don't forget to add that to your .env file.", {
      status: 401,
    });
  }

  if (!username || !repo) {
    return new Response("Missing GITHUB_USERNAME or GITHUB_REPO. Don't forget to add them to your .env file.", {
      status: 401,
    });
  }

  const file = await req.arrayBuffer();
  const contentBase64 = Buffer.from(file).toString("base64");
  const rawHeader = req.headers.get("x-vercel-filename") || "file";
  const originalFileName = decodeURIComponent(rawHeader).split("/").pop() || "image.png";
  const fileName = `docs/notes/${noteId}/images/${originalFileName}-${crypto.randomUUID()}`;
  // const contentType = req.headers.get("content-type") || "text/plain";
  // const fileType = `.${contentType.split("/")[1]}`;

  const octokit = new Octokit({
    auth: token,
  });

  const githuApiResponse = await octokit.request("PUT /repos/{owner}/{repo}/contents/{path}", {
    owner: username,
    repo: repo,
    path: fileName,
    message: "my commit message",
    committer: {
      name: "Aditya Bambal",
      email: "yo@gmail.com",
    },
    content: contentBase64,
    headers: {
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });

  // construct final filename based on content-type if not provided

  const blob = {
    url: `https://raw.githubusercontent.com/${username}/${repo}/main/${fileName}`,
    status: githuApiResponse.status,
  };

  

  return NextResponse.json(blob);
}
