"use client";
import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase, ensureSession, friendlyError, input, button } from "@/lib/supabase";
import Kirby from "@/components/Kirby";

function Join() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    ensureSession().catch((e) => setError(friendlyError(e.message)));
  }, []);

  async function join(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = new FormData(e.currentTarget).get("name");
    setBusy(true);
    setError("");
    const { data, error } = await supabase().rpc("join_trip", { p_token: token, p_display_name: name });
    setBusy(false);
    if (error) setError(friendlyError(error.message));
    else router.push(`/trip/${data}`);
  }

  return (
    <div className="trip-layout">
      <main className="mk-center">
        <div className="mk-center-card">
          <Kirby className="float mx-auto w-24" />
          <h1>Rejoindre le voyage</h1>
          <p>Dis-nous comment t’appeler, et les autres te verront dans le carnet.</p>
          <form onSubmit={join}>
            <input name="name" required maxLength={40} placeholder="Ton prénom" aria-label="Ton prénom" className={input} />
            <button disabled={busy} className={button}>Rejoindre</button>
          </form>
          {error && <p role="alert" className="mt-3 text-red-700">{error}</p>}
        </div>
      </main>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-xl p-6">Chargement…</main>}>
      <Join />
    </Suspense>
  );
}
