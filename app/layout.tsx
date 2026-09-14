import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GaungNusa — Data Lakehouse Platform",
  description: "Enterprise Data Lakehouse, ETL Pipelines, and AI Analytics Platform.",
  icons: {
    icon: "/icon.png",
    shortcut: "/icon.png",
    apple: "/icon.png",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className="dark">
      <body className="min-h-screen text-(--text-primary) antialiased selection:bg-[rgba(212,168,83,0.25)] selection:text-white" style={{ background: "var(--bg-root)", fontFamily: "var(--font-body)" }}>
        {/* Subtle warm ambient glow — understated, not generic AI neon */}
        <div className="fixed top-0 left-0 w-full h-full overflow-hidden -z-10 pointer-events-none">
          <div className="absolute top-[-15%] left-[20%] w-150 h-125 bg-[radial-gradient(circle,rgba(212,168,83,0.06)_0%,transparent_70%)] blur-[80px]" />
          <div className="absolute bottom-[10%] right-[10%] w-125 h-100 bg-[radial-gradient(circle,rgba(184,92,58,0.04)_0%,transparent_70%)] blur-[80px]" />
        </div>
        {children}
      </body>
    </html>
  );
}
