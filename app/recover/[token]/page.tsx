"use client";
import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase, ensureSession, friendlyError, button } from "@/lib/supabase";
import Kirby from "@/components/Kirby";

function Recover() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    ensureSession().catch((e) => setError(friendlyError(e.message)));
  }, []);

  async function go() {
    setBusy(true);
    setError("");
    const { data, error } = await supabase().rpc("recover_participant", { p_token: token });
    setBusy(false);
    if (error) setError(friendlyError(error.message));
    else router.push(`/trip/${data}`);
  }

  return (
    <div className="trip-layout">
      <main className="mk-center">
        <div className="mk-center-card">
          <Kirby className="float mx-auto w-24" />
          <h1>Retrouver mon identité</h1>
          <p>Cet appareil prendra ton identité de participant. L&apos;appareil précédent la perdra.</p>
          <div className="mk-stack"><button disabled={busy} className={button} onClick={go}>Reprendre mon identité</button></div>
          {error && <p role="alert" className="mt-3 text-red-700">{error}</p>}
        </div>
      </main>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-sm p-6">Chargement…</main>}>
      <Recover />
    </Suspense>
  );
}
