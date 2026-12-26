"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef } from "react";
import { ClubIcon, ClubSuits } from "../../components/club-art";

import { message, messageList } from "../../messages/zh-CN";
import { presentationPreferences } from "../../state/presentation-preferences";
import { usePresentationPreferences } from "../../state/use-presentation-preferences";

export function SettingsPageContent() {
  const { soundEnabled, soundVolume, motion } = usePresentationPreferences();
  const volumePercent = Math.round(soundVolume * 100);

  return (
    <main className="rr-page rr-settings flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="hidden lg:flex settings-kicker">
          <ClubSuits />
          {message("settings.kicker")}
        </div>
        <h1 className="text-2xl font-bold tracking-tight">{message("settings.title")}</h1>
        <Link
          className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium shadow-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2"
          href="/"
        >
          {message("shell.backHome")}
        </Link>
      </header>
      <section aria-labelledby="sound-heading" className="rr-panel">
        <h2 id="sound-heading" className="font-semibold">
          {message("settings.soundTitle")}
        </h2>
        <div className="mt-3 flex items-center justify-between gap-4">
          <p className="text-sm text-slate-600">
            {soundEnabled ? message("settings.soundEnabled") : message("settings.soundDisabled")}
          </p>
          <button
            aria-checked={soundEnabled}
            aria-label={message("settings.soundSwitchLabel")}
            className={`relative inline-flex h-9 w-16 shrink-0 items-center rounded-full border transition focus-visible:outline-2 focus-visible:outline-offset-2 ${soundEnabled ? "border-emerald-700 bg-emerald-600" : "border-slate-300 bg-slate-200"}`}
            onClick={() => presentationPreferences.set({ soundEnabled: !soundEnabled })}
            role="switch"
            type="button"
          >
            <span
              aria-hidden="true"
              className={`ml-1 h-7 w-7 rounded-full bg-white shadow transition-transform ${soundEnabled ? "translate-x-7" : "translate-x-0"}`}
            />
          </button>
        </div>
        <div className="mt-6">
          <div className="flex items-center justify-between gap-4 text-sm">
            <label className="font-medium" htmlFor="sound-volume">
              {message("settings.volumeLabel")}
            </label>
            <output className="font-mono tabular-nums text-slate-600" htmlFor="sound-volume">
              {volumePercent}%
            </output>
          </div>
          <input
            aria-describedby="sound-volume-help"
            aria-valuetext={`${volumePercent}%`}
            className="mt-2 h-11 w-full cursor-pointer accent-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2"
            id="sound-volume"
            max={100}
            min={0}
            onChange={(event) =>
              presentationPreferences.set({ soundVolume: Number(event.target.value) / 100 })
            }
            step={1}
            type="range"
            value={volumePercent}
          />
          <p className="text-xs leading-relaxed text-slate-500" id="sound-volume-help">
            {message("settings.volumeHelp")}
          </p>
        </div>
        <p className="mt-5 border-t border-slate-100 pt-4 text-xs text-slate-500">
          {message("settings.audioCredit")} · {message("settings.audioLicense")}
        </p>
      </section>
      <section aria-labelledby="motion-heading" className="rr-panel">
        <h2 id="motion-heading" className="font-semibold">
          {message("settings.motionTitle")}
        </h2>
        <label className="mt-3 block text-sm font-medium" htmlFor="motion-preference">
          {message("settings.motionLabel")}
        </label>
        <select
          aria-describedby="motion-help"
          className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2"
          id="motion-preference"
          onChange={(event) =>
            presentationPreferences.set({
              motion: event.target.value === "reduce" ? "reduce" : "system",
            })
          }
          value={motion}
        >
          <option value="system">{message("settings.motionSystem")}</option>
          <option value="reduce">{message("settings.motionReduce")}</option>
        </select>
        <p className="mt-3 text-sm leading-relaxed text-slate-600" id="motion-help">
          {message("settings.motionHelp")}
        </p>
      </section>
      <section aria-labelledby="rules-heading" className="rr-panel">
        <div className="flex items-center justify-between">
          <h2 id="rules-heading" className="font-semibold">
            {message("settings.rulesTitle")}
          </h2>
          <Link className="hidden items-center gap-1 underline lg:inline-flex" href="/ranks">
            {message("settings.openRanks")}
            <ClubIcon name="right" size={16} />
          </Link>
        </div>
        <ol className="mt-3 grid gap-3 text-sm leading-relaxed text-slate-700">
          {messageList("settings.rules").map((paragraph) => (
            <li className="rounded-xl bg-slate-50 p-3" key={paragraph}>
              {paragraph}
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}

/** Native modal keeps focus and all real-time room subscriptions in place. */
export function SettingsDialog({ onClose }: { readonly onClose: () => void }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { soundEnabled, soundVolume, motion } = usePresentationPreferences();
  const volume = Math.round(soundVolume * 100);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      className="club-preferences"
      aria-labelledby="preferences-heading"
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div>
        <header>
          <div>
            <small>{message("settings.kicker")}</small>
            <h2 id="preferences-heading">{message("settings.preferenceTitle")}</h2>
          </div>
          <button aria-label={message("brand.close")} type="button" onClick={onClose}>
            <ClubIcon name="x" />
          </button>
        </header>
        <div className="pref-row">
          <div>
            <b>{message("settings.gameSound")}</b>
            <small>{message("settings.soundHint")}</small>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={soundEnabled}
            aria-label={message("settings.soundSwitchLabel")}
            onClick={() => presentationPreferences.set({ soundEnabled: !soundEnabled })}
          />
        </div>
        <div className="pref-row">
          <label htmlFor="pref-volume">
            <b>{message("settings.volume")}</b>
          </label>
          <input
            id="pref-volume"
            type="range"
            min={0}
            max={100}
            step={1}
            value={volume}
            aria-valuetext={`${volume}%`}
            aria-label={message("settings.volumeLabel")}
            onChange={(event) =>
              presentationPreferences.set({ soundVolume: Number(event.target.value) / 100 })
            }
          />
          <output htmlFor="pref-volume">{volume}%</output>
        </div>
        <div className="pref-row">
          <div>
            <b>{message("settings.reduceMotion")}</b>
            <small>{message("settings.reduceHint")}</small>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={motion === "reduce"}
            aria-label={message("settings.reduceMotion")}
            onClick={() =>
              presentationPreferences.set({ motion: motion === "reduce" ? "system" : "reduce" })
            }
          />
        </div>
        <div className="pref-row">
          <b>{message("settings.ranks")}</b>
          <button
            type="button"
            onClick={() => {
              onClose();
              router.push("/ranks");
            }}
          >
            {message("settings.openRanks")}
            <ClubIcon name="right" size={16} />
          </button>
        </div>
        <footer>
          <span>{message("brand.playMoney")}</span>
          <Link href="/settings" onClick={onClose}>
            {message("settings.title")}
          </Link>
        </footer>
      </div>
    </dialog>
  );
}
