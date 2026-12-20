import { describe, expect, it, vi } from "vitest";
import { __openAi, parseToolArgs, toOpenAiTools } from "@/lib/seo/llm";

const reply = (message: unknown, finish = "stop") => new Response(JSON.stringify({ choices: [{ message, finish_reason: finish }] }), { status: 200 });

describe("interchangeable AI provider (OpenAI-compatible path)", () => {
  it("maps tools to function definitions", () => {
    expect(toOpenAiTools([{ name: "t", description: "d", input_schema: { type: "object" } }])[0]).toEqual({ type: "function", function: { name: "t", description: "d", parameters: { type: "object" } } });
  });
  it("parses tool arguments safely", () => {
    expect(parseToolArgs('{"a":1}')).toEqual({ a: 1 });
    expect(parseToolArgs("not json")).toBeNull();
    expect(parseToolArgs("[1]")).toBeNull();
  });
  it("structured call forces the tool and returns its arguments", async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply({ content: null, tool_calls: [{ id: "1", type: "function", function: { name: "plan", arguments: '{"ok":true}' } }] }, "tool_calls"));
    const out = await __openAi.structured("sys", "prompt", { name: "plan", description: "", input_schema: {} }, 100, fetchMock as unknown as typeof fetch);
    expect(out).toEqual({ ok: true });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.tool_choice).toEqual({ type: "function", function: { name: "plan" } });
    expect(body.messages[0]).toEqual({ role: "system", content: "sys" });
  });
  it("tool chat runs tools and returns the final text", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(reply({ content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "save", arguments: '{"x":"1"}' } }] }, "tool_calls"))
      .mockResolvedValueOnce(reply({ content: "Saved it." }));
    const runTool = vi.fn().mockResolvedValue({ ok: true });
    const text = await __openAi.toolChat({ system: [{ text: "a" }, { text: "b", cache: true }], history: [{ role: "user", content: "hi" }], tools: [{ name: "save", description: "", input_schema: {} }], maxRounds: 3, maxTokens: 100, runTool }, fetchMock as unknown as typeof fetch);
    expect(text).toBe("Saved it.");
    expect(runTool).toHaveBeenCalledWith("save", { x: "1" });
    const second = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(second.messages.at(-1)).toEqual({ role: "tool", tool_call_id: "c1", content: '{"ok":true}' });
    expect(second.messages[0].content).toBe("a\n\nb");
  });
  it("provider errors surface as errors", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("no", { status: 401 }));
    await expect(__openAi.structured("s", "p", { name: "x", description: "", input_schema: {} }, 10, fetchMock as unknown as typeof fetch)).rejects.toThrow("ai_provider_401");
  });
});
