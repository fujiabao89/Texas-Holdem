const paths = {
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  x: "m6 6 12 12M6 18 18 6",
  arrow: "M3 12h17m-7-7 7 7-7 7",
  northeast: "M5 19 19 5M6 5h13v13",
  back: "M21 12H4m7-7-7 7 7 7",
  right: "m9 6 6 6-6 6",
  down: "m6 9 6 6 6-6",
  check: "m4 12 5 5L20 6",
  enter: "M12 4h6q2 0 2 2v12q0 2-2 2h-6M2 12h13m-5-5 5 5-5 5",
  exit: "M10 4H5q-2 0-2 2v12q0 2 2 2h5M9 12h12m-5-5 5 5-5 5",
  sound: "M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8m3-11q7 7 0 14",
  mute: "M3 9h4l5-5v16l-5-5H3ZM17 10l5 5m-5 0 5-5",
  settings:
    "M9.6 2h4.8l.5 2.7 2.1 1.2 2.6-.9 2.3 4-2.1 1.8v2.4l2.1 1.8-2.3 4-2.6-.9-2.1 1.2-.5 2.7H9.6l-.5-2.7L7 18.1l-2.6.9-2.3-4 2.1-1.8v-2.4L2.1 9l2.3-4 2.6.9 2.1-1.2z M15.4 12a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 0 1 6.8 0",
  copy: "M8 10q0-2 2-2h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2zM15 5q0-2-2-2H5Q3 3 3 5v9q0 2 2 2",
  history: "M3 12a9 9 0 1 1 2 5M3 4v8h7m2-5v6l3 2",
  sliders: "M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11M8 4v4m8 2v4M8 16v4",
  cards: "m7 18-2 1L1 6l9-3 1 2m1 1 10 2-3 14-10-2zM15.5 12 14 14l1 2 2-2z",
  crown: "m3 6 5 5 4-7 4 7 5-5-2 11H5zM6 21h12",
  edit: "M3 21l1-5L17 3l4 4L8 20zm11-15 4 4",
  refresh: "M21 12a9 9 0 1 1-2-5M20 2v6h-6",
  user: "M16 7a4 4 0 1 0-8 0 4 4 0 1 0 8 0M4 21a8 7 0 0 1 16 0",
  dice: "M3 6q0-3 3-3h12q3 0 3 3v12q0 3-3 3H6q-3 0-3-3ZM7.5 7.5h.2m4.2 4.5h.2m4.2 4.5h.2",
  link: "m9 15 6-6m-5 0 4-4a4 4 0 0 1 6 6l-3 3m-3 1-4 4a4 4 0 0 1-6-6l3-3",
  fullscreen: "M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4",
  play: "M7 4v16l13-8Z",
  fast: "M3 5v14l9-7ZM13 5v14l9-7Z",
  info: "M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0M12 11v5M12 7v.2",
};

type ArtProps = { readonly className?: string };
export function ClubIcon({
  name,
  size = 20,
  className,
}: ArtProps & { readonly name: keyof typeof paths; readonly size?: number }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === "play" ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}

/** A portrait belongs to a seat, never to an account, a name or the viewer's perspective. */
export function ClubAvatar({ seat, className }: ArtProps & { readonly seat: number }) {
  return (
    <svg className={className} width="100%" height="100%" viewBox="0 0 100 100" aria-hidden="true">
      <use href={`/images/club/avatars.svg#seat-${seat}`} />
    </svg>
  );
}

/** Decorative face. The surrounding component owns the accessible label and visibility. */
export function ClubCard({ code, className }: ArtProps & { readonly code: string }) {
  const symbol =
    code === "back"
      ? "back"
      : code.slice(0, -1).replace("10", "T").toUpperCase() + code.slice(-1).toLowerCase();
  return (
    <svg className={className} width="100%" height="100%" viewBox="0 0 72 100" aria-hidden="true">
      <use href={`/cards/deck.svg#card-${symbol}`} />
    </svg>
  );
}

export function ClubSuits() {
  return (
    <span className="club-suits" aria-hidden="true">
      ♠ <i>♥</i> ♣ <i>♦</i>
    </span>
  );
}
