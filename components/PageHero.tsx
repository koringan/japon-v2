import Image from "next/image";

// Bannière illustrée de l'accueil du voyage, reprise sur les autres pages (mêmes images, mêmes styles mk-*).
export default function PageHero({ title, subtitle, full = false }: { title: string; subtitle?: string; full?: boolean }) {
  return (
    <section className={`mk-hero mk-hero-page${full ? " mk-hero-full" : ""}`}>
      <Image src="/home/hero.jpg" alt="" width={1536} height={354} priority sizes="100vw" className="mk-hero-img" />
      <div className="mk-hero-copy">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
    </section>
  );
}
