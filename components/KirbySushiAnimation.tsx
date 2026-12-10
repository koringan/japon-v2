"use client";

export default function KirbySushiAnimation({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 240 180" role="img" aria-label="Kirby aspire un sushi" className={className}
      xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="sushi-kirby-body" cx="34%" cy="24%" r="78%">
          <stop offset="0" stopColor="#ffe8f0" />
          <stop offset=".52" stopColor="#ffafd0" />
          <stop offset="1" stopColor="#ed6fa7" />
        </radialGradient>
        <linearGradient id="sushi-kirby-foot" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#ff718d" /><stop offset="1" stopColor="#cf2857" />
        </linearGradient>
      </defs>

      <ellipse cx="135" cy="164" rx="65" ry="7" fill="#563444" opacity=".12" />
      {/* Feet and body */}
      <ellipse className="sushi-kirby-foot sushi-kirby-foot-left" cx="103" cy="147" rx="27" ry="14"
        transform="rotate(-16 103 147)" fill="url(#sushi-kirby-foot)" stroke="#bd315b" strokeWidth="2" />
      <ellipse className="sushi-kirby-foot sushi-kirby-foot-right" cx="164" cy="147" rx="27" ry="14"
        transform="rotate(16 164 147)" fill="url(#sushi-kirby-foot)" stroke="#bd315b" strokeWidth="2" />
      <g className="kirby-sushi-body">
        <circle cx="135" cy="91" r="59" fill="url(#sushi-kirby-body)" stroke="#d95e91" strokeWidth="2.5" />
        <ellipse cx="111" cy="48" rx="24" ry="11" fill="#fff" opacity=".3" transform="rotate(-25 111 48)" />
        {/* Travel cap */}
        <path d="M99 39q5-23 36-23 28 0 34 25l-8 5h-57Z" fill="#f2c56b" stroke="#9d6834" strokeWidth="2.5" />
        <path d="M94 45q40-9 83 0" fill="none" stroke="#9d6834" strokeWidth="4" strokeLinecap="round" />
        {/* Eyes */}
        <g className="kirby-sushi-eyes">
          <ellipse cx="118" cy="88" rx="7.5" ry="16" fill="#153d70" />
          <ellipse cx="153" cy="88" rx="7.5" ry="16" fill="#153d70" />
          <ellipse cx="116" cy="81" rx="3" ry="5" fill="#fff" />
          <ellipse cx="151" cy="81" rx="3" ry="5" fill="#fff" />
        </g>
        <ellipse cx="91" cy="108" rx="11" ry="6" fill="#f05b91" opacity=".85" />
        <ellipse cx="179" cy="108" rx="11" ry="6" fill="#f05b91" opacity=".85" />
        <g className="kirby-sushi-mouth">
          <ellipse cx="136" cy="119" rx="5" ry="6" fill="#8b294c" />
          <path d="M127 115q9-8 18 0" fill="none" stroke="#8b294c" strokeWidth="2" strokeLinecap="round" />
        </g>
      </g>
      {/* Sushi passe au premier plan puis disparaît dans la bouche ouverte. */}
      {/* Sushi: il attend, tremble, puis est aspiré jusqu'à la bouche. */}
      <g className="kirby-sushi">
        <ellipse cx="0" cy="8" rx="23" ry="13" fill="#fffdf5" stroke="#d7c8b7" strokeWidth="2" />
        <path d="M-22 4q3-16 22-16T22 4q-9 8-22 8T-22 4Z" fill="#f28b75" stroke="#c85f55" strokeWidth="2" />
        <path d="M-13-5q13-8 25 0" fill="none" stroke="#ffd4a8" strokeWidth="4" strokeLinecap="round" />
        <path d="M-22 8q22 9 44 0" fill="none" stroke="#222" strokeWidth="5" />
        <path d="M-5-8q5-3 10 0" fill="none" stroke="#fff4e8" strokeWidth="2" strokeLinecap="round" />
      </g>

      <path className="kirby-sushi-arm" d="M83 101q-25-10-28 9 3 12 22 10" fill="#f59ac1" stroke="#d95e91" strokeWidth="2.5" />
      <path d="M185 102q22-9 24 8-3 13-22 10" fill="#f59ac1" stroke="#d95e91" strokeWidth="2.5" />
      <g className="kirby-sushi-sparkles" fill="#f0b84f">
        <path d="M34 61l3 8 8 3-8 3-3 8-3-8-8-3 8-3Z" />
        <path d="M57 39l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" />
      </g>
      <g className="kirby-sushi-puff" fill="none" stroke="#e9a1b7" strokeWidth="3" strokeLinecap="round">
        <path d="M193 65q10-8 17 0" /><path d="M199 77q8-5 13 1" />
      </g>
    </svg>
  );
}
