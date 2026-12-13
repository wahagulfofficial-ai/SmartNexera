import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { isContainerError, isOwnUploadPath, mimeFor, outputFileIds, storageKeyName } from "@/lib/workspace/assistant-files";

const uid = "10000000-0000-0000-0000-00000000000b";

describe("isOwnUploadPath", () => {
  it("accepts the user's own upload folder", () => {
    expect(isOwnUploadPath(uid, `${uid}/uploads/3f1c2b9a-1234-4cde-9abc-0123456789ab/Daily_report.xlsx`)).toBe(true);
  });
  it("rejects other users, other folders and path tricks", () => {
    expect(isOwnUploadPath(uid, `20000000-0000-0000-0000-00000000000b/uploads/3f1c2b9a-1234/x.xlsx`)).toBe(false);
    expect(isOwnUploadPath(uid, `${uid}/outputs/3f1c2b9a-1234/x.xlsx`)).toBe(false);
    expect(isOwnUploadPath(uid, `${uid}/uploads/3f1c2b9a-1234/../x.xlsx`)).toBe(false);
    expect(isOwnUploadPath(uid, `${uid}/uploads/../../x.xlsx`)).toBe(false);
    expect(isOwnUploadPath(uid, `${uid}/uploads/3f1c2b9a-1234/.env`)).toBe(false);
    expect(isOwnUploadPath(uid, `${uid}/uploads/3f1c2b9a-1234/a b.xlsx`)).toBe(false);
  });
});

describe("storageKeyName", () => {
  it("keeps a safe ASCII name and the extension", () => {
    expect(storageKeyName("13 Dec report (final).xlsx")).toBe("13_Dec_report_final_.xlsx");
    expect(storageKeyName("../../etc/passwd")).toBe("passwd");
    expect(storageKeyName("تقرير.docx")).toBe("docx");
    expect(storageKeyName("")).toBe("file");
  });
});

describe("mimeFor", () => {
  it("knows Office types", () => {
    expect(mimeFor("a.XLSX")).toContain("spreadsheetml");
    expect(mimeFor("a.docx")).toContain("wordprocessingml");
    expect(mimeFor("a.pptx")).toContain("presentationml");
    expect(mimeFor("a.bin")).toBe("application/octet-stream");
  });
});

describe("outputFileIds", () => {
  it("collects files written to $OUTPUT_DIR from both result shapes", () => {
    const content = [
      { type: "text", text: "Done" },
      {
        type: "bash_code_execution_tool_result",
        tool_use_id: "t1",
        content: {
          type: "bash_code_execution_result",
          stdout: "",
          stderr: "",
          return_code: 0,
          content: [{ type: "bash_code_execution_output", file_id: "file_a" }],
        },
      },
      {
        type: "code_execution_tool_result",
        tool_use_id: "t2",
        content: {
          type: "code_execution_result",
          stdout: "",
          stderr: "",
          return_code: 0,
          content: [
            { type: "code_execution_output", file_id: "file_b" },
            { type: "code_execution_output", file_id: "file_a" },
          ],
        },
      },
      {
        type: "bash_code_execution_tool_result",
        tool_use_id: "t3",
        content: { type: "bash_code_execution_tool_result_error", error_code: "unavailable" },
      },
    ] as unknown as Anthropic.Beta.BetaContentBlock[];
    expect(outputFileIds(content)).toEqual(["file_a", "file_b"]);
  });
});

describe("isContainerError", () => {
  it("spots an expired sandbox", () => {
    expect(isContainerError({ status: 400, message: "container abc has expired" })).toBe(true);
    expect(isContainerError({ status: 400, message: "max_tokens too large" })).toBe(false);
    expect(isContainerError({ status: 500, message: "container" })).toBe(false);
  });
});
