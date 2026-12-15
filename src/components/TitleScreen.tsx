import React, { useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

export interface TitleScreenProps {
  hasSavedProgress: boolean;
  isTransitioning: boolean;
  globalSeed: string;
  currentGridX: number;
  currentGridY: number;
  activeShipName: string;
  activeShipModel: string;
  muted: boolean;
  onLaunch: () => void;
  onOpenNewGalaxy: () => void;
  onImportSave: (jsonText: string) => { ok: boolean; error?: string };
  onToggleMute: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  hasSavedProgress,
  isTransitioning,
  globalSeed,
  currentGridX,
  currentGridY,
  activeShipName,
  activeShipModel,
  muted,
  onLaunch,
  onOpenNewGalaxy,
  onImportSave,
  onToggleMute,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importFeedback, setImportFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const res = onImportSave(text);
      if (res.ok) {
        setImportFeedback({
          tone: 'success',
          text: 'Expedition data restored — engaging flight…',
        });
      } else {
        setImportFeedback({
          tone: 'error',
          text: res.error ?? 'Could not import save file.',
        });
      }
    };
    reader.onerror = () => {
      setImportFeedback({
        tone: 'error',
        text: 'Failed to read selected save file.',
      });
    };
    reader.readAsText(file);
  };

  const primarySubLabel = hasSavedProgress
    ? `${activeShipName} · ${activeShipModel} · (${currentGridX}, ${currentGridY})`
    : `${activeShipModel} · Sector (${currentGridX}, ${currentGridY})`;

  return (
    <div
      className={`fixed inset-0 z-30 flex flex-col bg-gradient-to-b from-[#050811]/80 via-[#050811]/30 to-transparent transition-all duration-500 ease-out ${
        isTransitioning
          ? 'opacity-0 -translate-y-2 pointer-events-none'
          : 'opacity-100 translate-y-0'
      }`}
    >
      {/* Top Telemetry & Audio Bar */}
      <header className="flex items-center justify-between gap-4 px-5 sm:px-8 pt-[max(1rem,env(safe-area-inset-top,16px))] pb-2 shrink-0">
        <div className="min-w-0 font-mono text-[11px] sm:text-xs text-slate-300/80 tracking-[0.12em] uppercase tabular-nums truncate">
          SECTOR ({currentGridX}, {currentGridY}) · SEED {globalSeed}
        </div>
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="w-11 h-11 rounded-xl border border-slate-700/65 bg-[#081122]/60 backdrop-blur-md hover:bg-[#10203A]/75 hover:border-slate-500/75 active:scale-[0.97] text-slate-200 flex items-center justify-center transition-all duration-150 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/80"
        >
          {muted ? (
            <VolumeX className="w-4 h-4 text-slate-400" />
          ) : (
            <Volume2 className="w-4 h-4 text-sky-300" />
          )}
        </button>
      </header>

      {/* Centered Upper-Middle Title & Tactile Command Stack (leaves lower third open for live planet) */}
      <main className="flex-1 flex flex-col items-center justify-start pt-[clamp(1.75rem,7vh,5.25rem)] px-6 sm:px-8">
        <div className="w-full max-w-[368px] sm:max-w-[440px] flex flex-col items-center text-center">
          {/* Centerpiece Title Lockup */}
          <h1 className="font-display text-[clamp(1.75rem,7.2vw,3.15rem)] font-bold uppercase tracking-[0.22em] text-slate-50 leading-[1.12] text-balance drop-shadow-[0_0_26px_rgba(125,211,252,0.3)] pl-[0.22em]">
            IN VOID&apos;S WAKE
          </h1>

          {/* Fine Celestial Hairline Rule */}
          <div
            aria-hidden="true"
            className="w-full max-w-[260px] sm:max-w-[300px] h-px mt-4 mb-3 bg-gradient-to-r from-transparent via-sky-300/45 to-transparent"
          />

          {/* Crisp One-Line Atmospheric Tagline */}
          <p className="font-mono text-[10.5px] sm:text-xs tracking-[0.26em] uppercase text-slate-300/85 pl-[0.26em] whitespace-nowrap">
            DEEP-SPACE PROCEDURAL SURVEY
          </p>

          {/* Vertical Aerospace Command Stack */}
          <nav
            aria-label="Expedition commands"
            className="w-full max-w-[324px] sm:max-w-[356px] mt-8 sm:mt-9 flex flex-col gap-3"
          >
            {/* 1. Primary Action: Continue / Begin Expedition */}
            <button
              type="button"
              onClick={onLaunch}
              disabled={isTransitioning}
              className="group w-full min-h-[60px] px-5 py-3 rounded-xl border border-sky-400/55 bg-[#0A1830]/72 backdrop-blur-md hover:bg-[#11264A]/84 hover:border-sky-300/80 active:scale-[0.985] transition-all duration-150 cursor-pointer flex flex-col items-center justify-center gap-1 shadow-[0_0_30px_rgba(56,189,248,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <span className="font-display text-sm sm:text-[15px] font-semibold tracking-[0.18em] uppercase text-slate-50 whitespace-nowrap pl-[0.18em]">
                {hasSavedProgress ? 'CONTINUE EXPEDITION' : 'BEGIN EXPEDITION'}
              </span>
              <span className="max-w-full font-mono text-[10.5px] sm:text-[11px] text-sky-200/80 tracking-wide tabular-nums truncate">
                {primarySubLabel}
              </span>
            </button>

            {/* 2. Secondary Action: New Galaxy Generator */}
            <button
              type="button"
              onClick={onOpenNewGalaxy}
              disabled={isTransitioning}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl border border-slate-700/70 bg-[#081122]/64 backdrop-blur-md hover:bg-[#10203B]/80 hover:border-slate-500/80 active:scale-[0.985] transition-all duration-150 cursor-pointer flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/80"
            >
              <span className="font-display text-xs sm:text-[13px] font-medium tracking-[0.18em] uppercase text-slate-200 whitespace-nowrap pl-[0.18em]">
                NEW GALAXY
              </span>
            </button>

            {/* 3. Tertiary Action: Direct JSON Save Import */}
            <button
              type="button"
              onClick={() => {
                setImportFeedback(null);
                fileInputRef.current?.click();
              }}
              disabled={isTransitioning}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl border border-slate-700/60 bg-[#070F1E]/58 backdrop-blur-md hover:bg-[#0F1E37]/76 hover:border-slate-500/75 active:scale-[0.985] transition-all duration-150 cursor-pointer flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/80"
            >
              <span className="font-display text-xs sm:text-[13px] font-medium tracking-[0.18em] uppercase text-slate-300 whitespace-nowrap pl-[0.18em]">
                IMPORT / DATA
              </span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFileChange}
              className="hidden"
              aria-label="Import In Void's Wake JSON save file"
            />
          </nav>

          {/* Compact Inline Import Status Feedback */}
          {importFeedback && (
            <div
              role="status"
              aria-live="polite"
              className={`mt-3 w-full max-w-[324px] sm:max-w-[356px] rounded-lg border px-3.5 py-2 font-mono text-[11px] backdrop-blur-md text-center ${
                importFeedback.tone === 'success'
                  ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-200'
                  : 'border-amber-500/55 bg-amber-950/60 text-amber-200'
              }`}
            >
              {importFeedback.text}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
