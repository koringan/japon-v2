import { useId } from "react";

type Mood = "happy" | "sleepy" | "wow" | "celebrate";
type Outfit = "classic" | "traveler" | "assistant" | "heart" | "add";

export default function Kirby({ mood = "happy", outfit = "classic", className = "" }: {
  mood?: Mood; outfit?: Outfit; className?: string;
}) {
  const id = useId().replace(/:/g, "");
  const sleepy = mood === "sleepy";
  const wow = mood === "wow";

  return (
    <svg viewBox="0 0 160 144" role="img" aria-label="Kirby" className={className}
      xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id={`body-${id}`} cx="35%" cy="24%" r="78%">
          <stop offset="0" stopColor="#ffe0ed" />
          <stop offset=".48" stopColor="#ffafd0" />
          <stop offset="1" stopColor="#ed6fa7" />
        </radialGradient>
        <linearGradient id={`feet-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#ff718d" />
          <stop offset="1" stopColor="#cf2857" />
        </linearGradient>
      </defs>

      <ellipse cx="80" cy="134" rx="49" ry="6" fill="#563444" opacity=".12" />

      {/* Backpack, behind Kirby */}
      {outfit === "traveler" && (
        <g stroke="#873d36" strokeWidth="2.5" strokeLinejoin="round">
          <path d="M119 65q23-7 26 12l-4 34q-13 9-27-1Z" fill="#c94e45" />
          <path d="M124 75q10-8 17 0v13h-17Z" fill="#f3c66e" />
          <path d="M126 98h13" stroke="#f3c66e" />
        </g>
      )}

      {/* Little arms */}
      <path className="kirby-arm kirby-arm-left" d="M39 79Q15 70 17 91q4 15 26 10" fill="#f59ac1" stroke="#d95e91" strokeWidth="2.5" />
      <path className="kirby-arm kirby-arm-right" d="M121 79q24-9 22 12-4 15-26 10" fill="#f59ac1" stroke="#d95e91" strokeWidth="2.5" />

      {/* Feet, partially tucked under the body */}
      <ellipse className="kirby-foot kirby-foot-left" cx="52" cy="119" rx="25" ry="13" transform="rotate(-18 52 119)"
        fill={`url(#feet-${id})`} stroke="#bd315b" strokeWidth="2" />
      <ellipse className="kirby-foot kirby-foot-right" cx="108" cy="119" rx="25" ry="13" transform="rotate(18 108 119)"
        fill={`url(#feet-${id})`} stroke="#bd315b" strokeWidth="2" />

      {/* Round, soft body */}
      <circle className="kirby-body" cx="80" cy="73" r="55" fill={`url(#body-${id})`} stroke="#d95e91" strokeWidth="2.5" />
      <ellipse cx="57" cy="34" rx="22" ry="11" fill="#fff" opacity=".28" transform="rotate(-28 57 34)" />

      {/* Face: tall blue oval eyes, highlights, blush and tiny smile */}
      {sleepy ? (
        <g fill="none" stroke="#17385f" strokeWidth="4" strokeLinecap="round">
          <path d="M54 72q9 10 18 0" />
          <path d="M88 72q9 10 18 0" />
        </g>
      ) : (
        <g>
          <ellipse cx="64" cy="69" rx="7.5" ry="16" fill="#153d70" />
          <ellipse cx="96" cy="69" rx="7.5" ry="16" fill="#153d70" />
          <ellipse cx="62" cy="62" rx="3" ry="5" fill="#fff" />
          <ellipse cx="94" cy="62" rx="3" ry="5" fill="#fff" />
          <ellipse cx="64" cy="81" rx="4" ry="2.5" fill="#142d50" />
          <ellipse cx="96" cy="81" rx="4" ry="2.5" fill="#142d50" />
        </g>
      )}
      <ellipse cx="39" cy="88" rx="11" ry="6" fill="#f05b91" opacity=".85" />
      <ellipse cx="121" cy="88" rx="11" ry="6" fill="#f05b91" opacity=".85" />
      {wow
        ? <ellipse cx="80" cy="99" rx="5" ry="7" fill="#8b294c" />
        : <path d="M73 96q7 9 14 0" fill="none" stroke="#8b294c" strokeWidth="2.8" strokeLinecap="round" />}

      {/* Small outfit details, kept clear of Kirby's face */}
      {outfit === "traveler" && (
        <g strokeLinejoin="round">
          <path d="M48 22q4-18 31-18 26 0 32 19l-7 5H53Z" fill="#f2c56b" stroke="#9d6834" strokeWidth="2" />
          <path d="M45 27q34-8 72 0" fill="none" stroke="#9d6834" strokeWidth="4" strokeLinecap="round" />
          <path d="M72 12h16" stroke="#b8321a" strokeWidth="3" strokeLinecap="round" />
        </g>
      )}
      {outfit === "assistant" && (
        <g>
          <path d="M53 29q27-20 54 0" fill="none" stroke="#b8321a" strokeWidth="8" strokeLinecap="round" />
          <circle cx="80" cy="19" r="5" fill="#f5cf7a" stroke="#8f2512" strokeWidth="1.5" />
        </g>
      )}
      {outfit === "heart" && (
        <path d="M80 27C63 12 49 32 80 53 111 32 97 12 80 27Z"
          fill="#e84f78" stroke="#b8321a" strokeWidth="2" />
      )}
      {outfit === "add" && (
        <g transform="translate(125 30)">
          <circle r="16" fill="#fffdf8" stroke="#d95f91" strokeWidth="2.5" />
          <path d="M0-8V8M-8 0H8" stroke="#b8321a" strokeWidth="3.5" strokeLinecap="round" />
        </g>
      )}
      {mood === "celebrate" && (
        <g fill="#f4bf55" stroke="#d69a30" strokeWidth="1.5">
          <path d="M12 35l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" />
          <path d="M145 48l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" />
          <path d="M19 105l2 4 4 2-4 2-2 4-2-4-4-2 4-2Z" />
        </g>
      )}
    </svg>
  );
}
