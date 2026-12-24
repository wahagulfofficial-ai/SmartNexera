import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as converse } from "@/app/api/talk/converse/route";
import { POST as speak } from "@/app/api/talk/speak/route";
import { interpret, resolveDirection, type Settings } from "@/lib/translator/server/conversation";
import { getModels } from "@/lib/translator/server/providers";
import { enabledLanguages } from "@/lib/translator/server/registry";

const wav = new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WAVEfmt ")]);
const pair = (a: string, b: string, more: Partial<Settings> = {}): Settings => ({ a, b, known: null, pressedBy: null, confirmed: null, allowed: ["ur", "ar", "en", "hi", "fr", "ml", "tl"], ...more });
const resolveSpeaker = (d: string | undefined, c: number, s: Settings) => resolveDirection(d, c, s)?.speaker ?? null;

const model = (answer: object | number) => new MockLanguageModelV4({
  doGenerate: async () => {
    if (typeof answer === "number") throw new APICallError({ message: "x", url: "x", requestBodyValues: {}, statusCode: answer });
    const full = { status: "ok", transcript: "x", confidence: 0.95, uncertaintyReason: "", topic: "general", targetLanguage: "", ...answer };
    return {
      content: [{ type: "text", text: JSON.stringify(full) }], finishReason: { unified: "stop", raw: "stop" }, warnings: [],
      usage: { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } },
    } as never;
  },
});
const free = (llm: MockLanguageModelV4, backups: MockLanguageModelV4[] = []) => ({ ...getModels({ GEMINI_API_KEY: "k" })!, llm, backups });

describe("both directions, with no change of settings between turns", () => {
  const cases = [
    ["ur", "ar", "ur", "ar", "میں کل آؤں گا۔", "سآتي غداً."],
    ["ur", "ar", "ar", "ur", "سآتي غداً.", "میں کل آؤں گا۔"],
    ["en", "ur", "en", "ur", "I will come tomorrow.", "میں کل آؤں گا۔"],
    ["en", "ur", "ur", "en", "میں کل آؤں گا۔", "I will come tomorrow."],
    ["ar", "en", "ar", "en", "سآتي غداً.", "I will come tomorrow."],
    ["ar", "en", "en", "ar", "I will come tomorrow.", "سآتي غداً."],
  ] as const;
  it.each(cases)("%s/%s: %s is translated into %s", async (a, b, source, target, transcript, translation) => {
    const r = await interpret(free(model({ sourceLanguage: source, transcript, translation })), wav, pair(a, b));
    expect(r).toMatchObject({ status: "ok", sourceLanguage: source, targetLanguage: target, speaker: source === a ? "A" : "B", transcript, translation });
  });
});

describe("who spoke", () => {
  it("trusts the voice over a wrongly tapped button", () => expect(resolveSpeaker("ar", 0.9, pair("ur", "ar", { pressedBy: "A" }))).toBe("B"));
  it("takes Hindi as Urdu when only Urdu is in the conversation", () => expect(resolveSpeaker("hi", 0.9, pair("ur", "ar"))).toBe("A"));
  it("uses the button to separate Hindi from Urdu", () => {
    expect(resolveSpeaker("ur", 0.9, pair("hi", "ur", { pressedBy: "A" }))).toBe("A");
    expect(resolveSpeaker("ur", 0.9, pair("hi", "ur", { pressedBy: "B" }))).toBe("B");
  });
  it("does not guess when unsure", () => {
    expect(resolveSpeaker("ar", 0.3, pair("en", "ar"))).toBeNull();
    expect(resolveSpeaker("fr", 0.99, pair("en", "ar", { pressedBy: "A" }))).toBeNull();
    expect(resolveSpeaker(undefined, 0, pair("en", "ar"))).toBeNull();
  });
  it("obeys a manual correction", () => expect(resolveSpeaker("ar", 0.99, pair("ur", "ar", { confirmed: "ur" }))).toBe("A"));
});

