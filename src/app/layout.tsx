import type { Metadata } from "next";
import "./globals.css";
import { PWARegistration } from "@/components/pwa-registration";

export const metadata: Metadata = {
  title: "Askit — Grounded RAG & MCP Assistant",
  description:
    "Ask questions over your documents with hybrid pgvector and BM25 retrieval, page-level citations, Model Context Protocol tools, and quantitative evaluation.",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: "/icon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#09090b" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </head>
      <body className="min-h-screen bg-canvas text-ink antialiased" suppressHydrationWarning>
        <PWARegistration />
        {children}
      </body>
    </html>
  );
}
