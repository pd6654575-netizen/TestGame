import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Who's Killer — Cloud Social Deduction",
  description:
    "Game deduksi sosial Who's Killer dengan 66 peran unik, 19 skin, mode Classic/Ranked/Latihan, Login Neon Auth & Cloud Database Lakebase Postgres.",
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
