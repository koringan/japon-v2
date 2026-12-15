import Image from "next/image";

type Mood = "happy" | "sleepy" | "wow" | "celebrate";
type Outfit = "classic" | "traveler" | "assistant" | "heart" | "add";

// Les Kirby du site reprennent ceux de la maquette fournie (usage privé) :
// la pose « en balade » de la bannière (outfit="traveler") et la pose assise pour tout le reste.
export default function Kirby({ outfit = "classic", className = "" }: { mood?: Mood; outfit?: Outfit; className?: string }) {
  const run = outfit === "traveler";
  return (
    <Image src={run ? "/home/kirby-run.png" : "/home/kirby-sit.png"} alt="Kirby" width={run ? 229 : 174} height={run ? 223 : 173}
      className={className} style={{ height: "auto" }} />
  );
}
