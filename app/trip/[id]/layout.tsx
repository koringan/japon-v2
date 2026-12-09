import { Suspense } from "react";
import TripNav from "@/components/TripNav";
import ToriiMark from "@/components/ToriiMark";

export default function TripLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="trip-layout pb-20 sm:pb-0">
      <div aria-hidden="true" className="mx-auto flex max-w-5xl justify-end px-6 pt-1 opacity-70">
        <ToriiMark className="h-7 w-10" />
      </div>
      <Suspense fallback={null}>
        <TripNav />
      </Suspense>
      <div className="trip-content">{children}</div>
    </div>
  );
}
