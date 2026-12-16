import Image from "next/image";

// Torii et vagues en pied de page, comme sur l'accueil du voyage.
export default function PageFooterArt() {
  return (
    <div className="mk-footer-art mk-footer-page" aria-hidden="true">
      <Image src="/home/torii.jpg" alt="" width={240} height={146} className="mk-torii" />
      <Image src="/home/waves.jpg" alt="" width={1536} height={74} className="mk-waves" />
    </div>
  );
}