describe("automatic language for one person", () => {
  const auto = (more: Partial<Settings> = {}) => pair("ur", "auto", more);
  it("takes any allowed language and translates it into the fixed one", () => {
    for (const code of ["ar", "ml", "tl", "fr", "en"]) expect(resolveDirection(code, 0.9, auto())).toEqual({ speaker: "B", source: code, target: "ur" });
  });
  it("answers in the language the other person used last", () => expect(resolveDirection("ur", 0.9, auto({ known: "ml" }))).toEqual({ speaker: "A", source: "ur", target: "ml" }));
  it("follows a change of language", () => expect(resolveDirection("ar", 0.9, auto({ known: "ml" }))).toEqual({ speaker: "B", source: "ar", target: "ur" }));
  it("asks for the target when the other person has not spoken yet", async () => {
    expect(await interpret(free(model({ status: "target_needed", sourceLanguage: "ur", transcript: "سلام", translation: "" })), wav, auto())).toMatchObject({ status: "target_needed", speaker: "A", sourceLanguage: "ur", targetLanguage: null, translation: "" });
  });
  it("uses the button to separate Hindi from Urdu", () => {
    expect(resolveDirection("hi", 0.9, auto({ pressedBy: "A", known: "ar" }))).toEqual({ speaker: "A", source: "ur", target: "ar" });
    expect(resolveDirection("hi", 0.9, auto({ pressedBy: "B" }))).toEqual({ speaker: "B", source: "hi", target: "ur" });
    expect(resolveDirection("ur", 0.9, auto({ pressedBy: "B", known: "hi" }))).toEqual({ speaker: "B", source: "hi", target: "ur" });
  });
  it("does not guess a doubtful or unavailable language", () => {
    expect(resolveDirection("ar", 0.3, auto({ pressedBy: "B" }))).toBeNull();
    expect(resolveDirection("fi", 0.99, auto())).toBeNull();
  });
  it("accepts any language as a correction", () => expect(resolveDirection("ar", 0.9, auto({ confirmed: "fr" }))).toEqual({ speaker: "B", source: "fr", target: "ur" }));
  it("rejects a translation into another language that shares the script", async () => {
    const wrong = { sourceLanguage: "ur", transcript: "سلام", translation: "Hello", targetLanguage: "en" };
    const right = { ...wrong, translation: "Bonjour", targetLanguage: "fr" };
    expect((await interpret(free(model(wrong), [model(right)]), wav, auto({ known: "fr" }))).translation).toBe("Bonjour");
  });
});

describe("never invents a translation", () => {
  it("asks about a language outside the pair", async () => {
    const r = await interpret(free(model({ status: "language_uncertain", sourceLanguage: "fr", transcript: "Bonjour", translation: "" })), wav, pair("ur", "ar"));
    expect(r).toMatchObject({ status: "language_uncertain", sourceLanguage: "fr", translation: "", targetLanguage: null });
  });
  it("reports unclear speech and silence", async () => {
    expect((await interpret(free(model({ status: "unclear", sourceLanguage: "ur", translation: "", uncertaintyReason: "Noise" })), wav, pair("ur", "ar")))).toMatchObject({ status: "unclear", uncertaintyReason: "Noise" });
    expect((await interpret(free(model({ status: "no_speech", sourceLanguage: "", transcript: "", translation: "" })), wav, pair("ur", "ar"))).status).toBe("no_speech");
  });
  it("rejects a reply in the wrong script", async () => {
    await expect(interpret(free(model({ sourceLanguage: "en", translation: "Hello" })), wav, pair("en", "ur"))).rejects.toMatchObject({ code: "llm_failed" });
  });
});

describe("backup models", () => {
  const good = () => model({ sourceLanguage: "en", transcript: "Hi", translation: "سلام" });
  it("moves on when a model is overloaded or out of quota", async () => {
    expect((await interpret(free(model(503), [model(429), good()]), wav, pair("en", "ur"))).translation).toBe("سلام");
  });
  it("does not hide a bad key, and reports when all fail", async () => {
    const spare = good();
    await expect(interpret(free(model(403), [spare]), wav, pair("en", "ur"))).rejects.toMatchObject({ code: "not_configured" });
    expect(spare.doGenerateCalls).toHaveLength(0);
    await expect(interpret(free(model(503), [model(503)]), wav, pair("en", "ur"))).rejects.toMatchObject({ code: "llm_failed" });
  });
});

describe("Swahili of Kenya", () => {
  it("is offered near the top and marked as not yet checked", async () => {
    const list = enabledLanguages();
    expect(list[4]).toMatchObject({ code: "sw", name: "Swahili", tried: false });
  });
  it("works in both directions, set by hand or detected", async () => {
    const said = { sourceLanguage: "swa", transcript: "Asante sana, tutaonana kesho.", translation: "بہت شکریہ، کل ملیں گے۔", targetLanguage: "ur" };
    const allowed = ["ur", "sw"];
    for (const b of ["sw", "auto"]) {
      expect(await interpret(free(model(said)), wav, pair("ur", b, { allowed }))).toMatchObject({ status: "ok", speaker: "B", sourceLanguage: "sw", targetLanguage: "ur" });
    }
    const back = { sourceLanguage: "ur", transcript: said.translation, translation: said.transcript, targetLanguage: "sw" };
    expect(await interpret(free(model(back)), wav, pair("ur", "auto", { allowed, known: "sw" }))).toMatchObject({ status: "ok", speaker: "A", targetLanguage: "sw" });
  });
});

