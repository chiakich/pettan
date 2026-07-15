import type { Metadata } from "next";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "pettan ぺったん",
  description: "上傳貼紙,排出你的貼紙自介頁",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // pettan is dark-only, so the color-mode class is baked in statically.
    <html lang="zh-Hant" className="dark">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
