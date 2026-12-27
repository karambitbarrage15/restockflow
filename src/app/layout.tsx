import type { Metadata } from "next";
import { Caveat, DM_Sans, Geist_Mono } from "next/font/google";
import "./globals.css";

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const caveat = Caveat({
  subsets: ["latin"],
  variable: "--font-hand",
  weight: ["500", "600", "700"],
  display: "swap",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "RestockFlow — Automated Inventory & Supplier Triage",
  description:
    "Operational inventory alert, Bangalore supplier priority mapping, AI outreach, CallKaro calling, PO approval, and GRN stock-unblocking console.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${dmSans.variable} ${caveat.variable} ${geistMono.variable}`}
    >
      <body className="loopsii-canvas min-h-screen font-sans text-[#1C1C1A] antialiased selection:bg-[#C4F041] selection:text-[#1C1C1A]">
        {children}
      </body>
    </html>
  );
}
