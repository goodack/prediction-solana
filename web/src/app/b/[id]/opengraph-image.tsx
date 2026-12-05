import { ImageResponse } from "next/og";
import { shareView } from "@/lib/server/share";

export const alt = "An Accana bet";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const NIGHT = "#0A0E13", STAND = "#18212B", CHALK = "#F3EFE6", FLARE = "#FF5A1F", PROOF = "#2BD687", MUTED = "rgba(243,239,230,0.64)";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await shareView(id).catch(() => null);
  const legs = v?.legs.slice(0, 5) ?? [];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", background: NIGHT, color: CHALK, display: "flex", flexDirection: "column", padding: 56, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 34, fontWeight: 800, letterSpacing: 2 }}>
            <div style={{ width: 26, height: 26, borderRadius: 13, background: FLARE }} />
            ACCANA
          </div>
          <div style={{ fontSize: 26, color: MUTED }}>{v?.handle ? `@${v.handle}` : "The house is open."}</div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 40 }}>
          <div style={{ fontSize: 72, fontWeight: 800 }}>{v?.kind ?? "Bet"}</div>
          <div style={{ fontSize: 96, fontWeight: 800, color: FLARE }}>{v ? v.odds.toFixed(2) : ""}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 24, flex: 1 }}>
          {legs.map((l) => (
            <div key={l.market} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: STAND, borderRadius: 14, padding: "14px 22px", fontSize: 30 }}>
              <div style={{ display: "flex", gap: 16 }}>
                <span style={{ fontWeight: 700 }}>{l.pick}</span>
                <span style={{ color: MUTED }}>{l.match}</span>
              </div>
              <span style={{ color: l.result === "won" ? PROOF : MUTED, fontWeight: 700 }}>{l.result === "won" ? "Won" : l.result === "lost" ? "Lost" : ""}</span>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 28, color: MUTED }}>
          <span>{v ? `${v.stake.toFixed(2)} → returns ${v.returns.toFixed(2)} · odds locked` : ""}</span>
          <span>Solana devnet · test money</span>
        </div>
      </div>
    ),
    size,
  );
}
