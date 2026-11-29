import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { CartSheet } from "@/components/cart/cart-sheet";
import { Toaster } from "sonner";
import { SmoothScroll } from "@/components/ui/smooth-scroll";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff2",
  variable: "--font-geist-sans",
  weight: "100 900",
});

const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
});

const inter = localFont({
  src: "./fonts/InterVF.woff2",
  variable: "--font-inter",
  weight: "100 900",
});

const playfair = localFont({
  src: "./fonts/PlayfairDisplayVF.woff2",
  variable: "--font-playfair",
  weight: "400 900",
});

export const metadata: Metadata = {
  title: "StageCraft — Theatrical Costumes, Props & Stage Equipment",
  description:
    "Costumes, props, and stage equipment for theater and film. Search by scene, period, or item—check dates and submit a reservation request in minutes.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${playfair.variable} ${inter.variable} antialiased`}
      >
        <SmoothScroll>
          <div className="min-h-screen flex flex-col">
            <Header />
            <div className="flex-1">{children}</div>
            <Footer />
          </div>
          <CartSheet />
          <Toaster position="top-right" richColors />
        </SmoothScroll>
      </body>
    </html>
  );
}
