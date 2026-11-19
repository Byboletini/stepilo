import type { Metadata, Viewport } from "next";
import "./globals.css";
import './components/match-score.css';
import {cookies} from 'next/headers';
import {isLocale,translate} from '@/lib/i18n';

export async function generateMetadata():Promise<Metadata>{
 const selected=(await cookies()).get('jobelai_language')?.value;const locale=isLocale(selected)?selected:'nb';
 return {
  title: translate(locale,"Stepilo — Ditt neste kapittel"),
  manifest: "/api/manifest?lang="+locale,
  description: translate(locale,"Nettsted og app for enklere jobbsøking."),
  appleWebApp: {capable:true,title:"Stepilo",statusBarStyle:"default"},
  icons: {
    apple: "/icons/apple-touch-icon.png",
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};}

export const viewport:Viewport={width:"device-width",initialScale:1,themeColor:"#224a3a"};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const selected=(await cookies()).get('jobelai_language')?.value;
  const locale=isLocale(selected)?selected:'nb';
  return (
    <html lang={locale}>
      <body className="antialiased">{children}</body>
    </html>
  );
}
