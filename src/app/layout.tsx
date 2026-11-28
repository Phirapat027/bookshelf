import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dokyah",
  description: "ชั้นหนังสือดิจิทัล แสดงหนังสือจริงพร้อมปกจริง รีวิว และค้นหา",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
