const COLORS: Record<string, string> = { mochi: "#dea763", atlas: "#82aaac", june: "#7da58a", noctis: "#a295bb", pip: "#be8c73", sage: "#b7b982", nova: "#bb7e7d", echo: "#83a8b1", rune: "#b7a68a" };
export function GamePortrait({ id, asleep = false }: { id: string; asleep?: boolean }) {
  const color = COLORS[id] ?? "#82aaac";
  const fox = id === "mochi" || id === "pip";
  const robot = id === "atlas" || id === "echo";
  const owl = id === "noctis" || id === "nova";
  return <svg viewBox="0 0 32 36" className="gg-portrait" shapeRendering="crispEdges" aria-hidden="true">
    <path d="M7 32h18v3H7z" fill="#12292b" opacity=".5" />
    <path d="M8 24h16v3h4v7H4v-7h4z" fill="#1a3034" />
    <path d="M9 25h14v2h3v6H6v-6h3z" fill={color} />
    <path d="M11 25h10v5H11z" fill="#ead7b7" /><path d="M15 28h2v6h-2z" fill="#334b42" />
    <path d={fox ? "M4 3h4v3h5V5h6v1h5V3h4v18h-3v3H7v-3H4z" : robot ? "M6 5h8V2h4v3h8v3h3v14h-3v3H6v-3H3V8h3z" : owl ? "M4 4h6v3h12V4h6v17h-3v4H7v-4H4z" : "M10 3h12v3h4v3h3v14h-4v3H7v-3H3V9h3V6h4z"} fill="#142a2d" transform="translate(0 1)" />
    <path d={fox ? "M5 4h2v4h6V6h6v2h6V4h2v16h-3v3H8v-3H5z" : robot ? "M7 6h18v3h3v12h-3v3H7v-3H4V9h3z" : owl ? "M5 5h4v4h14V5h4v15h-3v4H8v-4H5z" : "M11 4h10v3h4v3h3v12h-4v3H8v-3H4V10h3V7h4z"} fill={color} />
    {fox && <path d="M7 16h6v2h6v-2h6v4h-3v3H10v-3H7zM6 6h1v3H6zm19 0h1v3h-1z" fill="#f1dfb8" />}
    {robot && <><path d="M6 10h20v8H6z" fill="#25454b" /><path d="M14 2h4v3h-4z" fill="#d6b378" /></>}
    {owl && <path d="M7 10h7v8H7zm11 0h7v8h-7z" fill="#e3d6b3" />}
    {!fox && !robot && !owl && <path d="M8 10h16v13H8z" fill="#ecd9b2" />}
    {asleep ? <path d="M9 14h4v2H9zm10 0h4v2h-4z" fill="#263837" /> : <><path d="M9 12h4v5H9zm10 0h4v5h-4z" fill="#263837" /><path d="M10 12h1v2h-1zm10 0h1v2h-1z" fill="#faf2d3" /></>}
    <path d={owl ? "M14 18h4v3h-4z" : robot ? "M12 20h8v2h-8z" : "M14 18h4v2h-4zM13 21h6v1h-6z"} fill={owl ? "#d6b378" : "#334540"} />
    <path d="M6 29h3v3H6zm17 0h3v3h-3z" fill="#ead7b7" />
  </svg>;
}
export function GameIcon({ kind }: { kind: "cards" | "moon" | "lantern" | "play" | "pause" }) {
  const paths = {
    cards: "M3 3h12v3H6v14H3zM8 7h13v16H8zM14 10h2v2h2v2h2v2h-2v2h-2v2h-2v-2h-2v-2h-2v-2h2v-2h2z",
    moon: "M14 2h4v2h-4v4h-3v7h3v3h7v-3h3v5h-3v3H10v-3H7v-3H4V8h3V5h3V2zM20 4h2v2h-2zM2 20h2v2H2z",
    lantern: "M9 1h6v2h3v3h3v15h-3v3H6v-3H3V6h3V3h3zM9 4v3h6V4zM7 10v9h10v-9zM11 12h2v5h-2z",
    play: "M6 3h3v2h3v2h3v2h3v2h3v2h-3v2h-3v2h-3v2H9v2H6z",
    pause: "M5 3h5v18H5zm9 0h5v18h-5z",
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true" shapeRendering="crispEdges"><path d={paths[kind]} fill="currentColor" fillRule="evenodd" /></svg>;
}
