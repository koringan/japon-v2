import Link from "next/link";
import Mochi from "@/components/Mochi";

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-16 text-center">
      <Mochi mood="sleepy" className="float w-32" />
      <h1 className="text-3xl after:mx-auto">Page introuvable</h1>
      <p className="text-stone-700">Mochi a cherché partout. Le lien est peut-être périmé ou mal recopié.</p>
      <Link href="/" className="btn-ghost">Retour à l’accueil</Link>
    </main>
  );
}
