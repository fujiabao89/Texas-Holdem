"use client";

import Link from "next/link";
import { ClubCard, ClubIcon, ClubSuits } from "../../components/club-art";
import { HAND_LADDER_TIERS } from "../../features/poker-table/hand-ranking-ladder";
import { message } from "../../messages/zh-CN";

export default function RanksPage() {
  return (
    <main className="club-info-page club-ranking">
      <div className="club-eyebrow">
        <ClubSuits />
        {message("club.ranksKicker")}
      </div>
      <h1>
        {message("club.ranks")}
        <span>.</span>
      </h1>
      <p>{message("club.ranksNote")}</p>
      <ol className="club-rank-list">
        {HAND_LADDER_TIERS.map(({ tier, nameKey, descKey, cards }) => (
          <li key={tier} className="club-rank-line">
            <em>{String(tier).padStart(2, "0")}</em>
            <div>
              <strong>{message(nameKey)}</strong>
              <p>{message(descKey)}</p>
            </div>
            <div className="club-mini-cards">
              {cards.map(({ rank, suit }) => (
                <ClubCard key={rank + suit} code={rank + suit} />
              ))}
            </div>
          </li>
        ))}
      </ol>
      <div className="club-actions">
        <Link href="/guide">
          <ClubIcon name="back" />
          {message("club.guide")}
        </Link>
      </div>
    </main>
  );
}
