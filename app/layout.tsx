import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Image to Video Converter",
  description: "Generate a smooth video from a single image directly in your browser."
};

export default function RootLayout({
  children
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
