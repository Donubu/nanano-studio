import type { Metadata } from "next";
import { Archivo, Geist_Mono } from "next/font/google";
import { SessionProvider } from "@/components/providers/session-provider";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { NavigationProvider } from "@/contexts/navigation-context";
import "./globals.css";

// Archivo variable: el eje de ancho (wdth) se usa en los títulos (font-display).
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Puerto Studio",
  description: "Potenciado con Vertex AI",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body
        className={`${archivo.variable} ${geistMono.variable} antialiased`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange
        >
          <SessionProvider>
            <NavigationProvider>{children}</NavigationProvider>
          </SessionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
