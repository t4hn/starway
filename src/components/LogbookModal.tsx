import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Filter,
  Lock,
  MapPin,
  Pickaxe,
  X,
} from 'lucide-react';
import {
  DepositRichness,
  LogbookCategory,
  LogbookEntry,
  ProspectedSiteRecord,
  ResourceId,
  UniverseState,
} from '../types/universe';
import {
  getLogbookProgressStats,
  LOGBOOK_CATALOG,
  LOGBOOK_CATEGORIES,
  SURVEY_MILESTONES,
} from '../simulation/logbook';
import {
  formatDepositRichness,
  formatResourceCategory,
  formatResourceRarity,
  getResourceDef,
  getResourceRarityTextClass,
  getRichnessRank,
  RESOURCE_LIST,
} from '../simulation/resources';

export interface LogbookModalProps {
  isOpen: boolean;
  state: UniverseState;
  onClose: () => void;
}

type LogbookTab = LogbookCategory | 'PROSPECTS';

interface ResourceProspectHit {
  resourceId: ResourceId;
  richness: DepositRichness;
  site: ProspectedSiteRecord;
  archetypeTitle: string;
}

const RichnessBadgeInline: React.FC<{ richness: DepositRichness }> = ({
  richness,
}) => {
  const rank = getRichnessRank(richness);
  const label = formatDepositRichness(richness);
  const textClass =
    rank === 3
      ? 'text-emerald-300'
      : rank === 2
        ? 'text-sky-300'
        : 'text-slate-400';
  const barClass =
    rank === 3
      ? 'bg-emerald-400'
      : rank === 2
        ? 'bg-sky-400'
        : 'bg-slate-400';

  return (
    <span className="inline-flex items-center gap-1 font-mono text-[10px] whitespace-nowrap">
      <span className="inline-flex items-end gap-[2px] h-2" aria-hidden="true">
        <span
          className={`w-[2.5px] h-1 rounded-[1px] ${
            rank >= 1 ? barClass : 'bg-slate-700/70'
          }`}
        />
        <span
          className={`w-[2.5px] h-1.5 rounded-[1px] ${
            rank >= 2 ? barClass : 'bg-slate-700/70'
          }`}
        />
        <span
          className={`w-[2.5px] h-2 rounded-[1px] ${
            rank >= 3 ? barClass : 'bg-slate-700/70'
          }`}
        />
      </span>
      <span className={textClass}>{label}</span>
    </span>
  );
};

