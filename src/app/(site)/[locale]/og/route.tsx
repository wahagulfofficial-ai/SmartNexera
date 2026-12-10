import { ImageResponse } from "next/og";
import { isLocale } from "@/lib/i18n/config";

// Social share image (Open Graph / X). One stable URL per locale so every
// page can reference it; English pages pass their own title. The bundled OG
// font has no Arabic glyphs, so Arabic pages show the brand tagline only.
export async function GET(request: Request, { params }: RouteContext<"/[locale]/og">) {
  const { locale } = await params;
  if (!isLocale(locale)) return new Response("Not found", { status: 404 });
  const raw = new URL(request.url).searchParams.get("title") ?? "";
  const title = /^[\x20-\x7E]{1,90}$/.test(raw) ? raw.replace(/\s*\|\s*SmartNexera$/, "") : "";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 80,
          background: "radial-gradient(circle at 80% 20%, #2563EB 0%, #0B1020 55%)",
          color: "white",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 44, fontWeight: 700 }}>
          <div style={{ width: 72, height: 72, borderRadius: 20, border: "4px solid #00D4FF", display: "flex", alignItems: "center", justifyContent: "center", color: "#00D4FF", fontSize: 40 }}>N</div>
          SmartNexera
        </div>
        {title ? (
          <div style={{ marginTop: 48, fontSize: title.length > 45 ? 60 : 72, fontWeight: 800, lineHeight: 1.1, display: "flex" }}>{title}</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ marginTop: 48, fontSize: 76, fontWeight: 800, lineHeight: 1.1 }}>YOUR BUSINESS.</div>
            <div style={{ fontSize: 76, fontWeight: 800, color: "#00D4FF", lineHeight: 1.1 }}>SMARTER WITH AI.</div>
          </div>
        )}
        <div style={{ marginTop: 36, fontSize: 30, color: "#cbd5e1" }}>Websites · AI Chatbots · AI Agents · Business Automation</div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: { "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400" },
    },
  );
}
