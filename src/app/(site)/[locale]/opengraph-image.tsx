import { ImageResponse } from "next/og";

export const alt = "SmartNexera — Your Business. Smarter with AI.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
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
        <div style={{ marginTop: 48, fontSize: 76, fontWeight: 800, lineHeight: 1.1 }}>YOUR BUSINESS.</div>
        <div style={{ fontSize: 76, fontWeight: 800, color: "#00D4FF", lineHeight: 1.1 }}>SMARTER WITH AI.</div>
        <div style={{ marginTop: 36, fontSize: 30, color: "#cbd5e1" }}>Websites · AI Chatbots · AI Agents · Business Automation</div>
      </div>
    ),
    size,
  );
}
