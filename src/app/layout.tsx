import type { Metadata } from "next";
import "./globals.css";
import { PWARegistration } from "@/components/pwa-registration";

export const metadata: Metadata = {
  title: "Askit",
  description: "Answers from your documents and connected tools, cited to the exact page",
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
        <meta name="theme-color" content="#141415" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </head>
      <body className="min-h-screen bg-canvas text-ink antialiased" suppressHydrationWarning>
        <PWARegistration />
        {children}
      </body>
    </html>
  );
}
