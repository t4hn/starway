import React, { useEffect, useRef, useState } from 'react';
import { Dices, Rocket, X } from 'lucide-react';
import { GalaxyConfig } from '../types/universe';
import { generateReadableSeed } from '../simulation/prng';
import {
  detectGalaxyPreset,
  formatModifierMultiplier,
  formatModifierValueLabel,
  GALAXY_MODIFIER_BOUNDS,
  GALAXY_PRESETS,
  GalaxyModifierKey,
  GalaxyPreset,
  sanitizeGalaxyConfig,
} from '../simulation/worldGen';

export interface NewGalaxyModalProps {
  isOpen: boolean;
  currentConfig: GalaxyConfig;
  onCancel: () => void;
  onLaunchGalaxy: (config: GalaxyConfig) => void;
}

interface SliderSpec {
  key: GalaxyModifierKey;
  label: string;
  description: string;
}

const SLIDER_SPECS: readonly SliderSpec[] = [
  {
    key: 'starDensity',
    label: 'Star Density',
    description: 'Prevalence of star systems versus open deep space',
  },
  {
    key: 'nebulaCoverage',
    label: 'Nebula Coverage',
    description: 'Extent and richness of multi-sector gas clouds',
  },
  {
    key: 'exoticFrequency',
    label: 'Exotic Remnants',
    description: 'Binary & trinary stars, white dwarfs, neutron stars, black holes',
  },
  {
    key: 'phenomenaRarity',
    label: 'Cosmic Phenomena',
    description: 'Supernova remnants, magnetars, ion storms, disks & comets (0 disables)',
  },
  {
    key: 'lifeRarity',
    label: 'Spaceborne Life',
    description: 'Encounter rate in matching biomes (0 disables lifeforms)',
  },
  {
    key: 'planetAbundance',
    label: 'Planetary Richness',
    description: 'Average number of planets orbiting each star system',
  },
];

function getValueToneClass(key: GalaxyModifierKey, value: number): string {
  const label = formatModifierValueLabel(key, value);
  if (label === 'None') return 'text-slate-400';
  if (label === 'Normal') return 'text-slate-200';
  if (label === 'High' || label === 'Abundant' || label === 'Volatile') {
    return 'text-sky-300';
  }
  return 'text-amber-300';
}

