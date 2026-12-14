import React, { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import {
  DiscoveryState,
  SectorData,
  UniverseState,
} from '../types/universe';
import {
  formatSectorKindLabel,
  formatTagLabel,
  sectorKey,
} from '../simulation/worldGen';

export interface SectorMapModalProps {
  isOpen: boolean;
  state: UniverseState;
  onClose: () => void;
  onGenerateNewSeed: () => void;
  onApplyCustomSeed: (seed: string) => void;
}

function SectorGlyph({
  sector,
  discovery,
}: {
  sector: SectorData;
  discovery: DiscoveryState;
}) {
  if (discovery === 'UNEXPLORED') {
    return null;
  }

  if (discovery === 'SCANNED') {
    // Only show a faint sensor ping icon if a star signature is present; blank space if deep space
    if (sector.stars.length === 0) {
      return null;
    }
    return (
      <svg
        viewBox="0 0 24 24"
        className="w-5 h-5 text-sky-400/55"
        fill="none"
        aria-hidden="true"
      >
        <circle
          cx="12"
          cy="12"
          r="7.5"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeDasharray="2.5 2.5"
        />
        <circle cx="12" cy="12" r="2.2" fill="currentColor" />
      </svg>
    );
  }

  // VISITED sector glyphs
  if (sector.kind === 'SINGLE_STAR') {
    const color = sector.stars[0]?.color ?? '#FCD34D';
    return (
      <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
        <circle cx="12" cy="12" r="7" fill={color} fillOpacity="0.22" />
        <circle cx="12" cy="12" r="3.8" fill={color} />
      </svg>
    );
  }

  if (sector.kind === 'BINARY_STAR') {
    const c1 = sector.stars[0]?.color ?? '#FCD34D';
    const c2 = sector.stars[1]?.color ?? '#93C5FD';
    return (
      <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
        <circle
          cx="12"
          cy="12"
          r="7.5"
          fill="none"
          stroke="#94A3B8"
          strokeOpacity="0.3"
          strokeWidth="1"
        />
        <circle cx="8.5" cy="11.5" r="3.1" fill={c1} />
        <circle cx="15.8" cy="13" r="2.4" fill={c2} />
      </svg>
    );
  }

  if (sector.kind === 'TRINARY_STAR') {
    const c1 = sector.stars[0]?.color ?? '#FCD34D';
    const c2 = sector.stars[1]?.color ?? '#93C5FD';
    const c3 = sector.stars[2]?.color ?? '#FB923C';
    return (
      <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
        <circle cx="12" cy="7.5" r="2.6" fill={c1} />
        <circle cx="8" cy="15" r="2.3" fill={c2} />
        <circle cx="16.2" cy="15" r="2.2" fill={c3} />
      </svg>
    );
  }

  // DEEP_SPACE visited glyph (diamond/beacon)
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-4 h-4 text-amber-400/90"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12 4.5L19.5 12L12 19.5L4.5 12L12 4.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <circle cx="12" cy="12" r="1.8" fill="currentColor" />
    </svg>
  );
}

