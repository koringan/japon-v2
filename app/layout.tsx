import type { Metadata, Viewport } from "next";
import { preconnect } from "react-dom";
import "@fontsource/shippori-mincho/latin-500.css";
import "@fontsource/shippori-mincho/latin-700.css";
import "@fontsource/zen-kaku-gothic-new/latin-400.css";
import "@fontsource/zen-kaku-gothic-new/latin-500.css";
import "@fontsource/zen-kaku-gothic-new/latin-700.css";
import "@fontsource/zen-kurenaido/latin-400.css";
import "./globals.css";
import SiteHeader from "@/components/SiteHeader";
import Waves from "@/components/Waves";
import { supabaseUrl } from "@/lib/supabase";

export const metadata: Metadata = {
  title: { default: "Japan Trip Planner : préparez votre voyage au Japon à plusieurs", template: "%s · Japan Trip Planner" },
  description: "Chacun propose ses envies, l’IA compose un programme équilibré, la carte et les trajets à pied font le reste. Gratuit, sans compte.",
};

export const viewport: Viewport = { themeColor: "#faf6ee", viewportFit: "cover" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Ouvre la connexion à la base pendant que le JavaScript se charge : la première requête n'a plus à la négocier.
  const db = supabaseUrl();
  if (/^https?:\/\//.test(db)) preconnect(db, { crossOrigin: "anonymous" });
  return (
    <html lang="fr">
      <body className="font-sans antialiased">
        <SiteHeader />
        {children}
        <div className="mt-20">
          <Waves back="fill-sakura-300/30" front="fill-stone-100" />
          <footer className="bg-stone-100 px-6 pb-8 text-center text-sm text-stone-500">
            <p>Les fonctions IA utilisent l’API Gemini de Google. Cartes et adresses : © OpenStreetMap contributors.</p>
          </footer>
        </div>
      </body>
    </html>
  );
}
