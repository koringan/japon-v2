"use client";
import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase, ensureSession, friendlyError, input, button } from "@/lib/supabase";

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
    <main className="mx-auto max-w-sm space-y-4 p-6">
      <h1 className="text-xl font-semibold">Rejoindre le voyage</h1>
      <form onSubmit={join} className="space-y-3">
        <input name="name" required maxLength={40} placeholder="Ton prénom" className={input} />
        <button disabled={busy} className={button}>Rejoindre</button>
      </form>
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </main>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-xl p-6">Chargement…</main>}>
      <Join />
    </Suspense>
  );
}
