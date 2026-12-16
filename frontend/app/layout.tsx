import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ScarTrace • Autonomous Supply-Chain Quality & Memory Intelligence",
  description:
    "Hindsight Multi-Hop Memory, Real-Time UCI SECOM Anomaly Analytics, Contextual Bandit RL, and 5-Agent Band AI Mesh",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased selection:bg-cyan-500/30">
        {children}
      </body>
    </html>
  );
}
