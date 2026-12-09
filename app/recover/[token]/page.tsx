"use client";
import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase, ensureSession, friendlyError, button } from "@/lib/supabase";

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
    <main className="mx-auto max-w-sm space-y-4 p-6">
      <h1 className="text-xl font-semibold">Retrouver mon identité</h1>
      <p className="text-sm">Cet appareil prendra ton identité de participant. L&apos;appareil précédent la perdra.</p>
      <button disabled={busy} className={button} onClick={go}>Reprendre mon identité</button>
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </main>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-sm p-6">Chargement…</main>}>
      <Recover />
    </Suspense>
  );
}
