import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ScarTrace — Quality Intelligence",
  description:
    "Autonomous Semiconductor Supply Chain Intelligence: automated shipment inspection, multi-hop supplier tracing, historical defect memory, and plain-English quality decisions.",
  icons: {
    icon: "/scar-logo.png",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-black text-[#f5f5f5] antialiased selection:bg-[#aef6cf]/20 selection:text-white">
        {children}
      </body>
    </html>
  );
}