describe("a language that is recognised but not translated", () => {
  const held = { status: "language_uncertain", sourceLanguage: "sw", transcript: "Habari yako?", translation: "" };
  const done = { sourceLanguage: "sw", transcript: "Habari yako?", translation: "آپ کیسے ہیں؟", targetLanguage: "ur" };
  const s = pair("ur", "auto", { pressedBy: "B", allowed: ["ur", "sw"] });
  const twice = (first: object, second: object) => {
    const answers = [model(first), model(second)];
    return new MockLanguageModelV4({ doGenerate: (o) => answers.shift()!.doGenerate(o) });
  };
  it("is asked for once more with the language fixed", async () => {
    const llm = twice(held, done);
    expect(await interpret(free(llm), wav, s)).toMatchObject({ status: "ok", sourceLanguage: "sw", translation: "آپ کیسے ہیں؟" });
    expect(JSON.stringify(llm.doGenerateCalls[1].prompt)).toContain('confirmedSource\\":\\"sw');
  });
  it("still asks the person when the second try gives nothing", async () => {
    expect((await interpret(free(twice(held, held)), wav, s)).status).toBe("language_uncertain");
  });
  it("still asks the person when the language is a poor guess", async () => {
    const llm = twice({ ...held, confidence: 0.3 }, done);
    expect((await interpret(free(llm), wav, s)).status).toBe("language_uncertain");
    expect(llm.doGenerateCalls).toHaveLength(1);
  });
});

describe("mixed writing systems", () => {
  const mixed = { sourceLanguage: "en", transcript: "Thank you so much.", translation: "بہत شکریہ۔" };
  it("asks another model when a Hindi letter lands in an Urdu word", async () => {
    const r = await interpret(free(model(mixed), [model({ ...mixed, translation: "بہت شکریہ۔" })]), wav, pair("ur", "en"));
    expect(r.translation).toBe("بہت شکریہ۔");
  });
  it("shows an error rather than a damaged translation", async () => {
    await expect(interpret(free(model(mixed), [model(mixed)]), wav, pair("ur", "en"))).rejects.toMatchObject({ code: "llm_failed" });
  });
  it("still allows brand names and codes in Latin letters", async () => {
    const r = await interpret(free(model({ ...mixed, translation: "میرا بکنگ نمبر QR-517 ہے، iPhone پر دیکھیں۔" })), wav, pair("ur", "en"));
    expect(r.status).toBe("ok");
  });
});

describe("api", () => {
  const post = (q: string, headers = {}) => converse(new Request(`https://app.test/api/talk/converse?${q}`, { method: "POST", body: wav, headers: { host: "app.test", "x-real-ip": `10.9.0.${Math.random()}`, ...headers } }));
  beforeEach(() => { vi.stubEnv("DEMO_MODE", "1"); vi.spyOn(console, "log").mockImplementation(() => {}); });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("labels demo turns and follows the speaker", async () => {
    expect(await (await post("a=ur&b=ar&pressed=B")).json()).toMatchObject({ demo: true, sourceLanguage: "ar", targetLanguage: "ur" });
  });
  it("refuses languages that are not enabled, and identical pairs", async () => {
    for (const q of ["a=ur&b=ur", "a=ur&b=xx", "a=auto&b=auto", "a=ur&b=auto&known=ur", "a=ur&b=auto&known=xx", "a=ur", "a=ur&b=ar&source=en"]) expect((await post(q)).status).toBe(400);
  });
  it("refuses other websites, files that are not audio and oversized files", async () => {
    expect((await post("a=ur&b=ar", { origin: "https://evil.test" })).status).toBe(403);
    const send = (body: BodyInit) => converse(new Request("https://app.test/api/talk/converse?a=ur&b=ar", { method: "POST", body, headers: { "x-real-ip": "10.8.0.1" } }));
    expect((await send("<html>not audio</html>")).status).toBe(415);
    expect((await send(new Uint8Array(4_000_001))).status).toBe(413);
  });
  it("limits each visitor", async () => {
    const codes = [];
    for (let i = 0; i < 13; i++) codes.push((await post("a=ur&b=ar", { "x-real-ip": "10.7.0.1" })).status);
    expect(codes.slice(0, 12).every((c) => c === 200)).toBe(true);
    expect(codes[12]).toBe(429);
  });
  it("does not fake a voice in demo mode", async () => {
    const r = await speak(new Request("https://app.test/api/talk/speak", { method: "POST", body: JSON.stringify({ text: "سلام" }) }));
    expect(await r.json()).toEqual({ error: "tts_failed" });
  });
  it("logs no speech", async () => {
    await post("a=ur&b=ar");
    expect(JSON.stringify(vi.mocked(console.log).mock.calls)).not.toMatch(/\p{Script=Arabic}/u);
  });
  it("does not claim that a language is verified before it is tested", async () => {
    const languages = enabledLanguages();
    expect(languages).toHaveLength(24);
    expect(languages.slice(0, 4).map((l) => l.code)).toEqual(["ur", "ar", "en", "hi"]);
    expect(languages.some((l) => l.verified)).toBe(false);
  });
});
