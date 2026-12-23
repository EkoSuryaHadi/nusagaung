import type { Metadata } from "next";
import AntdRegistry from "@/components/AntdRegistry";
import "./globals.css";

export const metadata: Metadata = {
  title: "GaungNusa — Data Lakehouse Platform",
  description: "Platform data lakehouse: hubungkan sumber, olah dengan pipeline, lalu analisis dengan AI.",
  icons: {
    icon: "/icon.png",
    shortcut: "/icon.png",
    apple: "/icon.png",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body
        className="min-h-screen text-(--text-primary) antialiased selection:bg-(--emerald-tint) selection:text-(--emerald-700)"
        style={{ background: "var(--bg-root)", fontFamily: "var(--font-body)" }}
      >
        <AntdRegistry>{children}</AntdRegistry>
      </body>
    </html>
  );
}
