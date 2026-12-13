import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { safeFileName } from "@/lib/workspace/attachments";

/** Private bucket: every object sits under "<user id>/", readable only by that user. */
export const ASSISTANT_BUCKET = "assistant-files";
/** How long the AI provider keeps its copy of an uploaded original (30 days). */
export const PROVIDER_FILE_TTL_SECONDS = 30 * 24 * 60 * 60;
/** Generated files bigger than this are not saved (protects storage and the function's memory). */
export const MAX_OUTPUT_BYTES = 50 * 1024 * 1024;
/** At most this many created files are kept from one reply. */
export const MAX_OUTPUTS_PER_REPLY = 10;
/** Files the assistant created earlier that are put back in the sandbox for follow-up edits. */
export const RECENT_OUTPUTS_IN_SANDBOX = 5;

export const CODE_EXECUTION_TOOL: Anthropic.Beta.BetaCodeExecutionTool20260521 = {
  type: "code_execution_20260521",
  name: "code_execution",
};

const MIME: Record<string, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  pdf: "application/pdf",
  csv: "text/csv",
  txt: "text/plain",
  md: "text/markdown",
  json: "application/json",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  zip: "application/zip",
};

export function mimeFor(fileName: string): string {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  return MIME[ext] ?? "application/octet-stream";
}

/** Storage keys: plain ASCII, no folders smuggled in through the name. */
export function storageKeyName(fileName: string): string {
  const name = safeFileName(fileName)
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^[._]+/, "")
    .slice(0, 120);
  return name || "file";
}

/** A path the browser sent must be in the user's own uploads folder. */
export function isOwnUploadPath(userId: string, path: string): boolean {
  if (typeof path !== "string" || path.length > 600) return false;
  const parts = path.split("/");
  return (
    parts.length === 4 &&
    parts[0] === userId &&
    parts[1] === "uploads" &&
    /^[A-Za-z0-9-]{8,64}$/.test(parts[2]) &&
    /^[A-Za-z0-9._-]{1,120}$/.test(parts[3]) &&
    !parts[3].startsWith(".")
  );
}

/** File ids of everything the sandbox wrote to $OUTPUT_DIR in this response. */
export function outputFileIds(content: Anthropic.Beta.BetaContentBlock[]): string[] {
  const ids: string[] = [];
  for (const block of content) {
    if (block.type === "bash_code_execution_tool_result") {
      const result = block.content;
      if (result.type === "bash_code_execution_result") {
        for (const item of result.content) if (item.type === "bash_code_execution_output") ids.push(item.file_id);
      }
    } else if (block.type === "code_execution_tool_result") {
      const result = block.content;
      if (result.type === "code_execution_result") {
        for (const item of result.content) if (item.type === "code_execution_output") ids.push(item.file_id);
      }
    }
  }
  return [...new Set(ids)];
}

/** True when an API error says the stored sandbox is gone, so the request can run in a new one. */
export function isContainerError(err: unknown): boolean {
  const e = err as { status?: number; message?: string };
  return (e?.status === 400 || e?.status === 404) && /container/i.test(e?.message ?? "");
}
