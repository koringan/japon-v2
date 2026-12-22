"use client";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase, ensureSession, friendlyError, input, button } from "@/lib/supabase";
import ErrorToast from "@/components/ErrorToast";
import DayStrip, { dayAnchor } from "@/components/DayStrip";
import { cityColors } from "@/lib/cityColors";
import DayCard from "@/components/DayCard";
import ProgramEditor from "@/components/ProgramEditor";
import PageHero from "@/components/PageHero";
import PageFooterArt from "@/components/PageFooterArt";
import { cacheGet, useCacheSnapshot } from "@/lib/pageCache";
import { apiPost } from "@/lib/api";
import { datesBetween } from "@/lib/itinerary";
import { fetchVersionContent } from "@/lib/versionContent";

const SLOTS = [["matin", "Matin"], ["midi", "Midi"], ["apres_midi", "Après-midi"], ["soir", "Soirée"]] as const;

type Summary = {
  fairness?: { name: string; essential: number; retained: number }[];
  unplaced?: { name: string; reason: string; alternative: string | null }[];
  conflicts?: string[];
  notes?: string | null;
};
type Version = { id: string; version_no: number; label: string | null; created_at: string; summary: Summary };
type Day = { id: string; day_date: string; city: string | null; notes: string | null };
type Item = {
  id: string; day_id: string; activity_id: string | null; slot: string; title: string; duration_min: number | null;
  duration_source: string; budget_eur: number | null; notes: string | null;
};

type ActInfo = { name: string; city: string | null; place: string | null; category: string; status: string; manual?: { lat: number; lon: number } };

type TripInfo = { arrival_place?: string | null; departure_place?: string | null; start_date?: string | null; end_date?: string | null };
type GenerateReply = { version_id: string; cached?: boolean; updated?: boolean; unchanged?: boolean; added?: number; remaining?: number; unplaceable?: number };

type Leg = { from: string; to: string; km: number; minutes: number | null };
const ORDER: string[] = SLOTS.map(([k]) => k);

function pairsOf(its: Item[]) {
  const seq = [...its].sort((a, b) => ORDER.indexOf(a.slot) - ORDER.indexOf(b.slot)).filter((i) => i.activity_id);
  const out: { from: Item; to: Item }[] = [];
  for (let n = 1; n < seq.length; n++) if (seq[n - 1].activity_id !== seq[n].activity_id) out.push({ from: seq[n - 1], to: seq[n] });
  return out;
}

// Jours et créneaux en une requête (voir lib/versionContent.ts).
async function fetchVersion(vid: string) {
  const { days, items } = await fetchVersionContent<Day, Item>(supabase(), vid, "id,day_date,city,notes", "*");
  return { days, items };
}

// Ne remplace pas un tableau par une copie identique : évite de recalculer les trajets à chaque rafraîchissement.
const same = <T,>(a: T, b: T) => (JSON.stringify(a) === JSON.stringify(b) ? a : b);

type Snapshot = {
  versions: Version[]; selected: string | null; days: Day[]; items: Item[]; acts: Record<string, ActInfo>;
  trip: TripInfo | null;
  geo: { acts: number; located: number }; legs: Record<string, Leg>; canDelete: boolean;
};

