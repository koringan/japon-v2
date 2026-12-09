type Mood = "happy" | "sleepy" | "wow";

// Mochi est une mascotte originale : petite boule rose inspirée des porte-bonheur japonais.
export default function Mochi({ mood = "happy", className = "" }: { mood?: Mood; className?: string }) {
  return (
    <svg viewBox="0 0 120 108" role="img" aria-label="Mochi, la mascotte" className={className}>
      <ellipse cx="60" cy="99" rx="34" ry="5.5" fill="#221d17" opacity=".12" />
      <path d="M22 69q-12 5-10 14 8 7 19-2M98 69q12 5 10 14-8 7-19-2" fill="#f3a5b8" stroke="#d97896" strokeWidth="2" />
      <ellipse cx="60" cy="59" rx="43" ry="37" fill="#f6a9bd" stroke="#d97896" strokeWidth="2.5" />
      <ellipse cx="43" cy="38" rx="13" ry="7" fill="#fff" opacity=".24" transform="rotate(-25 43 38)" />
      {mood === "sleepy" ? (
        <g fill="none" stroke="#39232c" strokeWidth="2.8" strokeLinecap="round">
          <path d="M39 57q7 6 14 0M67 57q7 6 14 0" />
        </g>
      ) : (
        <g fill="#39232c">
          <ellipse cx="46" cy="55" rx="3.7" ry="5.6" />
          <ellipse cx="74" cy="55" rx="3.7" ry="5.6" />
          <circle cx="47.2" cy="53" r="1.3" fill="#fff" />
          <circle cx="75.2" cy="53" r="1.3" fill="#fff" />
        </g>
      )}
      <ellipse cx="32" cy="68" rx="8" ry="4.5" fill="#e87594" opacity=".8" />
      <ellipse cx="88" cy="68" rx="8" ry="4.5" fill="#e87594" opacity=".8" />
      {mood === "wow" ? (
        <ellipse cx="60" cy="70" rx="3.8" ry="5" fill="#39232c" />
      ) : (
        <path d="M53 68q7 7 14 0" fill="none" stroke="#39232c" strokeWidth="2.5" strokeLinecap="round" />
      )}
      <path d="M43 91q-4 8-11 5M77 91q4 8 11 5" fill="none" stroke="#d97896" strokeWidth="3" strokeLinecap="round" />
      <g transform="translate(60 18)">
        {[0, 72, 144, 216, 288].map((a) => (
          <ellipse key={a} cx="0" cy="-6" rx="4.5" ry="6.5" fill="#fff0f3" stroke="#e98aa0" strokeWidth=".7" transform={`rotate(${a})`} />
        ))}
        <circle r="3" fill="#e98aa0" />
      </g>
    </svg>
  );
}