export const NewGalaxyModal: React.FC<NewGalaxyModalProps> = ({
  isOpen,
  currentConfig,
  onCancel,
  onLaunchGalaxy,
}) => {
  const entropyRef = useRef<number>(Date.now());
  const [draft, setDraft] = useState<GalaxyConfig>(() => ({
    ...currentConfig,
  }));

  // Reset draft with a freshly rolled seed and current modifier baseline each time modal opens
  useEffect(() => {
    if (!isOpen) return;
    entropyRef.current += 7919 + (Date.now() % 1000);
    const freshSeed = generateReadableSeed(entropyRef.current);
    setDraft({
      ...currentConfig,
      seed: freshSeed,
    });
  }, [isOpen, currentConfig]);

  // Escape key cancels and returns untouched
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  const matchedPreset = detectGalaxyPreset(draft);

  const handleRandomizeSeed = () => {
    entropyRef.current += 6271 + (Date.now() % 997);
    const nextSeed = generateReadableSeed(entropyRef.current);
    setDraft((prev) => ({ ...prev, seed: nextSeed }));
  };

  const handleApplyPreset = (preset: GalaxyPreset) => {
    setDraft((prev) => ({
      ...prev,
      ...preset.modifiers,
    }));
  };

  const handleSliderChange = (key: GalaxyModifierKey, rawValue: number) => {
    const rounded = Math.round(rawValue * 100) / 100;
    setDraft((prev) => ({
      ...prev,
      [key]: rounded,
    }));
  };

  const handleLaunch = () => {
    const cleaned = sanitizeGalaxyConfig(
      draft,
      generateReadableSeed(entropyRef.current + 131),
    );
    onLaunchGalaxy(cleaned);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="New Galaxy Generator"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#03060E]/82 backdrop-blur-[3px] p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-xl rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-700/80 bg-[#080F1E] text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]">
        {/* Header */}
        <div className="pt-2.5 pb-3.5 px-5 border-b border-slate-800/90 shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-600/60 mx-auto mb-3 sm:hidden" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold tracking-tight text-slate-50">
                New Galaxy Generator
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Configure seed and cosmic distribution rules for a fresh galaxy
              </p>
            </div>
            <button
              type="button"
              onClick={onCancel}
              aria-label="Cancel galaxy generator"
              className="w-9 h-9 rounded-lg border border-slate-800 bg-[#0D172B] hover:bg-[#162542] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Configuration Body */}
        <div className="flex-1 min-h-0 overflow-y-auto touch-pan-y px-5 py-5 space-y-5">
          {/* Seed Input + Randomize */}
          <div className="space-y-2">
            <label
              htmlFor="new-galaxy-seed-input"
              className="block font-display text-xs font-medium text-slate-300"
            >
              Galaxy Seed
            </label>
            <div className="flex items-center gap-2">
              <input
                id="new-galaxy-seed-input"
                type="text"
                value={draft.seed}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    seed: e.target.value.toUpperCase(),
                  }))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  }
                }}
                maxLength={24}
                spellCheck={false}
                placeholder="HELIOS-265X"
                className="flex-1 min-w-0 h-11 px-3.5 rounded-lg border border-slate-700/90 bg-[#050811] font-mono text-sm text-slate-100 uppercase tracking-wider focus:outline-none focus:border-sky-400"
              />
              <button
                type="button"
                onClick={handleRandomizeSeed}
                className="h-11 px-3.5 rounded-lg border border-slate-700/90 bg-[#0D172B] hover:bg-[#162746] active:scale-[0.98] text-slate-100 font-display text-xs sm:text-sm font-medium flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                <Dices className="w-4 h-4 text-sky-300 shrink-0" />
                Randomize
              </button>
            </div>
          </div>

          {/* 3 Quick-Preset Chips */}
          <div className="space-y-2 pt-4 border-t border-slate-800/80">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-display text-xs font-medium text-slate-300">
                World Presets
              </span>
              <span className="font-mono text-[11px] text-slate-400 truncate">
                {matchedPreset ? matchedPreset.label : 'Custom'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {GALAXY_PRESETS.map((preset) => {
                const isActive = matchedPreset?.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyPreset(preset)}
                    aria-pressed={isActive}
                    className={`min-h-[44px] px-2.5 py-2 rounded-lg border font-display text-xs sm:text-sm font-medium transition-all cursor-pointer whitespace-nowrap text-center ${
                      isActive
                        ? 'border-sky-400/80 bg-sky-500/18 text-sky-100'
                        : 'border-slate-800 bg-[#0B1426] hover:bg-[#12203B] text-slate-300 hover:text-slate-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400">
              {matchedPreset
                ? matchedPreset.summary
                : 'Custom modifier curve tuned manually below'}
            </p>
          </div>

          {/* World Modifier Sliders */}
          <div className="space-y-4 pt-4 border-t border-slate-800/80">
            {SLIDER_SPECS.map((spec) => {
              const bounds = GALAXY_MODIFIER_BOUNDS[spec.key];
              const value = draft[spec.key];
              const pct =
                ((value - bounds.min) / (bounds.max - bounds.min)) * 100;
              const defaultPct =
                ((bounds.default - bounds.min) / (bounds.max - bounds.min)) *
                100;
              const qualLabel = formatModifierValueLabel(spec.key, value);
              const multLabel = formatModifierMultiplier(value);
              const toneClass = getValueToneClass(spec.key, value);

              return (
                <div key={spec.key} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <label
                      htmlFor={`slider-${spec.key}`}
                      className="font-display text-sm font-medium text-slate-100"
                    >
                      {spec.label}
                    </label>
                    <div
                      className={`font-mono text-xs tabular-nums whitespace-nowrap ${toneClass}`}
                    >
                      {qualLabel}
                      <span className="text-slate-500 mx-1.5">·</span>
                      <span>{multLabel}</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    {spec.description}
                  </p>
                  <div className="relative pt-0.5">
                    {/* Subtle baseline tick at 1.0x */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-[21px] w-px h-2 bg-slate-500/70"
                      style={{ left: `${defaultPct}%` }}
                    />
                    <input
                      id={`slider-${spec.key}`}
                      type="range"
                      min={bounds.min}
                      max={bounds.max}
                      step={bounds.step}
                      value={value}
                      onChange={(e) =>
                        handleSliderChange(spec.key, Number(e.target.value))
                      }
                      style={
                        {
                          '--slider-pct': `${Math.max(0, Math.min(100, pct))}%`,
                        } as React.CSSProperties
                      }
                      className="galaxy-slider"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 pt-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom,20px))] border-t border-slate-800/90 bg-[#060C19] shrink-0 space-y-3">
          <div className="font-mono text-[11px] text-slate-400 text-center tabular-nums">
            Clears charted sectors & resets ship to Sector (16, 16)
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onCancel}
              className="h-11 px-4 rounded-lg border border-slate-700/90 bg-[#0D172B] hover:bg-[#152442] text-slate-200 font-display text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleLaunch}
              className="h-11 px-4 rounded-lg bg-sky-400 hover:bg-sky-300 active:scale-[0.98] text-[#040914] font-display text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
            >
              <Rocket className="w-4 h-4 shrink-0" />
              Launch Galaxy
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
