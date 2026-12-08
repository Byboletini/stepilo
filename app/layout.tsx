import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./components/orbit-public.css";
import './components/match-score.css';
import './components/workspace-theme.css';
import {cookies} from 'next/headers';
import {isLocale,translate} from '@/lib/i18n';

export async function generateMetadata():Promise<Metadata>{
 const selected=(await cookies()).get('jobelai_language')?.value;const locale=isLocale(selected)?selected:'nb';
 return {
  title: translate(locale,"Hirlo – Hele jobbsøkingen på ett sted"),
  manifest: "/api/manifest?lang="+locale,
  description: translate(locale,"Samle stillinger, CV-er og søknader. Skriv søknadsbrev med AI og send med ett klikk på støttede skjemaer."),
  appleWebApp: {capable:true,title:"Hirlo",statusBarStyle:"default"},
  icons: {
    apple: "/icons/apple-touch-icon.png?v=hirlo-1",
    icon: "/brand/hirlo-orbit-h.png",
    shortcut: "/brand/hirlo-orbit-h.png",
  },
};}

export const viewport:Viewport={width:"device-width",initialScale:1,themeColor:"#676fc2"};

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
