type Mood = "happy" | "sleepy" | "wow" | "celebrate";
type Outfit = "classic" | "traveler" | "assistant" | "heart" | "add";

export default function Kirby({ mood = "happy", outfit = "classic", className = "" }: {
  mood?: Mood; outfit?: Outfit; className?: string;
}) {
  const sleepy = mood === "sleepy";
  const wow = mood === "wow";
  return (
    <svg viewBox="0 0 128 112" role="img" aria-label="Kirby" className={className} xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="kirby-body" x1="25" y1="15" x2="95" y2="95" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ffc5dc" /><stop offset="1" stopColor="#f47eae" />
        </linearGradient>
        <linearGradient id="kirby-foot" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#ff667f" /><stop offset="1" stopColor="#d92e58" />
        </linearGradient>
      </defs>
      <ellipse cx="64" cy="103" rx="39" ry="5" fill="#49313a" opacity=".12" />
      {outfit === "traveler" && <g><path d="M88 46q20-8 25 7l-4 28q-12 8-24-2Z" fill="#d95a42" stroke="#8f342a" strokeWidth="2"/><path d="M91 53q11-7 18 1" fill="none" stroke="#f8c56d" strokeWidth="3"/><path d="M97 66h11" stroke="#f8c56d" strokeWidth="2"/></g>}
      <path d="M27 67Q8 62 12 78q6 10 21 2M101 67q19-5 15 11-6 10-21 2" fill="#f58ab5" stroke="#d95f91" strokeWidth="2"/>
      <ellipse cx="64" cy="59" rx="43" ry="39" fill="url(#kirby-body)" stroke="#d95f91" strokeWidth="2"/>
      <ellipse cx="47" cy="34" rx="17" ry="9" fill="#fff" opacity=".25" transform="rotate(-25 47 34)"/>
      <ellipse cx="38" cy="91" rx="19" ry="10" fill="url(#kirby-foot)" stroke="#c92c54" strokeWidth="1.5" transform="rotate(-13 38 91)"/>
      <ellipse cx="90" cy="91" rx="19" ry="10" fill="url(#kirby-foot)" stroke="#c92c54" strokeWidth="1.5" transform="rotate(13 90 91)"/>
      {sleepy ? <g fill="none" stroke="#18345d" strokeWidth="3.2" strokeLinecap="round"><path d="M42 56q7 7 14 0M72 56q7 7 14 0"/></g> :
        <g><ellipse cx="49" cy="57" rx="5.2" ry="10" fill="#174477"/><ellipse cx="79" cy="57" rx="5.2" ry="10" fill="#174477"/><ellipse cx="50" cy="54" rx="2.1" ry="4" fill="#fff"/><ellipse cx="80" cy="54" rx="2.1" ry="4" fill="#fff"/><ellipse cx="49" cy="64" rx="2.7" ry="2" fill="#1c2f52"/><ellipse cx="79" cy="64" rx="2.7" ry="2" fill="#1c2f52"/></g>}
      <ellipse cx="29" cy="70" rx="9" ry="4.8" fill="#ef5d91" opacity=".9"/><ellipse cx="99" cy="70" rx="9" ry="4.8" fill="#ef5d91" opacity=".9"/>
      {wow ? <ellipse cx="64" cy="75" rx="4" ry="5.5" fill="#8b294c"/> : <path d="M58 72q6 7 12 0" fill="none" stroke="#8b294c" strokeWidth="2.6" strokeLinecap="round"/>}
      {outfit === "assistant" && <g transform="translate(64 16)"><path d="M-19 4Q0-15 19 4L15 10H-15Z" fill="#b8321a" stroke="#8f2512" strokeWidth="1.5"/><path d="M-22 8H22" stroke="#8f2512" strokeWidth="3" strokeLinecap="round"/><circle cy="-2" r="3" fill="#f8d48b"/></g>}
      {outfit === "heart" && <path d="M64 28C50 16 39 34 64 49 89 34 78 16 64 28Z" fill="#e84f78" stroke="#b8321a" strokeWidth="1.4"/>}
      {outfit === "add" && <g transform="translate(99 24)"><circle r="13" fill="#fffdf8" stroke="#d95f91" strokeWidth="2"/><path d="M0-7V7M-7 0H7" stroke="#b8321a" strokeWidth="3" strokeLinecap="round"/></g>}
      {outfit === "traveler" && <g transform="translate(64 17)"><path d="M-18 5Q-4-10 15 1L20 8H-18Z" fill="#f2c56b" stroke="#9d6834" strokeWidth="1.5"/><path d="M-20 8H21" stroke="#9d6834" strokeWidth="2.5" strokeLinecap="round"/><path d="M-5 2h10" stroke="#b8321a" strokeWidth="2"/></g>}
      {mood === "celebrate" && <g fill="#f4bf55" stroke="#d69a30" strokeWidth="1"><path d="M14 22l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"/><path d="M111 39l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5Z"/></g>}
    </svg>
  );
}
