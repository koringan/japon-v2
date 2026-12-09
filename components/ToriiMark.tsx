export default function ToriiMark({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 96 72" className={className} fill="none">
      <path d="M8 13Q48 3 88 13L84 21Q48 14 12 21Z" fill="#b8321a" />
      <path d="M17 25H79V32H17Z" fill="#b8321a" />
      <path d="M25 29L29 65H36L34 29M62 29L60 65H67L71 29" fill="#a82c16" />
      <path d="M12 65H84" stroke="#8f2512" strokeWidth="4" strokeLinecap="round" />
      <path d="M43 33H53V65H43Z" fill="#d9b98b" opacity=".45" />
    </svg>
  );
}
