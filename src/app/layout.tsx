import type { Metadata } from "next";
import "./globals.css";
import ApiKeySettings from "@/components/ApiKeySettings";

export const metadata: Metadata = {
  title: "FocusRead — Your Academic Reading Companion",
  description: "Read closely, explain ideas in your own words, and reflect with an AI reading companion.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Noto+Sans+SC:wght@400;500;700&display=swap" rel="stylesheet" />
      </head>
      <body className="min-h-full flex flex-col font-sans">
        {children}
        <ApiKeySettings />
      </body>
    </html>
  );
}