function flat(ds: Day[], its: Item[]) {
  return its.map((i) => {
    const d = ds.find((x) => x.id === i.day_id);
    const date = d ? new Date(d.day_date + "T00:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "?";
    return { k: `${d?.day_date}|${i.slot}|${i.title}`, title: i.title, where: `${date}, ${SLOTS.find(([k]) => k === i.slot)?.[1] ?? i.slot}` };
  });
}

function Programme() {
  const { id } = useParams<{ id: string }>();
  // Données déjà vues pendant la session : affichées tout de suite, puis rafraîchies.
  const [seen] = useState(() => cacheGet<Snapshot>(`programme:${id}`));
  const [versionsLoaded, setVersionsLoaded] = useState(Boolean(seen));
  const [versions, setVersions] = useState<Version[]>(seen?.versions ?? []);
  const [selected, setSelected] = useState<string | null>(seen?.selected ?? null);
  const [days, setDays] = useState<Day[]>(seen?.days ?? []);
  const [items, setItems] = useState<Item[]>(seen?.items ?? []);
  const [constraints, setConstraints] = useState("");
  const [busy, setBusy] = useState(false);
  const [cached, setCached] = useState(false);
  const [note, setNote] = useState("");
  const [cmpId, setCmpId] = useState("");
  const [acts, setActs] = useState<Record<string, ActInfo>>(seen?.acts ?? {});
  const [trip, setTrip] = useState<TripInfo | null>(seen?.trip ?? null);
  const [geo, setGeo] = useState(seen?.geo ?? { acts: 0, located: 0 });
  const [legs, setLegs] = useState<Record<string, Leg>>(seen?.legs ?? {});
  const [cmp, setCmp] = useState<{ days: Day[]; items: Item[] } | null>(null);
  const [error, setError] = useState("");
  const [canDelete, setCanDelete] = useState(seen?.canDelete ?? false);
  const [editing, setEditing] = useState(false);
  // Version dont `days` et `items` sont le contenu : pendant un changement de version, ce n'est pas encore celle choisie.
  const [contentOf, setContentOf] = useState<string | null>(seen?.selected ?? null);
  const latest = useRef<string | null>(seen?.versions[0]?.id ?? null);
  const editingNow = useRef(false);
  useEffect(() => { editingNow.current = editing; });
  // Contraintes telles qu'enregistrées en base ; null tant qu'elles n'ont pas été lues.
  const savedConstraints = useRef<string | null>(null);

  const loadVersions = useCallback(async () => {
    const { data, error } = await supabase().from("itinerary_versions").select("*").eq("trip_id", id).order("version_no", { ascending: false });
    if (error) return setError(friendlyError(error.message));
    const next = data ?? [];
    setVersions(next);
    setVersionsLoaded(true);
    // On suit la dernière version (celle que l'assistant ou un autre participant vient d'enregistrer), sauf si une version
    // plus ancienne a été choisie exprès ou si une modification est en cours.
    const newest = next[0]?.id ?? null, before = latest.current, stay = editingNow.current;
    latest.current = newest;
    setSelected((cur) => cur && next.some((v) => v.id === cur) && (cur !== before || stay) ? cur : newest);
  }, [id]);

  useEffect(() => {
    const sb = supabase();
    let ch: RealtimeChannel | undefined;
    ensureSession()
      .then(async (session) => {
        // Le rôle et la liste des versions partent ensemble (avant : l'un après l'autre).
        loadVersions();
        sb.from("participants").select("role").eq("trip_id", id).eq("user_id", session.user.id).maybeSingle()
          .then(({ data: participant }) => setCanDelete(participant?.role === "owner"));
        Promise.all([
          sb.from("activities").select("id", { count: "exact", head: true }).eq("trip_id", id),
          sb.from("locations").select("activity_id", { count: "exact", head: true }).eq("trip_id", id),
        ]).then(([a, l]) => setGeo({ acts: a.count ?? 0, located: l.count ?? 0 }));
        ch = sb.channel(`prog-${id}`)
          .on("postgres_changes", { event: "*", schema: "public", table: "itinerary_versions", filter: `trip_id=eq.${id}` }, loadVersions)
          .subscribe();
      })
      .catch((e) => setError(friendlyError(e.message)));
    return () => {
      if (ch) sb.removeChannel(ch);
    };
  }, [id, loadVersions]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    fetchVersionContent<Day, Item>(supabase(), selected, "id,day_date,city,notes", "*").then((r) => {
      if (!active) return;
      if (r.error) return setError(friendlyError(r.error.message));
      setDays((cur) => same(cur, r.days));
      setItems((cur) => same(cur, r.items));
      setContentOf(selected);
    });
    return () => { active = false; };
  }, [selected]);

  useCacheSnapshot(`programme:${id}`, { versions, selected, days, items, acts, trip, geo, legs, canDelete } satisfies Snapshot, versionsLoaded && contentOf === selected);

  useEffect(() => {
    const all = days.flatMap((d) => pairsOf(items.filter((i) => i.day_id === d.id))).slice(0, 200);
    if (all.length === 0) return;
    let active = true;
    (async () => {
      const acc: Record<string, Leg> = {};
      const keyOf = (p: { from: { activity_id: string | null }; to: { activity_id: string | null } }) => `${p.from.activity_id}>${p.to.activity_id}`;
      let todo = all;
      // Le serveur calcule au plus ~40 s de trajets par appel (1 requête/s côté OSRM) : on rappelle pour la suite,
      // en n'envoyant que les paires encore sans résultat, et on affiche les temps au fur et à mesure.
      for (let round = 0; round < 8 && todo.length > 0 && active; round++) {
        const out = await apiPost<{ legs: Leg[]; remaining: number }>(id, "travel", { pairs: todo.map((p) => ({ from: p.from.activity_id, to: p.to.activity_id })) });
        if (!active) return;
        for (const l of out.legs) acc[`${l.from}>${l.to}`] = l;
        setLegs({ ...acc });
        if (!out.remaining || out.legs.length === 0) return;
        todo = todo.filter((p) => !acc[keyOf(p)]);
      }
    })().catch(() => {});
    return () => { active = false; };
  }, [days, items, id]);

  useEffect(() => {
    if (cmpId) fetchVersion(cmpId).then(setCmp);
  }, [cmpId]);

  async function deleteVersion() {
    if (!current) return;
    if (!confirm(`Supprimer définitivement la version ${current.version_no} du programme pour tous les participants ?`)) return;
    setBusy(true);
    setError("");
    const { error } = await supabase().rpc("delete_itinerary_version", {
      p_trip_id: id,
      p_version_id: current.id,
    });
    setBusy(false);
    if (error) return setError(friendlyError(error.message));
    setCmpId("");
    setCmp(null);
    setDays([]);
    setItems([]);
    await loadVersions();
  }

  async function restore() {
    if (!current) return;
    setBusy(true);
    setError("");
    const payload = days.map((d) => ({
      date: d.day_date, city: d.city, notes: d.notes,
      items: items.filter((i) => i.day_id === d.id).map((i) => ({
        slot: i.slot, activity_id: i.activity_id, title: i.title, duration_min: i.duration_min,
        duration_source: i.duration_source, budget_eur: i.budget_eur, notes: i.notes,
      })),
    }));
    const { data, error } = await supabase().rpc("save_itinerary", {
      p_trip_id: id, p_label: `Restauration de la version ${current.version_no}`, p_source: "restore",
      p_summary: current.summary, p_days: payload,
    });
    setBusy(false);
    if (error) return setError(friendlyError(error.message));
    await loadVersions();
    setSelected(data);
  }

  useEffect(() => {
    const sb = supabase();
    ensureSession().then(async () => {
      const [a, l, t] = await Promise.all([
        sb.from("activities").select("id,name,city,place,category,status").eq("trip_id", id),
        sb.from("locations").select("activity_id,lat,lon,source").eq("trip_id", id),
        sb.from("trips").select("*").eq("id", id).maybeSingle(),
      ]);
      const m: Record<string, ActInfo> = {};
      for (const x of a.data ?? []) m[x.id] = { name: x.name, city: x.city, place: x.place, category: x.category, status: x.status };
      for (const x of l.data ?? []) if (x.source === "manual" && m[x.activity_id]) m[x.activity_id].manual = { lat: x.lat, lon: x.lon };
      setActs(m);
      setTrip(t.data);
      // Contraintes enregistrées avec le voyage (migration 0011) : on les remet dans le champ sans écraser une saisie en cours.
      if (t.data) savedConstraints.current = t.data.constraints ?? "";
      if (typeof t.data?.constraints === "string") setConstraints((cur) => cur || t.data.constraints);
    }).catch(() => {});
  }, [id]);

  // Enregistre les contraintes pour tous les participants. Sans la migration 0011, l'appel échoue sans gêner : le texte
  // reste envoyé avec chaque génération.
  async function saveConstraints() {
    // Rien à enregistrer si le texte n'a pas changé, ni si le champ est vide parce que la base n'a pas encore répondu
    // (sinon un simple passage dans le champ effaçait les contraintes du groupe).
    if (constraints === (savedConstraints.current ?? "")) return;
    const before = savedConstraints.current;
    savedConstraints.current = constraints;
    const { error } = await supabase().rpc("set_trip_constraints", { p_trip_id: id, p_constraints: constraints });
    if (error) {
      savedConstraints.current = before;
      console.warn("Contraintes non enregistrées :", error.message);
    }
  }

  async function generate(force: boolean, fresh = false) {
    setBusy(true);
    setError("");
    setNote("");
    saveConstraints();
    try {
      const out = await apiPost<GenerateReply>(id, "generate", { constraints, force, fresh });
      await loadVersions();
      setSelected(out.version_id);
      setCached(!!out.cached);
      const added = out.added ?? 0;
      if (out.updated) setNote(`${added} envie${added > 1 ? "s" : ""} ajoutée${added > 1 ? "s" : ""} au programme (nouvelle version, l'ancienne reste restaurable).${out.remaining ? ` ${out.remaining} n'${out.remaining > 1 ? "ont" : "a"} pas trouvé de place.` : ""}`);
      else if (out.unchanged) setNote(out.unplaceable ? "Aucune place raisonnable trouvée pour les nouvelles envies : place-les à la main ou repars de zéro." : "Le programme est déjà à jour : toutes les envies y sont placées.");
    } catch (e) {
      setError(friendlyError((e as Error).message));
    }
    setBusy(false);
  }

  const current = versions.find((v) => v.id === selected);
  const s = current?.summary ?? {};
  const ready = contentOf === selected;
  // Dates du voyage modifiées après la génération : le programme ne les suit pas tout seul.
  const tripDates = datesBetween(trip?.start_date, trip?.end_date);
  const missingDays = tripDates.filter((x) => !days.some((d) => d.day_date === x)).length;
  const extraDays = tripDates.length ? days.filter((d) => !tripDates.includes(d.day_date)).length : 0;
  const offDates = ready && selected === versions[0]?.id && days.length > 0 && missingDays + extraDays > 0;
  const colorOf = cityColors(days.map((d) => d.city));
  const showDays = Boolean(current) && ready && !editing;
  // Lien direct vers une journée (#jour-AAAA-MM-JJ) : les journées arrivent après la page, le navigateur ne peut pas y aller seul.
  const jumped = useRef("");
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (!showDays || !hash.startsWith("jour-") || jumped.current === hash) return;
    const el = document.getElementById(hash);
    if (!el) return;
    jumped.current = hash;
    el.scrollIntoView();
  });
  const other = cmpId ? cmp : null;
  const A = other ? flat(other.days, other.items) : [];
  const B = flat(days, items);
  const inA = new Set(A.map((x) => x.k));
  const inB = new Set(B.map((x) => x.k));
  const onlyA = A.filter((x) => !inB.has(x.k));
  const onlyB = B.filter((x) => !inA.has(x.k));
  const moved = onlyB.filter((b) => onlyA.some((a) => a.title === b.title));
  const added = onlyB.filter((b) => !moved.includes(b));
  const removed = onlyA.filter((a) => !onlyB.some((b) => b.title === a.title));

  return (
    <>
    <PageHero title="Programme" subtitle={current ? `Version ${current.version_no} ${ready ? ` · ${days.length} jour${days.length > 1 ? "s" : ""}` : ""}` : "Votre voyage, jour après jour"} />
    <main className="scrapbook-page scrapbook-programme mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <Link href={`/trip/${id}`} className="mk-back">← Retour au voyage</Link>
      {showDays && days.length > 1 && <DayStrip days={days} />}
      <section className="trip-panel space-y-3 p-4 sm:p-5">
        <textarea value={constraints} aria-label="Contraintes pour l'IA" maxLength={1500} onChange={(e) => setConstraints(e.target.value)} onBlur={saveConstraints} className={input}
          placeholder="Contraintes pour l'IA (ex. : Tokyo du 3 au 7 puis Kyoto, rythme tranquille, pas de réveil avant 9 h)" />
        <button disabled={busy} className={button} onClick={() => generate(false)}>
          {busy ? "Un instant…" : versions.length > 0 ? "Actualiser le programme" : "Générer le programme"}
        </button>
        {versions.length > 0 && (
          <p className="text-sm text-stone-600">
            L&apos;actualisation conserve votre programme et y place seulement les nouvelles envies.{" "}
            <button className="underline" onClick={() => { if (confirm("Repartir de zéro crée un programme entièrement nouveau (l'ancien reste dans les versions). Continuer ?")) generate(false, true); }}>Repartir de zéro</button>
          </p>
        )}
        {note && <p role="status" className="text-sm">{note}</p>}
        {offDates && (
          <p className="text-sm text-red-800">
            Le programme ne correspond plus aux dates du voyage
            {" "}({[missingDays && `${missingDays} jour${missingDays > 1 ? "s" : ""} à remplir`, extraDays && `${extraDays} jour${extraDays > 1 ? "s" : ""} hors du voyage`].filter(Boolean).join(", ")}) :
            {" "}ajuste-le avec « Modifier le programme », ou repars de zéro.
          </p>
        )}
        {geo.acts > geo.located && (
          <p className="text-sm text-red-800">
            {geo.acts - geo.located} envie(s) sans position : le regroupement par proximité sera moins précis.{" "}
            <Link href={`/trip/${id}/carte`} className="underline">Géolocaliser sur la carte</Link>
          </p>
        )}
        {cached && (
          <p className="text-sm">
            Rien n&apos;a changé depuis la dernière génération : version existante affichée.{" "}
            <button className="underline" onClick={() => generate(true, true)}>Régénérer quand même</button>
          </p>
        )}
      </section>
      <ErrorToast message={error} onClose={() => setError("")} />
      {versions.length > 0 && (
        <select value={selected ?? ""} onChange={(e) => { setSelected(e.target.value); setCached(false); setCmpId(""); setEditing(false); }} className={input} aria-label="Version">
          {versions.map((v) => (
            <option key={v.id} value={v.id}>Version {v.version_no} · {v.label} · {new Date(v.created_at).toLocaleString("fr-FR")}</option>
          ))}
        </select>
      )}
      {canDelete && current && (
        <div className="flex justify-end">
          <button disabled={busy} className="text-sm text-red-700 underline" onClick={deleteVersion}>Supprimer cette génération</button>
        </div>
      )}
      {current && ready && !editing && selected === versions[0]?.id && days.length > 0 && (
        <div className="flex justify-end">
          <button className={button} onClick={() => setEditing(true)}>Modifier le programme</button>
        </div>
      )}
      {versions.length > 1 && current && (
        <div className="flex flex-wrap gap-3">
          <select value={cmpId} onChange={(e) => setCmpId(e.target.value)} className={input} aria-label="Comparer avec">
            <option value="">Comparer avec une autre version…</option>
            {versions.filter((v) => v.id !== selected).map((v) => <option key={v.id} value={v.id}>Version {v.version_no}</option>)}
          </select>
          {selected !== versions[0].id && (
            <button disabled={busy || !ready} className={button} onClick={restore}>Restaurer cette version</button>
          )}
        </div>
      )}
      {current && (
        <>
          {!ready && <p role="status">Chargement de cette version…</p>}
          {ready && other && (
            <section className="trip-card space-y-1 p-4 text-sm">
              <h2 className="font-medium">Changements par rapport à la version {versions.find((v) => v.id === cmpId)?.version_no}</h2>
              {added.map((x, n) => <p key={"a" + n}>Ajoutée : {x.title} ({x.where})</p>)}
              {removed.map((x, n) => <p key={"r" + n}>Retirée : {x.title} ({x.where})</p>)}
              {moved.map((b, n) => <p key={"m" + n}>Déplacée : {b.title}, de {onlyA.find((a) => a.title === b.title)?.where} à {b.where}</p>)}
              {added.length + removed.length + moved.length === 0 && <p>Aucune différence.</p>}
            </section>
          )}
          <section className="trip-card space-y-1 p-4 text-sm">
            <h2 className="font-medium">Équité (indispensables retenus)</h2>
            {(s.fairness ?? []).map((f) => (
              <p key={f.name}>
                {f.name} : {f.essential ? `${f.retained}/${f.essential} (${Math.round((100 * f.retained) / f.essential)} %)` : "aucun indispensable"}
              </p>
            ))}
            {(s.unplaced ?? []).length > 0 && <h3 className="pt-2 font-medium">Non placées</h3>}
            {(s.unplaced ?? []).map((u) => (
              <p key={u.name}>{u.name} : {u.reason}{u.alternative && ` Alternative : ${u.alternative}`}</p>
            ))}
            {(s.conflicts ?? []).length > 0 && <h3 className="pt-2 font-medium">Désaccords</h3>}
            {(s.conflicts ?? []).map((c) => <p key={c}>{c}</p>)}
            {s.notes && <p className="pt-2 opacity-70">{s.notes}</p>}
          </section>
          {editing && (
            <ProgramEditor tripId={id} days={days} items={items} summary={current.summary as Record<string, unknown>} latestVersionId={current.id}
              tripStart={trip?.start_date} tripEnd={trip?.end_date}
              onCancel={() => setEditing(false)}
              onSaved={async (versionId) => {
                await loadVersions();
                setSelected(versionId);
                setEditing(false);
                setCached(false);
                setNote("Programme modifié : nouvelle version « Modification manuelle » (l'ancienne reste dans l'historique).");
              }} />
          )}
          {!editing && ready && days.map((d, idx) => (
            <div key={d.id} id={dayAnchor(d.day_date)} className="day-anchor">
            <DayCard index={idx + 1} date={d.day_date} city={d.city} notes={d.notes}
              items={items.filter((i) => i.day_id === d.id)} prevCity={idx > 0 ? days[idx - 1].city : null}
              acts={acts} legs={legs} arrival={trip?.arrival_place} departure={trip?.departure_place}
              isFirst={idx === 0} isLast={idx === days.length - 1} tripId={id} cityColor={colorOf(d.city)} />
            </div>
          ))}
          <p className="text-sm opacity-70">
            Les trajets à pied (moins de 3 km) sont calculés avec OpenStreetMap quand les deux lieux sont géolocalisés. Les liens « Itinéraire en transports » ouvrent Google Maps, qui calcule métro et train pour l&apos;heure du clic : le site ne les calcule pas lui-même. Horaires d&apos;ouverture : voir la carte. Les durées « estimé » viennent de l&apos;IA.
          </p>
        </>
      )}
    </main>
    <PageFooterArt />
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<><PageHero title="Programme" /><main className="mx-auto max-w-2xl p-6">Chargement…</main></>}>
      <Programme />
    </Suspense>
  );
}
