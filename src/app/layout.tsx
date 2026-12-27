import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PMR QUIZ SMKN 2 KENDAL",
  description: "Website Ujian dan Manajemen Kuis Palang Merah Remaja Wira SMKN 2 Kendal",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  minimumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-white text-pmr-charcoal antialiased overscroll-none">
        {children}
      </body>
    </html>
  );
}