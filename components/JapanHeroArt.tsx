export default function JapanHeroArt() {
  const blossoms = [[48,72],[92,42],[132,82],[180,48],[226,98],[1270,62],[1320,92],[1370,45],[1450,84],[1490,52]];
  return (
    <svg className="japan-hero-svg" viewBox="0 0 1536 360" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Paysage illustré du Japon avec le mont Fuji, une pagode et des cerisiers en fleurs">
      <defs>
        <linearGradient id="sky" x2="0" y2="1"><stop stopColor="#79b8f5"/><stop offset=".68" stopColor="#d8eaff"/><stop offset="1" stopColor="#fff0df"/></linearGradient>
        <linearGradient id="fuji" x2="0" y2="1"><stop stopColor="#f9fcff"/><stop offset=".28" stopColor="#8eb8e9"/><stop offset="1" stopColor="#557db9"/></linearGradient>
        <linearGradient id="ground" x2="0" y2="1"><stop stopColor="#fcebd5"/><stop offset="1" stopColor="#fff8ec"/></linearGradient>
      </defs>
      <rect width="1536" height="360" fill="url(#sky)"/>
      <circle cx="785" cy="72" r="52" fill="#fff6e8" opacity=".58"/>
      <path d="M0 265Q180 208 360 254T720 246T1080 244T1536 230V360H0Z" fill="#8eb8df" opacity=".55"/>
      <path d="M0 284Q240 230 440 270T850 252T1230 262T1536 242V360H0Z" fill="#729ac8" opacity=".48"/>
      <path d="M780 280L1010 100 1110 188 1192 112 1390 280Z" fill="url(#fuji)"/>
      <path d="M1010 100L1058 151 1090 138 1110 188 1152 157 1192 112 1240 178 1210 168 1190 198 1160 180 1120 210 1092 185 1060 192Z" fill="#fffdf8"/>
      <path d="M0 278Q240 265 430 280T850 272T1200 276T1536 270V360H0Z" fill="url(#ground)"/>
      <g fill="#e7b6a8" opacity=".85">
        <rect x="370" y="246" width="30" height="45"/><rect x="405" y="230" width="24" height="62"/><rect x="438" y="250" width="38" height="42"/><rect x="486" y="221" width="28" height="70"/><rect x="520" y="246" width="42" height="46"/><rect x="572" y="235" width="26" height="57"/><rect x="610" y="250" width="35" height="42"/><rect x="650" y="229" width="28" height="63"/><rect x="690" y="246" width="44" height="46"/>
      </g>
      <g transform="translate(1370 22)" stroke="#653e4a" strokeWidth="5" strokeLinejoin="round">
        <path d="M-65 90Q0 68 65 90L52 104H-52Z" fill="#d94e4e"/><path d="M-52 120Q0 101 52 120L42 132H-42Z" fill="#d94e4e"/>
        <path d="M-42 150Q0 134 42 150L32 162H-32Z" fill="#d94e4e"/><path d="M-31 181Q0 168 31 181L23 192H-23Z" fill="#d94e4e"/>
        <path d="M-25 104V224H25V104Z" fill="#b84446"/><path d="M-13 104V224M13 104V224" stroke="#f4c5a5" strokeWidth="4"/>
        <path d="M-76 90L0 70 76 90M-61 120L0 101 61 120M-49 150L0 134 49 150M-37 181L0 168 37 181" fill="none" stroke="#4b4357" strokeWidth="8"/>
        <path d="M0 70V20" stroke="#4b4357" strokeWidth="5"/><path d="M-84 91Q0 50 84 91" fill="none" stroke="#4b4357" strokeWidth="7"/>
      </g>
      <g stroke="#68434b" strokeWidth="8" strokeLinecap="round" fill="none">
        <path d="M-20 240Q42 170 110 110Q150 74 190 44"/><path d="M50 175Q10 125 0 98"/><path d="M105 126Q160 135 205 120"/>
      </g>
      <g fill="#f6a9c5" opacity=".96">
        {blossoms.map(([x,y],i)=><g key={i} transform={`translate(${x} ${y})`}><circle cx="-8" cy="0" r="9"/><circle cx="0" cy="-8" r="9"/><circle cx="9" cy="-1" r="9"/><circle cx="5" cy="9" r="9"/><circle cx="-6" cy="9" r="9"/><circle r="3.5" fill="#ffe5a7"/></g>)}
      </g>
      <g fill="#f7b2c9" opacity=".8"><path d="M360 60q20-16 30 7-18 17-30-7M455 130q20-16 30 7-18 17-30-7M1180 55q20-16 30 7-18 17-30-7M1270 170q20-16 30 7-18 17-30-7"/></g>
    </svg>
  );
}