export const SectorMapModal: React.FC<SectorMapModalProps> = ({
  isOpen,
  state,
  onClose,
  onGenerateNewSeed,
  onApplyCustomSeed,
}) => {
  const [selectedKey, setSelectedKey] = useState<string>(
    sectorKey(state.currentGridX, state.currentGridY),
  );
  const [seedDraft, setSeedDraft] = useState<string>(state.globalSeed);

  useEffect(() => {
    if (isOpen) {
      setSelectedKey(sectorKey(state.currentGridX, state.currentGridY));
      setSeedDraft(state.globalSeed);
    }
  }, [isOpen, state.currentGridX, state.currentGridY, state.globalSeed]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  let visitedCount = 0;
  let scannedCount = 0;
  const totalSectors = state.gridSize * state.gridSize;
  for (const val of Object.values(state.discovery)) {
    if (val === 'VISITED') visitedCount++;
    else if (val === 'SCANNED') scannedCount++;
  }

  const selectedSector =
    state.sectors[selectedKey] ??
    state.sectors[sectorKey(state.currentGridX, state.currentGridY)];
  const selectedDiscovery =
    state.discovery[selectedSector.key] ?? 'UNEXPLORED';
  const isSelectedCurrent =
    selectedSector.gridX === state.currentGridX &&
    selectedSector.gridY === state.currentGridY;

  const handleSeedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = seedDraft.trim().toUpperCase();
    if (cleaned.length > 0 && cleaned !== state.globalSeed) {
      onApplyCustomSeed(cleaned);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="8 by 8 Sector Star Chart"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#03060E]/88 p-3 sm:p-6 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl rounded-xl border border-slate-800 bg-[#080F1D] text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[94dvh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-800/90 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-slate-50 truncate">
              Sector Chart
            </h2>
            <p className="font-mono text-xs text-slate-400 tabular-nums mt-0.5 truncate">
              Current ({state.currentGridX}, {state.currentGridY}) ·{' '}
              {visitedCount} visited · {scannedCount} scanned · {totalSectors}{' '}
              sectors
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sector map"
            className="w-10 h-10 rounded-lg border border-slate-800 bg-[#0D172B] hover:bg-[#152440] flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main body: 8x8 Grid + Inspector */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] gap-6 items-start">
          {/* 8x8 Sector Grid */}
          <div className="flex flex-col gap-2">
            {/* X-axis coordinate headers */}
            <div className="grid grid-cols-[20px_repeat(8,minmax(0,1fr))] gap-1 sm:gap-1.5 text-center font-mono text-[10px] text-slate-500 tabular-nums">
              <div />
              {Array.from({ length: state.gridSize }, (_, x) => (
                <div key={x}>{x}</div>
              ))}
            </div>

            <div className="flex flex-col gap-1 sm:gap-1.5">
              {Array.from({ length: state.gridSize }, (_, y) => (
                <div
                  key={y}
                  className="grid grid-cols-[20px_repeat(8,minmax(0,1fr))] gap-1 sm:gap-1.5 items-center"
                >
                  <div className="font-mono text-[10px] text-slate-500 text-center tabular-nums">
                    {y}
                  </div>
                  {Array.from({ length: state.gridSize }, (_, x) => {
                    const key = sectorKey(x, y);
                    const sector = state.sectors[key];
                    const disc = state.discovery[key];
                    const isCurrent =
                      x === state.currentGridX && y === state.currentGridY;
                    const isSelected = key === selectedKey;

                    const cellStyles =
                      disc === 'VISITED'
                        ? 'bg-[#101D36] border-slate-700/90 hover:border-sky-400/70'
                        : disc === 'SCANNED'
                          ? 'bg-[#0A1324] border-slate-800/90 hover:border-slate-600'
                          : 'bg-[#050811] border-slate-900/90 hover:border-slate-800';

                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSelectedKey(key)}
                        aria-label={`Sector ${x}, ${y} — ${disc.toLowerCase()}`}
                        className={`relative aspect-square min-h-[36px] rounded-md border flex flex-col items-center justify-center transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${cellStyles} ${
                          isSelected
                            ? 'ring-2 ring-sky-400/80 border-sky-400'
                            : ''
                        }`}
                      >
                        <SectorGlyph sector={sector} discovery={disc} />

                        {/* Planet count / POI indicator on visited sectors */}
                        {disc === 'VISITED' && (
                          <span className="font-mono text-[9px] leading-none text-slate-400 tabular-nums mt-0.5">
                            {sector.kind === 'DEEP_SPACE'
                              ? `${sector.pois.length} sig`
                              : `${sector.planets.length}p`}
                          </span>
                        )}

                        {/* Current player position corner marker */}
                        {isCurrent && (
                          <span
                            aria-label="Current ship sector"
                            className="absolute top-1 right-1 w-2 h-2 rounded-xs bg-sky-400"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Clean unboxed legend */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 text-[11px] font-mono text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-sky-400 inline-block" />
                Ship Location
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#101D36] border border-slate-600 inline-block" />
                Visited
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#0A1324] border border-slate-700 inline-block" />
                Scanned
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#050811] border border-slate-800 inline-block" />
                Unexplored
              </span>
            </div>
          </div>

          {/* Selected Sector Inspector */}
          <div className="flex flex-col gap-5 lg:border-l lg:border-slate-800/80 lg:pl-6">
            <div>
              <div className="font-mono text-xs text-sky-400 tabular-nums">
                Sector ({selectedSector.gridX}, {selectedSector.gridY})
                {isSelectedCurrent ? ' · Current' : ''}
              </div>

              {selectedDiscovery === 'VISITED' ? (
                <div className="mt-2 space-y-4">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-slate-50">
                      {selectedSector.name}
                    </h3>
                    <p className="text-sm text-slate-400 mt-0.5">
                      {formatSectorKindLabel(selectedSector.kind)}
                    </p>
                  </div>

                  {/* Key metrics */}
                  <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-800/80">
                    {selectedSector.kind === 'DEEP_SPACE' ? (
                      <>
                        <div>
                          <div className="text-xs text-slate-500">Signals</div>
                          <div className="font-mono text-base text-slate-100 tabular-nums mt-0.5">
                            {selectedSector.pois.length}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs text-slate-500">
                            Stellar Mass
                          </div>
                          <div className="font-mono text-base text-slate-100 mt-0.5">
                            None
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <div className="text-xs text-slate-500">Stars</div>
                          <div className="font-mono text-base text-slate-100 tabular-nums mt-0.5">
                            {selectedSector.stars.length} (
                            {selectedSector.stars
                              .map((s) => s.spectralClass)
                              .join('/')}
                            )
                          </div>
                        </div>
                        <div>
                          <div className="text-xs text-slate-500">Planets</div>
                          <div className="font-mono text-base text-slate-100 tabular-nums mt-0.5">
                            {selectedSector.planets.length}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs text-slate-500">Moons</div>
                          <div className="font-mono text-base text-slate-100 tabular-nums mt-0.5">
                            {selectedSector.planets.reduce(
                              (sum, p) => sum + p.moons.length,
                              0,
                            )}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs text-slate-500">
                            Asteroid Belts
                          </div>
                          <div className="font-mono text-base text-slate-100 tabular-nums mt-0.5">
                            {selectedSector.asteroidBelts.length}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Metadata tags: clean unboxed typographic list separated by middle dots */}
                  <div className="pt-3 border-t border-slate-800/80">
                    <div className="text-xs text-slate-500 mb-1">
                      Survey Tags
                    </div>
                    <div className="text-sm text-slate-200 leading-relaxed">
                      {selectedSector.tags
                        .map((tag) => formatTagLabel(tag))
                        .join(' · ')}
                    </div>
                  </div>

                  {selectedSector.pois.length > 0 && (
                    <div className="pt-3 border-t border-slate-800/80">
                      <div className="text-xs text-slate-500 mb-1.5">
                        Deep-Space Contacts
                      </div>
                      <ul className="space-y-1 font-mono text-xs text-slate-300">
                        {selectedSector.pois.map((poi) => (
                          <li key={poi.id}>{poi.name}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : selectedDiscovery === 'SCANNED' ? (
                <div className="mt-2 space-y-2">
                  <h3 className="font-display text-lg font-semibold text-slate-200">
                    {selectedSector.stars.length > 0
                      ? 'Star Signature Detected'
                      : 'Empty Deep Space'}
                  </h3>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    {selectedSector.stars.length > 0
                      ? 'Long-range sensors register stellar radiation in this sector. Enter to chart planetary orbits and tags.'
                      : 'No stellar mass detected on long-range scan. Enter to sweep for derelict signals or anomaly beacons.'}
                  </p>
                </div>
              ) : (
                <div className="mt-2 space-y-2">
                  <h3 className="font-display text-lg font-semibold text-slate-400">
                    Unexplored Space
                  </h3>
                  <p className="text-sm text-slate-500 leading-relaxed">
                    Beyond current sensor range. Fly into an adjacent sector to
                    reveal long-range scan signatures.
                  </p>
                </div>
              )}
            </div>

            {/* Universe Seed & Reset Controls */}
            <div className="pt-4 border-t border-slate-800/80 space-y-3">
              <form onSubmit={handleSeedSubmit} className="space-y-2">
                <label
                  htmlFor="universe-seed-input"
                  className="block text-xs text-slate-400"
                >
                  Universe Seed
                </label>
                <div className="flex gap-2">
                  <input
                    id="universe-seed-input"
                    type="text"
                    value={seedDraft}
                    onChange={(e) => setSeedDraft(e.target.value)}
                    maxLength={24}
                    spellCheck={false}
                    className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-slate-700 bg-[#050811] font-mono text-xs text-slate-100 uppercase tracking-wider focus:outline-none focus:border-sky-400"
                  />
                  <button
                    type="submit"
                    className="h-10 px-3.5 rounded-lg border border-slate-700 bg-[#0F1A30] hover:bg-[#172747] text-xs font-medium text-slate-100 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    Load
                  </button>
                </div>
              </form>

              <button
                type="button"
                onClick={onGenerateNewSeed}
                className="w-full h-11 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 active:scale-[0.99] text-[#040914] font-display text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-4 h-4" />
                New Seed
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
