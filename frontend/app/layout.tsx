import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ScarTrace — Supply-Chain Quality & Memory Intelligence",
  description:
    "Enterprise supplier risk intelligence combining persistent multi-hop memory, wafer telemetry drift analytics, deterministic policy gates, and multi-agent verification.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#060608] text-zinc-100 antialiased selection:bg-white/15">
        {children}
      </body>
    </html>
  );
}