export const LogbookModal: React.FC<LogbookModalProps> = ({
  isOpen,
  state,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<LogbookTab>('STARS_REMNANTS');
  const [showMilestones, setShowMilestones] = useState<boolean>(false);
  const [expandedSites, setExpandedSites] = useState<Record<string, boolean>>(
    {},
  );
  const [selectedResourceFilter, setSelectedResourceFilter] = useState<
    ResourceId | 'ALL'
  >('ALL');
  const [richOnly, setRichOnly] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const stats = useMemo(
    () => getLogbookProgressStats(state.logbook),
    [state.logbook],
  );

  // Build deduplicated galactic resource prospect index from all scanned Logbook sites
  const allProspectHits = useMemo(() => {
    const hits: ResourceProspectHit[] = [];
    const seenKeys = new Set<string>();

    for (const spec of LOGBOOK_CATALOG) {
      const entry: LogbookEntry | undefined = state.logbook[spec.id];
      if (!entry) continue;
      for (const site of entry.prospectedSites) {
        for (const dep of site.deposits) {
          const dedupKey = `${site.bodyId}::${dep.resourceId}`;
          if (seenKeys.has(dedupKey)) continue;
          seenKeys.add(dedupKey);
          hits.push({
            resourceId: dep.resourceId,
            richness: dep.richness,
            site,
            archetypeTitle: spec.title,
          });
        }
      }
    }

    hits.sort((a, b) => {
      const rankDiff =
        getRichnessRank(b.richness) - getRichnessRank(a.richness);
      if (rankDiff !== 0) return rankDiff;
      return b.site.scannedAt - a.site.scannedAt;
    });
    return hits;
  }, [state.logbook]);

  const discoveredResourceIds = useMemo(() => {
    const set = new Set<ResourceId>();
    for (const hit of allProspectHits) {
      set.add(hit.resourceId);
    }
    return RESOURCE_LIST.filter((r) => set.has(r.id));
  }, [allProspectHits]);

  const filteredProspects = useMemo(() => {
    return allProspectHits.filter((hit) => {
      if (
        selectedResourceFilter !== 'ALL' &&
        hit.resourceId !== selectedResourceFilter
      ) {
        return false;
      }
      if (richOnly && hit.richness !== 'RICH') {
        return false;
      }
      return true;
    });
  }, [allProspectHits, selectedResourceFilter, richOnly]);

  if (!isOpen) return null;

  const categoryEntries =
    activeTab !== 'PROSPECTS'
      ? LOGBOOK_CATALOG.filter((spec) => spec.category === activeTab).sort(
          (a, b) => {
            const aDisc = state.logbook[a.id] ? 1 : 0;
            const bDisc = state.logbook[b.id] ? 1 : 0;
            return bDisc - aDisc;
          },
        )
      : [];

  const toggleExpandSites = (id: string) => {
    setExpandedSites((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Galactic Logbook"
      className="fixed inset-0 z-40 flex flex-col w-full h-[100dvh] bg-ui-base text-slate-100 overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 sm:px-6 pt-[max(0.85rem,env(safe-area-inset-top,14px))] pb-3.5 border-b border-slate-800/90 bg-ui-header/95 shrink-0">
        <div className="w-full max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl border border-amber-500/40 bg-[#21190B] flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-semibold tracking-tight text-slate-50 truncate">
                Galactic Logbook
              </h2>
              <div className="font-mono text-[11px] text-slate-400 tabular-nums truncate">
                {stats.discoveredCount} / {stats.totalCount} Cataloged ·{' '}
                {stats.percent}% Survey Complete
                {stats.currentMilestone
                  ? ` · ${stats.currentMilestone.title}`
                  : ''}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Logbook"
            className="w-9 h-9 rounded-lg border border-slate-800/90 bg-ui-control/80 hover:bg-ui-hover text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Survey Completion & Milestone Strip */}
      <div className="px-4 sm:px-6 py-3 border-b border-slate-800/80 bg-ui-band/85 shrink-0">
        <div className="w-full max-w-4xl mx-auto space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0 text-xs">
              <Award className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="text-slate-200 truncate">
                {stats.nextMilestone
                  ? `Next Milestone: ${stats.nextMilestone.title} (${stats.discoveredCount}/${stats.nextMilestone.requiredCount})`
                  : 'All Survey Milestones Achieved — Master of the Wake'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowMilestones((v) => !v)}
              className="font-mono text-[11px] text-amber-300/90 hover:text-amber-200 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              Milestones
              {showMilestones ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-cyan-400 to-amber-300 transition-all duration-300"
              style={{ width: `${stats.percent}%` }}
            />
          </div>

          {showMilestones && (
            <div className="pt-1.5 grid grid-cols-1 sm:grid-cols-5 gap-2">
              {SURVEY_MILESTONES.map((m) => {
                const earned = stats.discoveredCount >= m.requiredCount;
                return (
                  <div
                    key={m.id}
                    className={`rounded-lg border px-2.5 py-2 ${
                      earned
                        ? 'border-amber-400/45 bg-amber-950/25'
                        : 'border-slate-800/80 bg-ui-base/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 font-mono text-[10px] tabular-nums">
                      <span
                        className={
                          earned ? 'text-amber-300' : 'text-slate-500'
                        }
                      >
                        {m.requiredCount} entries
                      </span>
                      {earned && (
                        <Check className="w-3 h-3 text-amber-300 shrink-0" />
                      )}
                    </div>
                    <div
                      className={`font-display text-xs font-medium mt-0.5 leading-snug ${
                        earned ? 'text-amber-100' : 'text-slate-400'
                      }`}
                    >
                      {m.title}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Category & Resource Prospect Tabs */}
      <div className="px-4 sm:px-6 py-2.5 border-b border-slate-800/80 bg-ui-base/90 shrink-0 overflow-x-auto">
        <div className="w-full max-w-4xl mx-auto">
          <div className="flex items-center gap-1.5 min-w-max">
            {LOGBOOK_CATEGORIES.map((cat) => {
              const catStats = stats.byCategory[cat.id];
              const isActive = activeTab === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveTab(cat.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg border font-display text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'border-sky-400/70 bg-ui-accent-bg text-sky-100'
                      : 'border-slate-800/90 bg-ui-card text-slate-400 hover:text-slate-200 hover:border-slate-700'
                  }`}
                >
                  <span>{cat.label}</span>
                  <span className="font-mono text-[10px] opacity-75 tabular-nums">
                    {catStats.discovered}/{catStats.total}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setActiveTab('PROSPECTS')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg border font-display text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'PROSPECTS'
                  ? 'border-emerald-400/70 bg-[#0A2622] text-emerald-100'
                  : 'border-slate-800/90 bg-ui-card text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              <Pickaxe className="w-3.5 h-3.5" />
              <span>Resource Prospects</span>
              <span className="font-mono text-[10px] opacity-75 tabular-nums">
                {allProspectHits.length}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Body */}
      <div className="flex-1 min-h-0 overflow-y-auto touch-pan-y px-4 sm:px-6 py-4 pb-[max(2rem,env(safe-area-inset-bottom,32px))]">
        <div className="w-full max-w-4xl mx-auto space-y-3">
          {activeTab !== 'PROSPECTS' ? (
            categoryEntries.map((spec) => {
              const entry = state.logbook[spec.id];
              if (!entry) {
                return (
                  <div
                    key={spec.id}
                    className="rounded-xl border border-slate-800/75 bg-ui-header/70 px-4 py-3.5 flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg border border-slate-800 bg-ui-base flex items-center justify-center shrink-0 mt-0.5">
                        <Lock className="w-3.5 h-3.5 text-slate-500" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-display text-sm font-medium text-slate-400">
                          Uncharted Classification
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                          Field Hint: {spec.fieldHint}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-[10px] text-slate-600 uppercase shrink-0">
                      Undiscovered
                    </span>
                  </div>
                );
              }

              const isExpanded = Boolean(expandedSites[spec.id]);
              const visibleSites = isExpanded
                ? entry.prospectedSites
                : entry.prospectedSites.slice(0, 2);

              return (
                <article
                  key={spec.id}
                  className="rounded-xl border border-slate-800/90 bg-ui-card/90 p-4 space-y-3"
                >
                  {/* Entry Heading */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full mt-1 shrink-0 ring-2 ring-slate-900"
                        style={{ backgroundColor: spec.accentColor }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <h3 className="font-display text-base font-semibold text-slate-50 leading-snug">
                          {spec.title}
                        </h3>
                        <div className="font-mono text-[11px] text-slate-400 tabular-nums mt-0.5">
                          {spec.subtitle} · {entry.scanCount}{' '}
                          {entry.scanCount === 1 ? 'scan' : 'scans'}
                        </div>
                      </div>
                    </div>

                    <div className="text-right font-mono text-[10.5px] text-slate-400 tabular-nums shrink-0">
                      <div className="text-slate-500">First Logged</div>
                      <div className="text-sky-300">
                        {entry.firstSectorName} ({entry.firstGridX},{' '}
                        {entry.firstGridY})
                      </div>
                    </div>
                  </div>

                  {/* Description */}
                  <p className="text-xs sm:text-[13px] text-slate-300/90 leading-relaxed">
                    {spec.description}
                  </p>

                  {/* Typical Resources Line */}
                  {spec.typicalResources.length > 0 && (
                    <div className="font-mono text-[11px] text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-slate-500">Yield Profile:</span>
                      {spec.typicalResources.map((rid, idx) => {
                        const rDef = getResourceDef(rid);
                        return (
                          <span
                            key={rid}
                            className="inline-flex items-center gap-1 text-slate-300"
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: rDef.accentColor }}
                              aria-hidden="true"
                            />
                            {rDef.name}
                            {idx < spec.typicalResources.length - 1 ? (
                              <span className="text-slate-600 ml-1">·</span>
                            ) : null}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* Prospected Sites */}
                  {entry.prospectedSites.length > 0 && (
                    <div className="rounded-lg border border-slate-800/80 bg-ui-base/85 px-3 py-2.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] text-slate-500 uppercase tracking-wider">
                          Prospected Sites ({entry.prospectedSites.length})
                        </span>
                        {entry.prospectedSites.length > 2 && (
                          <button
                            type="button"
                            onClick={() => toggleExpandSites(spec.id)}
                            className="font-mono text-[10.5px] text-sky-300 hover:text-sky-200 cursor-pointer"
                          >
                            {isExpanded
                              ? 'Show fewer'
                              : `Show all ${entry.prospectedSites.length}`}
                          </button>
                        )}
                      </div>

                      <div className="space-y-2">
                        {visibleSites.map((site) => (
                          <div
                            key={site.bodyId}
                            className="pt-2 border-t border-slate-800/70 first:pt-0 first:border-t-0 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-slate-100 truncate">
                                {site.bodyName}
                              </span>
                              <span className="font-mono text-[10.5px] text-sky-300/90 tabular-nums shrink-0 flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-sky-400/70" />
                                {site.sectorName} ({site.gridX}, {site.gridY})
                              </span>
                            </div>
                            {site.deposits.length > 0 && (
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                {site.deposits.map((dep) => {
                                  const rDef = getResourceDef(dep.resourceId);
                                  return (
                                    <span
                                      key={`${site.bodyId}-${dep.resourceId}`}
                                      className="inline-flex items-center gap-1.5 text-[11px] text-slate-300"
                                    >
                                      <span
                                        className="w-1.5 h-1.5 rounded-full shrink-0"
                                        style={{
                                          backgroundColor: rDef.accentColor,
                                        }}
                                        aria-hidden="true"
                                      />
                                      <span>{rDef.name}</span>
                                      <RichnessBadgeInline
                                        richness={dep.richness}
                                      />
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          ) : (
            <div className="space-y-3.5">
              {/* Interactive Resource Filter Bar */}
              <div className="rounded-xl border border-slate-800/90 bg-ui-band/85 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-400">
                    <Filter className="w-3.5 h-3.5 text-slate-400" />
                    <span>Filter by Prospected Resource</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRichOnly((v) => !v)}
                    aria-pressed={richOnly}
                    className={`min-h-[30px] px-2.5 py-1 rounded-lg border font-mono text-[10.5px] transition-colors cursor-pointer whitespace-nowrap ${
                      richOnly
                        ? 'border-emerald-400/70 bg-emerald-950/50 text-emerald-200'
                        : 'border-slate-700/80 bg-ui-card text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {richOnly ? 'Rich Seams Only: ON' : 'Rich Seams Only'}
                  </button>
                </div>

                {discoveredResourceIds.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedResourceFilter('ALL')}
                      className={`min-h-[30px] px-2.5 py-1 rounded-lg border font-mono text-[10.5px] transition-colors cursor-pointer ${
                        selectedResourceFilter === 'ALL'
                          ? 'border-sky-400/70 bg-ui-accent-bg text-sky-100'
                          : 'border-slate-800 bg-ui-header text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      All Resources
                    </button>
                    {discoveredResourceIds.map((res) => {
                      const active = selectedResourceFilter === res.id;
                      return (
                        <button
                          key={res.id}
                          type="button"
                          onClick={() => setSelectedResourceFilter(res.id)}
                          className={`min-h-[30px] px-2.5 py-1 rounded-lg border font-mono text-[10.5px] flex items-center gap-1.5 transition-colors cursor-pointer ${
                            active
                              ? 'border-sky-400/70 bg-ui-accent-bg text-sky-100'
                              : 'border-slate-800 bg-ui-header text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: res.accentColor }}
                            aria-hidden="true"
                          />
                          {res.name}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    Scan planets, moons, asteroid belts, phenomena, or
                    spaceborne life with your Sensor Pulse to catalog resource
                    seams across the galaxy.
                  </p>
                )}
              </div>

              {/* Matching Prospected Seams */}
              {filteredProspects.length > 0 ? (
                <div className="space-y-2">
                  {filteredProspects.map((hit) => {
                    const def = getResourceDef(hit.resourceId);
                    return (
                      <div
                        key={`${hit.site.bodyId}-${hit.resourceId}`}
                        className="rounded-xl border border-slate-800/90 bg-ui-card/85 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0"
                            style={{ backgroundColor: def.accentColor }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-display text-sm font-semibold text-slate-100">
                                {def.name}
                              </span>
                              <RichnessBadgeInline richness={hit.richness} />
                            </div>
                            <div className="font-mono text-[11px] text-slate-400 tabular-nums mt-0.5 truncate">
                              {hit.site.bodyName} · {hit.archetypeTitle} ·{' '}
                              {formatResourceCategory(def.category)} ·{' '}
                              <span
                                className={getResourceRarityTextClass(
                                  def.rarity,
                                )}
                              >
                                {formatResourceRarity(def.rarity)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="font-mono text-[11px] text-sky-300 tabular-nums flex items-center gap-1 sm:text-right shrink-0">
                          <MapPin className="w-3.5 h-3.5 text-sky-400/75 shrink-0" />
                          <span>
                            {hit.site.sectorName} ({hit.site.gridX},{' '}
                            {hit.site.gridY})
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-800/80 bg-ui-header/75 p-5 text-center text-xs text-slate-400">
                  {allProspectHits.length === 0
                    ? 'No prospected deposits logged yet. Fire a Sensor Pulse near worlds or asteroid belts to populate your galactic resource index.'
                    : 'No logged deposits match the current resource filter.'}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
