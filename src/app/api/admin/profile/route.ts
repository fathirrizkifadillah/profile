import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import {
  detectStorageBackend,
  getProfileContent,
  saveProfileContent,
} from "@/lib/profile-store";
import type { ProfileContent } from "@/types/profile-content";

const MAX_PAYLOAD_BYTES = 128 * 1024; // 128 KB safety cap

function isSafeUrl(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("/")) return !trimmed.startsWith("//");
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function validatePayloadUrls(payload: ProfileContent): string | null {
  const checks: Array<[string, unknown]> = [
    ["meta.avatarUrl", payload.meta?.avatarUrl],
    ["meta.bannerUrl", payload.meta?.bannerUrl],
    ["meta.links.github", payload.meta?.links?.github],
    ["meta.links.linkedin", payload.meta?.links?.linkedin],
    ["meta.links.kaggle", payload.meta?.links?.kaggle],
    ["meta.links.instagram", payload.meta?.links?.instagram],
  ];

  for (const [field, val] of checks) {
    if (!isSafeUrl(val)) {
      return `Invalid URL scheme in ${field}. Use http://, https://, or a relative / path.`;
    }
  }

  if (Array.isArray(payload.projects)) {
    for (const proj of payload.projects) {
      if (!isSafeUrl(proj.githubUrl)) {
        return `Invalid githubUrl in project "${proj.title}".`;
      }
      if (proj.liveUrl && !isSafeUrl(proj.liveUrl)) {
        return `Invalid liveUrl in project "${proj.title}".`;
      }
    }
  }

  return null;
}

export async function GET() {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const content = await getProfileContent();
  return NextResponse.json({
    content,
    storage: detectStorageBackend(),
  });
}

export async function PUT(request: Request) {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > MAX_PAYLOAD_BYTES) {
    return NextResponse.json(
      { error: "Profile payload exceeds 128 KB limit." },
      { status: 413 }
    );
  }

  let payload: ProfileContent;
  try {
    payload = JSON.parse(rawBody) as ProfileContent;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!payload || typeof payload !== "object" || !payload.meta || !payload.hero) {
    return NextResponse.json(
      { error: "Incomplete profile payload" },
      { status: 400 }
    );
  }

  const urlError = validatePayloadUrls(payload);
  if (urlError) {
    return NextResponse.json({ error: urlError }, { status: 400 });
  }

  const result = await saveProfileContent(payload);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, storage: result.backend },
      { status: 503 }
    );
  }

  revalidatePath("/");
  return NextResponse.json({ ok: true, storage: result.backend });
}
