import Link from "next/link";
import Kirby from "@/components/Kirby";

export default function NotFound() {
  return (
    <div className="trip-layout">
      <main className="mk-center">
        <div className="mk-center-card">
          <Kirby className="float mx-auto w-28" />
          <h1>Page introuvable</h1>
          <p>Kirby a cherché partout. Le lien est peut-être périmé ou mal recopié.</p>
          <div className="mk-stack"><Link href="/" className="btn-ghost">Retour à l’accueil</Link></div>
        </div>
      </main>
    </div>
  );
}
