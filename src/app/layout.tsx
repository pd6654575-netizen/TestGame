import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Who's Killer",
  description:
    "Game deduksi sosial Who's Killer dengan 66 peran unik, 19 skin, mode Classic/Ranked/Latihan, Login Neon Auth & Cloud Database Lakebase Postgres.",
  applicationName: "Who's Killer",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Who's Killer",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
