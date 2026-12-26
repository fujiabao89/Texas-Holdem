"use client";

import Link from "next/link";
import { useState } from "react";

import { ClubCard, ClubIcon, ClubSuits } from "../../components/club-art";
import { StartGameButton } from "../../components/start-game-button";
import { message } from "../../messages/zh-CN";

const steps = ["preflop", "flop", "turn", "river", "showdown"] as const;
const counts = [0, 3, 4, 5, 5] as const;
const board = ["Ah", "9s", "6s", "9d", "3s"] as const;

export default function GuidePage() {
  const [index, setIndex] = useState(0);
  const step = steps[index]!;
  const last = step === "showdown";
  return (
    <main className="club-info-page">
      <div className="club-eyebrow">
        <ClubSuits />
        {message("club.guideKicker")}
      </div>
      <h1>
        {message("club.guide")}
        <span>.</span>
      </h1>
      <section className="club-guide-block" aria-label={message("club.guide")}>
        <div className="club-guide-copy">
          <div className="club-guide-tabs">
            {steps.map((name, i) => (
              <button
                key={name}
                type="button"
                aria-pressed={index === i}
                className={index === i ? "club-chosen" : ""}
                onClick={() => setIndex(i)}
              >
                {message(`club.${name}`)}
              </button>
            ))}
          </div>
          <div aria-live="polite">
            <h2>
              <em>0{index + 1}</em>
              {message(`club.${step}`)}
            </h2>
            <p>{message(`club.${step}Text`)}</p>
          </div>
          {last ? (
            <StartGameButton className="club-btn">{message("brand.enter")}</StartGameButton>
          ) : (
            <button type="button" className="club-btn" onClick={() => setIndex(index + 1)}>
              {message("club.next")}
              <ClubIcon name="arrow" />
            </button>
          )}
        </div>
        <div className="club-guide-felt club-felt">
          <small>{message("club.board")}</small>
          <div className="club-guide-board">
            {board.map((code, i) =>
              i < counts[index]! ? (
                <ClubCard
                  key={code}
                  code={code}
                  className={last && !code.endsWith("s") ? "club-playing club-dim" : "club-playing"}
                />
              ) : (
                <div key={code} className="club-playing" />
              ),
            )}
          </div>
          <div className="club-guide-deal">
            <ClubCard code="As" className="club-playing" />
            <ClubCard code="Ks" className="club-playing" />
          </div>
          <small>{message("club.hand")}</small>
        </div>
      </section>
      <section className="club-faq">
        <h2>{message("club.faq")}</h2>
        {(["Invite", "Timer", "Winner"] as const).map((key) => (
          <details key={key}>
            <summary>
              {message(`club.faq${key}`)}
              <ClubIcon name="plus" />
            </summary>
            <p>{message(`club.faq${key}Text`)}</p>
          </details>
        ))}
      </section>
      <div className="club-actions">
        <Link href="/settings">
          {message("navigation.settings")}
          <ClubIcon name="arrow" />
        </Link>
        <Link href="/ranks">
          {message("club.ranks")}
          <ClubIcon name="arrow" />
        </Link>
      </div>
    </main>
  );
}
