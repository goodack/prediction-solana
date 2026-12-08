import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";

export const metadata: Metadata = {
  title: "Accana: matchday markets",
};

export default function Play() {
  return <AppShell />;
}
