import { Suspense } from "react";
import TripNav from "@/components/TripNav";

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
