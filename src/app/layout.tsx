import type { Metadata } from "next";
import "./globals.css";
import { PWARegistration } from "@/components/pwa-registration";

export const metadata: Metadata = {
  title: "Askit — RAG & Model Context Protocol Workbench",
  description:
    "Self-hosted Retrieval-Augmented Generation and Model Context Protocol platform with hybrid pgvector + BM25 search, cross-encoder reranking, page-level citations, 9-metric evaluation, and OpenTelemetry observability.",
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
        <meta name="theme-color" content="#0c0c0b" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </head>
      <body className="min-h-screen bg-canvas text-ink antialiased" suppressHydrationWarning>
        <PWARegistration />
        {children}
      </body>
    </html>
  );
}
