import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Softrica HRMS — Softrica Innovation Private Limited",
  description: "Enterprise Human Resource Management System for Softrica Innovation Private Limited",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
