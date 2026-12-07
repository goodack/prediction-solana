import type { Metadata } from "next";
import { Landing } from "@/components/landing/landing";
import "./landing.css";

const description =
  "Matchday prediction markets on Solana. Back the next goal while you watch, lock in an acca with fixed odds, or own a share of the house. Every market pauses on-chain on every score.";

export const metadata: Metadata = {
  title: "Accana: the house is open",
  description,
  openGraph: {
    title: "Accana: the house is open",
    description,
    images: [{ url: "/landing/inplay-demo-poster.jpg", width: 1440, height: 900, alt: "Accana in-play market on a live NHL replay" }],
  },
  twitter: { card: "summary_large_image", title: "Accana: the house is open", description, images: ["/landing/inplay-demo-poster.jpg"] },
};

export default function HomePage() {
  return <Landing />;
}
