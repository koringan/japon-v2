import type { Metadata } from "next";
import { Suspense } from "react";
import TripNav from "@/components/TripNav";

// Voyage privé : jamais dans les moteurs de recherche. Le modèle de titre doit être répété pour s'appliquer aux sous-pages.
export const metadata: Metadata = {
  title: { default: "Mon voyage", template: "%s · Japan Trip Planner" },
  robots: { index: false, follow: false },
};

export default function TripLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="trip-layout pb-20 sm:pb-0">
      <Suspense fallback={null}>
        <TripNav />
      </Suspense>
      <div className="trip-content">{children}</div>
    </div>
  );
}
