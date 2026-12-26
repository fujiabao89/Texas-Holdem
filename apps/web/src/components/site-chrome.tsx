"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

import { SettingsDialog } from "../features/settings/settings-page-content";
import { message } from "../messages/zh-CN";
import { presentationPreferences } from "../state/presentation-preferences";
import { usePresentationPreferences } from "../state/use-presentation-preferences";
import { ClubIcon, ClubSuits } from "./club-art";
import { StartGameButton } from "./start-game-button";

const pages = [
  ["/", "navigation.home"],
  ["/guide", "club.guide"],
  ["/ranks", "club.ranks"],
] as const;

function ClubTools() {
  const { soundEnabled } = usePresentationPreferences();
  const [open, setOpen] = useState(false);
  const soundLabel = message(soundEnabled ? "table.soundOn" : "table.soundOff");
  return (
    <div className="club-tools">
      <button
        className="club-tool"
        type="button"
        title={soundLabel}
        aria-label={soundLabel}
        onClick={() => presentationPreferences.set({ soundEnabled: !soundEnabled })}
      >
        <ClubIcon name={soundEnabled ? "sound" : "mute"} />
      </button>
      <button
        className="club-tool"
        type="button"
        title={message("navigation.settings")}
        aria-label={message("navigation.settings")}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <ClubIcon name="settings" />
      </button>
      {open && <SettingsDialog onClose={() => setOpen(false)} />}
    </div>
  );
}

/** Route animation leaves root providers mounted; room hooks own connection lifetime. */
export function SiteChrome({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();
  const { motion } = usePresentationPreferences();
  const onTable = pathname.endsWith("/table");
  const inRoom = pathname.startsWith("/room/");
  const result = inRoom && pathname.includes("/result/");
  return (
    <div className="rr-site" data-reduced-motion={motion === "reduce"} data-room={inRoom}>
      <a className="rr-skip" href="#page-content">
        {message("brand.skipContent")}
      </a>
      <header className={`rr-header ${onTable ? "rr-header-compact" : "club-header"}`}>
        <Link className="rr-brand" href="/" aria-label={message("brand.homeLabel")}>
          <span className="club-wordmark">
            <Image unoptimized src="/images/club/club.svg" width={46} height={46} alt="" />
            {message("club.name")}
          </span>
          <span className="rr-brand-symbol old-wordmark" aria-hidden="true">
            ♠
          </span>
          <span className="old-wordmark">
            {message("brand.name")}
            <small>{message("brand.tagline")}</small>
          </span>
        </Link>
        {onTable && <div id="table-heading-slot" className="rr-table-heading-slot" />}
        {result && <div id="result-heading-slot" className="club-center" />}
        {inRoom && !onTable && !result && (
          <h1 className="club-center">{message("room.lobbyTitle")}</h1>
        )}
        {!inRoom && (
          <nav className="club-center" aria-label={message("navigation.home")}>
            {pages.map(([href, key]) => (
              <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
                {message(key)}
              </Link>
            ))}
          </nav>
        )}
        <div className="rr-header-end">
          {onTable && <div id="table-actions-slot" className="rr-table-actions-slot" />}
          {result && <div id="result-actions-slot" className="club-result-tools" />}
          {!onTable && (
            <>
              <ClubTools key={pathname} />
              <nav className="rr-nav" aria-label={message("navigation.home")}>
                {pathname === "/" && (
                  <a className="rr-nav-link rr-desktop" href="#how">
                    {message("brand.how")}
                  </a>
                )}
                <Link
                  className="rr-nav-link"
                  href="/settings"
                  aria-current={pathname === "/settings" ? "page" : undefined}
                >
                  {message("navigation.settings")}
                </Link>
                <StartGameButton className="rr-button rr-button-small">
                  <span className="club-start">
                    <ClubIcon name="play" size={15} />
                    {message("brand.start")}
                  </span>
                  <span className="old-start">{message("brand.enter")}</span>
                </StartGameButton>
              </nav>
            </>
          )}
        </div>
      </header>
      <div id="page-content" tabIndex={-1} key={pathname} className="rr-route-enter">
        {children}
      </div>
      {!onTable && (
        <footer className="rr-footer">
          <span>{message("brand.footer")}</span>
          <ClubSuits />
          <span>{message("brand.playMoney")}</span>
        </footer>
      )}
    </div>
  );
}
