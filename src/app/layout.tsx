import type { Metadata } from "next";
import { IBM_Plex_Sans_Thai, Noto_Serif_Thai } from "next/font/google";
import "./globals.css";

const serif = Noto_Serif_Thai({
  subsets: ["thai", "latin"],
  weight: ["500", "700"],
  variable: "--font-serif",
});

const sans = IBM_Plex_Sans_Thai({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600"],
  variable: "--font-sans",
});

export const metadata: Metadata = {
  title: "Dokyah — ชั้นหนังสือ",
  description: "ชั้นหนังสือดิจิทัล แสดงหนังสือจริงพร้อมปกจริง รีวิว และค้นหา",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="th" className={`${serif.variable} ${sans.variable}`}>
      <body>{children}</body>
    </html>
  );
}
