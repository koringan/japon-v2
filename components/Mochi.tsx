type Mood = "happy" | "sleepy" | "wow";

// Mochi : mascotte originale du site (brioche de riz, joues roses, fleur de cerisier).
export default function Mochi({ mood = "happy", className = "" }: { mood?: Mood; className?: string }) {
  return (
    <svg viewBox="0 0 120 100" role="img" aria-label="Mochi, la mascotte" className={className}>
      <ellipse cx="60" cy="92" rx="34" ry="5.5" fill="#221d17" opacity=".1" />
      <ellipse cx="60" cy="57" rx="43" ry="35" fill="#fffaf0" stroke="#e6d8bd" strokeWidth="2" />
      <ellipse cx="42" cy="40" rx="9" ry="4.5" fill="#fff" opacity=".9" transform="rotate(-20 42 40)" />
      {mood === "sleepy" ? (
        <g fill="none" stroke="#221d17" strokeWidth="2.4" strokeLinecap="round">
          <path d="M40 55q6 5 12 0" />
          <path d="M68 55q6 5 12 0" />
        </g>
      ) : (
        <g fill="#221d17">
          <ellipse cx="46" cy="54" rx="3.4" ry="5" />
          <ellipse cx="74" cy="54" rx="3.4" ry="5" />
          <circle cx="47.2" cy="52" r="1.2" fill="#fff" />
          <circle cx="75.2" cy="52" r="1.2" fill="#fff" />
        </g>
      )}
      <ellipse cx="34" cy="66" rx="7.5" ry="4.5" fill="#f4b8c5" opacity=".85" />
      <ellipse cx="86" cy="66" rx="7.5" ry="4.5" fill="#f4b8c5" opacity=".85" />
      {mood === "wow" ? (
        <ellipse cx="60" cy="68" rx="3.5" ry="4.5" fill="#221d17" />
      ) : (
        <path d="M53 65q7 7 14 0" fill="none" stroke="#221d17" strokeWidth="2.4" strokeLinecap="round" />
      )}
      <g transform="translate(60 21)">
        {[0, 72, 144, 216, 288].map((a) => (
          <ellipse key={a} cx="0" cy="-7" rx="5" ry="7" fill="#f7c6d0" transform={`rotate(${a})`} />
        ))}
        <circle r="3.2" fill="#e98aa0" />
      </g>
    </svg>
  );
}
