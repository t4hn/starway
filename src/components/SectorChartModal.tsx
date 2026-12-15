import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Crosshair,
  Home,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { UniverseState } from '../types/universe';
import { getDiscoveryState } from '../simulation/engine';
import {
  axialToHexPlane,
  hexDistance,
  hexPlaneToAxial,
  SQRT3,
} from '../simulation/hexMath';
import {
  formatBioSpeciesHabitat,
  formatBioSpeciesName,
  formatPhenomenonKindName,
  formatPhenomenonSubtitle,
  formatRegionLabel,
  formatSectorKindLabel,
  formatStarClassification,
  formatTagLabel,
  getBioSpeciesAccentColor,
  getPhenomenonAccentColor,
  sectorKey,
} from '../simulation/worldGen';

export interface SectorChartModalProps {
  isOpen: boolean;
  suppressEscape?: boolean;
  state: UniverseState;
  onClose: () => void;
  onGenerateNewSeed: () => void;
  onApplyCustomSeed: (seed: string) => void;
  onToggleBookmark: (gridX: number, gridY: number) => void;
  onSetHomeBase: (gridX: number, gridY: number, stationName?: string) => void;
  onRenameHomeBase: (stationName: string) => void;
}

const BASE_HEX_RADIUS = 22;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 2.6;
const PAN_DURATION_MS = 320;

type SidePanelTab = 'INSPECTOR' | 'BOOKMARKS';

interface CameraState {
  /** Unbounded unit-radius hex-plane coordinate at the center of the chart canvas. */
  cx: number;
  cy: number;
  zoom: number;
}

interface NotableDiscovery {
  key: string;
  gridX: number;
  gridY: number;
  title: string;
  category: string;
  accentColor: string;
  priority: number;
}

interface PanAnimation {
  rafId: number;
  startTime: number;
  fromCx: number;
  fromCy: number;
  fromZoom: number;
  toCx: number;
  toCy: number;
  toZoom: number;
}

function positiveMod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export const SectorChartModal: React.FC<SectorChartModalProps> = ({
  isOpen,
  suppressEscape = false,
  state,
  onClose,
  onGenerateNewSeed,
  onApplyCustomSeed,
  onToggleBookmark,
  onSetHomeBase,
  onRenameHomeBase,
}) => {
  const [selectedCoords, setSelectedCoords] = useState<{
    x: number;
    y: number;
  }>({ x: state.currentGridX, y: state.currentGridY });
  const [sideTab, setSideTab] = useState<SidePanelTab>('INSPECTOR');
  const [seedDraft, setSeedDraft] = useState<string>(state.globalSeed);
  const [zoomPercent, setZoomPercent] = useState<number>(115);
  const [confirmingRelocate, setConfirmingRelocate] = useState<boolean>(false);
  const [editingStationName, setEditingStationName] = useState<boolean>(false);
  const [stationNameDraft, setStationNameDraft] = useState<string>('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({
    width: 480,
    height: 360,
  });

  const initialPlane = axialToHexPlane(state.currentGridX, state.currentGridY);
  const cameraRef = useRef<CameraState>({
    cx: initialPlane.x,
    cy: initialPlane.y,
    zoom: 1.15,
  });

  const panAnimRef = useRef<PanAnimation | null>(null);

  // Active pointers for smooth touch drag-to-pan and two-finger pinch-to-zoom
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    isDragging: boolean;
    startX: number;
    startY: number;
    lastMidX: number;
    lastMidY: number;
    lastPinchDist: number;
    movedDistance: number;
  }>({
    isDragging: false,
    startX: 0,
    startY: 0,
    lastMidX: 0,
    lastMidY: 0,
    lastPinchDist: 0,
    movedDistance: 0,
  });

  const cancelPanAnimation = useCallback(() => {
    if (panAnimRef.current !== null) {
      window.cancelAnimationFrame(panAnimRef.current.rafId);
      panAnimRef.current = null;
    }
  }, []);

  const clampCamera = useCallback((cam: CameraState): CameraState => {
    const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cam.zoom));
    return { cx: cam.cx, cy: cam.cy, zoom };
  }, []);

  const drawChart = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = sizeRef.current;
    const { cx, cy, zoom } = cameraRef.current;
    const hexR = BASE_HEX_RADIUS * zoom;
    const cellRef = hexR * 1.65;

    // Clear deep chart canvas
    ctx.fillStyle = '#04070F';
    ctx.fillRect(0, 0, width, height);

    const halfW = width * 0.5;
    const halfH = height * 0.5;

    // Visible bounds in unit-radius hex plane space
    const minPx = cx - halfW / hexR - 2;
    const maxPx = cx + halfW / hexR + 2;
    const minPy = cy - halfH / hexR - 2;
    const maxPy = cy + halfH / hexR + 2;

    const startQ = Math.floor(minPx / 1.5) - 1;
    const endQ = Math.ceil(maxPx / 1.5) + 1;

    const gap = Math.max(0.7, Math.min(1.8, hexR * 0.055));
    const drawR = Math.max(2, hexR - gap);
    const halfDrawR = drawR * 0.5;
    const apothem = drawR * SQRT3 * 0.5;

    const traceFlatTopHex = (mx: number, my: number, r: number) => {
      const hr = r * 0.5;
      const ap = r * SQRT3 * 0.5;
      ctx.beginPath();
      ctx.moveTo(mx + r, my);
      ctx.lineTo(mx + hr, my + ap);
      ctx.lineTo(mx - hr, my + ap);
      ctx.lineTo(mx - r, my);
      ctx.lineTo(mx - hr, my - ap);
      ctx.lineTo(mx + hr, my - ap);
      ctx.closePath();
    };

    let selectedCenter: { x: number; y: number } | null = null;
    let currentCenter: { x: number; y: number } | null = null;
    let homeCenter: { x: number; y: number } | null = null;

    for (let q = startQ; q <= endQ; q++) {
      const startR = Math.floor(minPy / SQRT3 - 0.5 * q) - 1;
      const endR = Math.ceil(maxPy / SQRT3 - 0.5 * q) + 1;

      for (let r = startR; r <= endR; r++) {
        const planeX = 1.5 * q;
        const planeY = SQRT3 * (r + 0.5 * q);
        const midX = halfW + (planeX - cx) * hexR;
        const midY = halfH + (planeY - cy) * hexR;

        if (
          midX < -hexR * 1.2 ||
          midX > width + hexR * 1.2 ||
          midY < -hexR * 1.2 ||
          midY > height + hexR * 1.2
        ) {
          continue;
        }

        const key = sectorKey(q, r);
        const disc = getDiscoveryState(state.discovery, q, r);
        const sector = state.sectors[key];
        const isCurrent = q === state.currentGridX && r === state.currentGridY;
        const isSelected = q === selectedCoords.x && r === selectedCoords.y;
        const isBookmarked = Boolean(state.bookmarks[key]);
        const isHome =
          state.homeBase !== null &&
          state.homeBase.q === q &&
          state.homeBase.r === r;

        if (isSelected) selectedCenter = { x: midX, y: midY };
        if (isCurrent) currentCenter = { x: midX, y: midY };
        if (isHome) homeCenter = { x: midX, y: midY };

        // Hex fill based on strict fog of war
        traceFlatTopHex(midX, midY, drawR);
        if (disc === 'VISITED') {
          ctx.fillStyle = '#101D36';
        } else if (disc === 'SCANNED') {
          ctx.fillStyle = '#091224';
        } else {
          ctx.fillStyle = '#050811';
        }
        ctx.fill();

        // Subtle colored nebula tinting on scanned/visited nebula hexes only
        if (
          (disc === 'VISITED' || disc === 'SCANNED') &&
          sector &&
          sector.nebula.isNebula
        ) {
          const tintAlpha =
            disc === 'VISITED'
              ? 0.17 + sector.nebula.intensity * 0.16
              : 0.1 + sector.nebula.intensity * 0.1;
          ctx.fillStyle = `rgba(${sector.nebula.rgb}, ${tintAlpha.toFixed(3)})`;
          ctx.fill();
        }

        // Hex hairline border
        ctx.strokeStyle = isBookmarked
          ? 'rgba(245, 158, 11, 0.72)'
          : disc === 'VISITED'
            ? 'rgba(71, 85, 105, 0.68)'
            : disc === 'SCANNED'
              ? 'rgba(51, 65, 85, 0.52)'
              : 'rgba(15, 23, 42, 0.78)';
        ctx.lineWidth = isBookmarked ? 1.35 : 1;
        ctx.stroke();

        // Draw sector contents strictly according to fog of war
        if (disc === 'SCANNED' && sector && sector.stars.length > 0) {
          const pingR = Math.max(3, cellRef * 0.21);
          ctx.save();
          ctx.strokeStyle =
            sector.kind === 'EXOTIC_SYSTEM'
              ? 'rgba(245, 158, 11, 0.58)'
              : 'rgba(56, 189, 248, 0.52)';
          ctx.lineWidth = 1.1;
          ctx.setLineDash([2.5, 2.5]);
          ctx.beginPath();
          ctx.arc(midX, midY, pingR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle =
            sector.kind === 'EXOTIC_SYSTEM'
              ? 'rgba(245, 158, 11, 0.74)'
              : 'rgba(56, 189, 248, 0.68)';
          ctx.beginPath();
          ctx.arc(midX, midY, Math.max(1.5, cellRef * 0.062), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (disc === 'VISITED' && sector) {
          const showSubLabel = hexR >= 20;
          const iconY = showSubLabel ? midY - apothem * 0.16 : midY;
          const primary = sector.stars[0];

          if (sector.kind === 'SINGLE_STAR' && primary) {
            const sr = Math.max(2.6, cellRef * 0.13);
            ctx.fillStyle = primary.glowColor;
            ctx.beginPath();
            ctx.arc(midX, iconY, sr * 1.9, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = primary.color;
            ctx.beginPath();
            ctx.arc(midX, iconY, sr, 0, Math.PI * 2);
            ctx.fill();
          } else if (sector.kind === 'BINARY_STAR') {
            const sr = Math.max(2.1, cellRef * 0.105);
            ctx.fillStyle = sector.stars[0]?.color ?? '#FCD34D';
            ctx.beginPath();
            ctx.arc(midX - sr * 1.1, iconY - sr * 0.25, sr, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = sector.stars[1]?.color ?? '#93C5FD';
            ctx.beginPath();
            ctx.arc(midX + sr * 1.1, iconY + sr * 0.35, sr * 0.82, 0, Math.PI * 2);
            ctx.fill();
          } else if (sector.kind === 'TRINARY_STAR') {
            const sr = Math.max(1.9, cellRef * 0.09);
            ctx.fillStyle = sector.stars[0]?.color ?? '#FCD34D';
            ctx.beginPath();
            ctx.arc(midX, iconY - sr * 1.2, sr, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = sector.stars[1]?.color ?? '#93C5FD';
            ctx.beginPath();
            ctx.arc(midX - sr * 1.15, iconY + sr * 0.9, sr * 0.85, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = sector.stars[2]?.color ?? '#FB923C';
            ctx.beginPath();
            ctx.arc(midX + sr * 1.15, iconY + sr * 0.9, sr * 0.85, 0, Math.PI * 2);
            ctx.fill();
          } else if (sector.kind === 'EXOTIC_SYSTEM' && primary) {
            const sr = Math.max(2.8, cellRef * 0.13);
            if (primary.objectKind === 'BLACK_HOLE') {
              ctx.strokeStyle = '#F59E0B';
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.ellipse(midX, iconY, sr * 1.85, sr * 0.72, -0.35, 0, Math.PI * 2);
              ctx.stroke();
              ctx.fillStyle = '#02040A';
              ctx.beginPath();
              ctx.arc(midX, iconY, sr * 0.95, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = '#FEF3C7';
              ctx.lineWidth = 1;
              ctx.stroke();
            } else if (primary.objectKind === 'NEUTRON_STAR') {
              ctx.strokeStyle = 'rgba(103, 232, 249, 0.85)';
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.moveTo(midX - sr * 2.0, iconY - sr * 1.15);
              ctx.lineTo(midX + sr * 2.0, iconY + sr * 1.15);
              ctx.stroke();
              ctx.fillStyle = '#ECFEFF';
              ctx.beginPath();
              ctx.arc(midX, iconY, sr * 0.75, 0, Math.PI * 2);
              ctx.fill();
            } else {
              // White Dwarf
              ctx.strokeStyle = 'rgba(186, 230, 253, 0.75)';
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.moveTo(midX - sr * 1.55, iconY);
              ctx.lineTo(midX + sr * 1.55, iconY);
              ctx.moveTo(midX, iconY - sr * 1.55);
              ctx.lineTo(midX, iconY + sr * 1.55);
              ctx.stroke();
              ctx.fillStyle = '#FFFFFF';
              ctx.beginPath();
              ctx.arc(midX, iconY, sr * 0.7, 0, Math.PI * 2);
              ctx.fill();
            }
          } else if (sector.pois.length > 0) {
            const sr = Math.max(2.5, cellRef * 0.12);
            ctx.strokeStyle = sector.pois[0].color;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(midX, iconY - sr);
            ctx.lineTo(midX + sr, iconY);
            ctx.lineTo(midX, iconY + sr);
            ctx.lineTo(midX - sr, iconY);
            ctx.closePath();
            ctx.stroke();
          }

          if (showSubLabel) {
            ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
            ctx.font = `500 ${Math.min(10, Math.max(8, hexR * 0.36))}px "IBM Plex Mono", monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            const label =
              sector.kind === 'DEEP_SPACE'
                ? sector.pois.length > 0
                  ? `${sector.pois.length} poi`
                  : ''
                : `${sector.planets.length}p`;
            if (label) {
              ctx.fillText(label, midX, midY + apothem - 2.5);
            }
          }
        }

        // Amber bookmark wedge tucked cleanly into the NW vertex of pinned hexes
        if (isBookmarked) {
          const frac = 0.38;
          const v4x = midX - halfDrawR;
          const v4y = midY - apothem;
          const alongTopX = v4x + drawR * frac;
          const alongTopY = v4y;
          const alongNwX = v4x - halfDrawR * frac;
          const alongNwY = v4y + apothem * frac;
          ctx.fillStyle = '#F59E0B';
          ctx.beginPath();
          ctx.moveTo(v4x, v4y);
          ctx.lineTo(alongTopX, alongTopY);
          ctx.lineTo(alongNwX, alongNwY);
          ctx.closePath();
          ctx.fill();
        }

        // Subtle organic micro-dot inside SE corner for visited sectors with sighted spaceborne life
        if (
          disc === 'VISITED' &&
          sector &&
          sector.sightedSpecies.length > 0
        ) {
          const bioR = Math.max(2.2, Math.min(3.5, hexR * 0.13));
          ctx.fillStyle = getBioSpeciesAccentColor(sector.sightedSpecies[0]);
          ctx.beginPath();
          ctx.arc(
            midX + halfDrawR * 0.72,
            midY + apothem * 0.52,
            bioR,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }

        // Subtle anomaly micro-diamond inside SW corner for visited sectors with sighted cosmic phenomena
        if (
          disc === 'VISITED' &&
          sector &&
          sector.sightedPhenomena.length > 0
        ) {
          const pR = Math.max(2.3, Math.min(3.8, hexR * 0.14));
          const px = midX - halfDrawR * 0.72;
          const py = midY + apothem * 0.52;
          ctx.fillStyle = getPhenomenonAccentColor(sector.sightedPhenomena[0]);
          ctx.beginPath();
          ctx.moveTo(px, py - pR);
          ctx.lineTo(px + pR, py);
          ctx.lineTo(px, py + pR);
          ctx.lineTo(px - pR, py);
          ctx.closePath();
          ctx.fill();
        }

        // Player ship current sector beacon tucked near NE vertex
        if (isCurrent) {
          const badgeR = Math.max(2.6, Math.min(4.4, hexR * 0.16));
          const bx = midX + halfDrawR * 0.72;
          const by = midY - apothem * 0.56;
          ctx.fillStyle = '#38BDF8';
          ctx.beginPath();
          ctx.moveTo(bx, by - badgeR);
          ctx.lineTo(bx + badgeR, by);
          ctx.lineTo(bx, by + badgeR);
          ctx.lineTo(bx - badgeR, by);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // Distinct Home Base Beacon highlight & iconic Home Beacon glyph on top of borders
    if (homeCenter) {
      ctx.save();
      traceFlatTopHex(homeCenter.x, homeCenter.y, Math.max(2, drawR - 1.2));
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.lineWidth = 1.65;
      ctx.stroke();

      // Crisp golden Home Beacon house-spire glyph perched at top-center of hex
      const s = Math.max(3.6, Math.min(6.4, hexR * 0.24));
      const hx = homeCenter.x;
      const hy = homeCenter.y - apothem * 0.62;

      ctx.fillStyle = '#04070F';
      ctx.beginPath();
      ctx.arc(hx, hy, s * 1.15, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FBBF24';
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(hx, hy - s * 0.92);
      ctx.lineTo(hx + s * 0.95, hy - s * 0.05);
      ctx.lineTo(hx + s * 0.62, hy - s * 0.05);
      ctx.lineTo(hx + s * 0.62, hy + s * 0.78);
      ctx.lineTo(hx - s * 0.62, hy + s * 0.78);
      ctx.lineTo(hx - s * 0.62, hy - s * 0.05);
      ctx.lineTo(hx - s * 0.95, hy - s * 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Crisp current-ship inner accent & selected-hex outline rendered on top of interlocking borders
    if (currentCenter) {
      ctx.save();
      traceFlatTopHex(currentCenter.x, currentCenter.y, Math.max(2, drawR - 2));
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    if (selectedCenter) {
      ctx.save();
      traceFlatTopHex(selectedCenter.x, selectedCenter.y, drawR);
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2.1;
      ctx.stroke();
      ctx.restore();
    }

    // Coordinate ruler labels along top (q columns) and left (r rows at ship's column)
    const step = hexR < 11 ? 8 : hexR < 16 ? 4 : hexR < 24 ? 2 : 1;
    ctx.font = '500 9.5px "IBM Plex Mono", monospace';

    // Top q column ticks
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let q = startQ; q <= endQ; q++) {
      if (positiveMod(q, step) !== 0 && q !== state.currentGridX) continue;
      const sx = halfW + (1.5 * q - cx) * hexR;
      if (sx < 26 || sx > width - 12) continue;
      ctx.fillStyle =
        q === state.currentGridX
          ? 'rgba(56, 189, 248, 0.95)'
          : 'rgba(148, 163, 184, 0.58)';
      ctx.fillText(String(q), sx, 5);
    }

    // Left r row ticks (aligned to the axial column currently near the viewport center)
    const refQ = Math.round((cx * 2) / 3);
    const startLeftR = Math.floor(minPy / SQRT3 - 0.5 * refQ) - 1;
    const endLeftR = Math.ceil(maxPy / SQRT3 - 0.5 * refQ) + 1;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let r = startLeftR; r <= endLeftR; r++) {
      if (positiveMod(r, step) !== 0 && r !== state.currentGridY) continue;
      const sy = halfH + (SQRT3 * (r + 0.5 * refQ) - cy) * hexR;
      if (sy < 20 || sy > height - 12) continue;
      ctx.fillStyle =
        r === state.currentGridY
          ? 'rgba(56, 189, 248, 0.95)'
          : 'rgba(148, 163, 184, 0.58)';
      ctx.fillText(String(r), 5, sy);
    }
  }, [selectedCoords, state]);

  const drawChartRef = useRef(drawChart);
  drawChartRef.current = drawChart;

  /** Smoothly pans & centers the Star Chart camera onto axial hex (gridX, gridY) without moving the ship. */
  const panToSector = useCallback(
    (gridX: number, gridY: number, minZoom?: number) => {
      cancelPanAnimation();
      setSelectedCoords({ x: gridX, y: gridY });

      const from = cameraRef.current;
      const targetPlane = axialToHexPlane(gridX, gridY);
      const toCx = targetPlane.x;
      const toCy = targetPlane.y;
      const toZoom = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, minZoom !== undefined ? Math.max(from.zoom, minZoom) : from.zoom),
      );

      // Snap immediately if already centered closely
      if (
        Math.hypot(toCx - from.cx, toCy - from.cy) < 0.04 &&
        Math.abs(toZoom - from.zoom) < 0.01
      ) {
        cameraRef.current = { cx: toCx, cy: toCy, zoom: toZoom };
        setZoomPercent(Math.round(toZoom * 100));
        drawChartRef.current();
        return;
      }

      const startTime = performance.now();
      const stepFrame = (now: number) => {
        const t = Math.min(1, (now - startTime) / PAN_DURATION_MS);
        const ease = 1 - Math.pow(1 - t, 3);

        cameraRef.current = {
          cx: from.cx + (toCx - from.cx) * ease,
          cy: from.cy + (toCy - from.cy) * ease,
          zoom: from.zoom + (toZoom - from.zoom) * ease,
        };
        drawChartRef.current();

        if (t < 1) {
          panAnimRef.current = {
            rafId: window.requestAnimationFrame(stepFrame),
            startTime,
            fromCx: from.cx,
            fromCy: from.cy,
            fromZoom: from.zoom,
            toCx,
            toCy,
            toZoom,
          };
        } else {
          panAnimRef.current = null;
          setZoomPercent(Math.round(cameraRef.current.zoom * 100));
        }
      };

      panAnimRef.current = {
        rafId: window.requestAnimationFrame(stepFrame),
        startTime,
        fromCx: from.cx,
        fromCy: from.cy,
        fromZoom: from.zoom,
        toCx,
        toCy,
        toZoom,
      };
    },
    [cancelPanAnimation],
  );

  const centerOnShip = useCallback(() => {
    panToSector(state.currentGridX, state.currentGridY, 1.05);
  }, [panToSector, state.currentGridX, state.currentGridY]);

  const centerOnHome = useCallback(() => {
    if (!state.homeBase) return;
    panToSector(state.homeBase.q, state.homeBase.r, 1.05);
  }, [panToSector, state.homeBase]);

  const adjustZoom = useCallback(
    (factor: number) => {
      cancelPanAnimation();
      cameraRef.current = clampCamera({
        ...cameraRef.current,
        zoom: cameraRef.current.zoom * factor,
      });
      setZoomPercent(Math.round(cameraRef.current.zoom * 100));
      drawChart();
    },
    [cancelPanAnimation, clampCamera, drawChart],
  );

  // Reset view centered on ship whenever modal opens or seed changes
  useEffect(() => {
    if (!isOpen) {
      cancelPanAnimation();
      return;
    }
    setSelectedCoords({ x: state.currentGridX, y: state.currentGridY });
    setSeedDraft(state.globalSeed);
    setSideTab('INSPECTOR');
    setConfirmingRelocate(false);
    setEditingStationName(false);
    const shipPlane = axialToHexPlane(state.currentGridX, state.currentGridY);
    cameraRef.current = {
      cx: shipPlane.x,
      cy: shipPlane.y,
      zoom: 1.15,
    };
    setZoomPercent(115);
    return () => cancelPanAnimation();
  }, [
    isOpen,
    state.currentGridX,
    state.currentGridY,
    state.globalSeed,
    cancelPanAnimation,
  ]);

  useEffect(() => {
    setConfirmingRelocate(false);
    setEditingStationName(false);
  }, [selectedCoords.x, selectedCoords.y]);

  // Canvas resize observer & redraw (deferred to rAF to prevent ResizeObserver loop errors)
  useEffect(() => {
    if (!isOpen) return;
    const container = viewportRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let rafId: number | null = null;

    const syncSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const pixelW = Math.round(width * dpr);
      const pixelH = Math.round(height * dpr);

      sizeRef.current = { width, height };
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      drawChartRef.current();
    };

    const scheduleSync = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        syncSize();
      });
    };

    syncSize();
    const observer = new ResizeObserver(scheduleSync);
    observer.observe(container);
    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      observer.disconnect();
    };
  }, [isOpen]);

  // Redraw whenever selection or state updates
  useEffect(() => {
    if (isOpen) drawChart();
  }, [isOpen, drawChart]);

  // Escape key to close modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (suppressEscape) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, suppressEscape, onClose]);

  // Automatically derive notable discoveries (sighted spaceborne life, exotic remnants, trinary stars, rogue worlds)
  const notableDiscoveries = useMemo<NotableDiscovery[]>(() => {
    const items: NotableDiscovery[] = [];
    for (const [key, disc] of Object.entries(state.discovery)) {
      const sector = state.sectors[key];
      if (!sector) continue;

      if (disc === 'VISITED') {
        if (sector.sightedPhenomena.length > 0) {
          for (const phenKind of sector.sightedPhenomena) {
            items.push({
              key: `${key}::phen::${phenKind}`,
              gridX: sector.gridX,
              gridY: sector.gridY,
              title: formatPhenomenonKindName(phenKind),
              category: `${sector.name} · Cosmic Phenomenon`,
              accentColor: getPhenomenonAccentColor(phenKind),
              priority: 0,
            });
          }
        }

        if (sector.sightedSpecies.length > 0) {
          for (const species of sector.sightedSpecies) {
            items.push({
              key: `${key}::bio::${species}`,
              gridX: sector.gridX,
              gridY: sector.gridY,
              title: formatBioSpeciesName(species),
              category: `${sector.name} · Spaceborne Life`,
              accentColor: getBioSpeciesAccentColor(species),
              priority: 0,
            });
          }
        }

        const primary = sector.stars[0];
        if (sector.kind === 'EXOTIC_SYSTEM' && primary) {
          if (primary.objectKind === 'BLACK_HOLE') {
            items.push({
              key,
              gridX: sector.gridX,
              gridY: sector.gridY,
              title: sector.name,
              category: 'Black Hole',
              accentColor: '#F59E0B',
              priority: 1,
            });
          } else if (primary.objectKind === 'NEUTRON_STAR') {
            items.push({
              key,
              gridX: sector.gridX,
              gridY: sector.gridY,
              title: sector.name,
              category: 'Neutron Star',
              accentColor: '#22D3EE',
              priority: 2,
            });
          } else if (primary.objectKind === 'WHITE_DWARF') {
            items.push({
              key,
              gridX: sector.gridX,
              gridY: sector.gridY,
              title: sector.name,
              category: 'White Dwarf',
              accentColor: '#BAE6FD',
              priority: 3,
            });
          }
        } else if (sector.kind === 'TRINARY_STAR') {
          items.push({
            key,
            gridX: sector.gridX,
            gridY: sector.gridY,
            title: sector.name,
            category: 'Trinary System',
            accentColor: '#FCD34D',
            priority: 5,
          });
        } else if (sector.pois.some((poi) => poi.kind === 'ROGUE_PLANET')) {
          items.push({
            key,
            gridX: sector.gridX,
            gridY: sector.gridY,
            title: sector.name,
            category: 'Rogue World',
            accentColor: '#A78BFA',
            priority: 6,
          });
        }
      } else if (disc === 'SCANNED' && sector.kind === 'EXOTIC_SYSTEM') {
        items.push({
          key,
          gridX: sector.gridX,
          gridY: sector.gridY,
          title: 'Exotic Signature',
          category: 'Scanned Signal',
          accentColor: '#FBBF24',
          priority: 4,
        });
      }
    }

    items.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      const distA = hexDistance(
        a.gridX,
        a.gridY,
        state.currentGridX,
        state.currentGridY,
      );
      const distB = hexDistance(
        b.gridX,
        b.gridY,
        state.currentGridX,
        state.currentGridY,
      );
      return distA - distB;
    });
    return items;
  }, [state.discovery, state.sectors, state.currentGridX, state.currentGridY]);

  const pinnedBookmarks = useMemo(() => {
    return Object.values(state.bookmarks).sort(
      (a, b) => b.createdAt - a.createdAt,
    );
  }, [state.bookmarks]);

  if (!isOpen) return null;

  // Pointer handlers for touch drag-to-pan, pinch-to-zoom, and tap-to-select
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    cancelPanAnimation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;

    pointersRef.current.set(e.pointerId, { x: lx, y: ly });
    const pts = Array.from(pointersRef.current.values());

    if (pts.length === 1) {
      gestureRef.current = {
        isDragging: true,
        startX: lx,
        startY: ly,
        lastMidX: lx,
        lastMidY: ly,
        lastPinchDist: 0,
        movedDistance: 0,
      };
    } else if (pts.length === 2) {
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      gestureRef.current.lastMidX = midX;
      gestureRef.current.lastMidY = midY;
      gestureRef.current.lastPinchDist = dist;
      gestureRef.current.movedDistance = 999;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;
    pointersRef.current.set(e.pointerId, { x: lx, y: ly });

    const pts = Array.from(pointersRef.current.values());
    const { width, height } = sizeRef.current;

    if (pts.length === 1 && gestureRef.current.isDragging) {
      const dx = lx - gestureRef.current.lastMidX;
      const dy = ly - gestureRef.current.lastMidY;
      gestureRef.current.lastMidX = lx;
      gestureRef.current.lastMidY = ly;
      gestureRef.current.movedDistance += Math.hypot(dx, dy);

      const hexR = BASE_HEX_RADIUS * cameraRef.current.zoom;
      cameraRef.current = clampCamera({
        ...cameraRef.current,
        cx: cameraRef.current.cx - dx / hexR,
        cy: cameraRef.current.cy - dy / hexR,
      });
      drawChart();
    } else if (pts.length >= 2) {
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);

      const oldCam = cameraRef.current;
      const oldHexR = BASE_HEX_RADIUS * oldCam.zoom;
      const scaleRatio =
        gestureRef.current.lastPinchDist > 8
          ? dist / gestureRef.current.lastPinchDist
          : 1;
      const nextZoom = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, oldCam.zoom * scaleRatio),
      );
      const nextHexR = BASE_HEX_RADIUS * nextZoom;

      const planeAtMidX =
        oldCam.cx + (gestureRef.current.lastMidX - width * 0.5) / oldHexR;
      const planeAtMidY =
        oldCam.cy + (gestureRef.current.lastMidY - height * 0.5) / oldHexR;

      cameraRef.current = clampCamera({
        cx: planeAtMidX - (midX - width * 0.5) / nextHexR,
        cy: planeAtMidY - (midY - height * 0.5) / nextHexR,
        zoom: nextZoom,
      });

      gestureRef.current.lastMidX = midX;
      gestureRef.current.lastMidY = midY;
      gestureRef.current.lastPinchDist = dist;
      setZoomPercent(Math.round(cameraRef.current.zoom * 100));
      drawChart();
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;

    const wasTap =
      pointersRef.current.size === 1 && gestureRef.current.movedDistance < 8;

    pointersRef.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (wasTap && e.type === 'pointerup') {
      const { width, height } = sizeRef.current;
      const { cx, cy, zoom } = cameraRef.current;
      const hexR = BASE_HEX_RADIUS * zoom;
      const planeX = cx + (lx - width * 0.5) / hexR;
      const planeY = cy + (ly - height * 0.5) / hexR;
      const { q, r } = hexPlaneToAxial(planeX, planeY);
      setSelectedCoords({ x: q, y: r });
      setSideTab('INSPECTOR');
    }

    const remaining = Array.from(pointersRef.current.values());
    if (remaining.length === 1) {
      gestureRef.current.lastMidX = remaining[0].x;
      gestureRef.current.lastMidY = remaining[0].y;
    } else if (remaining.length === 0) {
      gestureRef.current.isDragging = false;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    cancelPanAnimation();
    const rect = e.currentTarget.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;
    const { width, height } = sizeRef.current;

    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    const oldCam = cameraRef.current;
    const oldHexR = BASE_HEX_RADIUS * oldCam.zoom;
    const nextZoom = Math.max(
      MIN_ZOOM,
      Math.min(MAX_ZOOM, oldCam.zoom * factor),
    );
    const nextHexR = BASE_HEX_RADIUS * nextZoom;

    const planeX = oldCam.cx + (lx - width * 0.5) / oldHexR;
    const planeY = oldCam.cy + (ly - height * 0.5) / oldHexR;

    cameraRef.current = clampCamera({
      cx: planeX - (lx - width * 0.5) / nextHexR,
      cy: planeY - (ly - height * 0.5) / nextHexR,
      zoom: nextZoom,
    });
    setZoomPercent(Math.round(cameraRef.current.zoom * 100));
    drawChart();
  };

  let visitedCount = 0;
  let scannedCount = 0;
  for (const val of Object.values(state.discovery)) {
    if (val === 'VISITED') visitedCount++;
    else if (val === 'SCANNED') scannedCount++;
  }

  const selKey = sectorKey(selectedCoords.x, selectedCoords.y);
  const selectedDiscovery = getDiscoveryState(
    state.discovery,
    selectedCoords.x,
    selectedCoords.y,
  );
  const selectedSector = state.sectors[selKey];
  const isSelectedCurrent =
    selectedCoords.x === state.currentGridX &&
    selectedCoords.y === state.currentGridY;
  const isSelectedHome =
    state.homeBase !== null &&
    state.homeBase.q === selectedCoords.x &&
    state.homeBase.r === selectedCoords.y;
  const isSelectedBookmarked = Boolean(state.bookmarks[selKey]);
  const canBookmarkSelected =
    selectedDiscovery === 'VISITED' || selectedDiscovery === 'SCANNED';

  const totalBookmarkEntries = pinnedBookmarks.length + notableDiscoveries.length;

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
      aria-label="Infinite Galactic Star Chart"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#03060E]/90 p-2.5 sm:p-5 overflow-hidden"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl rounded-xl border border-slate-800 bg-[#080F1D] text-slate-100 shadow-2xl overflow-hidden flex flex-col h-[92dvh] max-h-[820px]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5 border-b border-slate-800/90 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-semibold tracking-tight text-slate-50 truncate">
              Galactic Star Chart
            </h2>
            <p className="font-mono text-[11px] sm:text-xs text-slate-400 tabular-nums mt-0.5 truncate">
              Ship ({state.currentGridX}, {state.currentGridY}) · {visitedCount}{' '}
              charted · {scannedCount} scanned · Infinite expanse
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close star chart"
            className="w-10 h-10 rounded-lg border border-slate-800 bg-[#0D172B] hover:bg-[#152440] flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main layout: Unrestricted Pan/Zoom Canvas + Inspector / Bookmarks Sidebar */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_312px] overflow-hidden">
          {/* Interactive Pan & Zoom Unbounded Canvas Area */}
          <div className="relative flex flex-col min-h-[250px] lg:min-h-0 border-b lg:border-b-0 lg:border-r border-slate-800/80 bg-[#04070F]">
            <div
              ref={viewportRef}
              className="relative flex-1 min-h-0 w-full overflow-hidden"
            >
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUpOrCancel}
                onPointerCancel={handlePointerUpOrCancel}
                onWheel={handleWheel}
                className="absolute inset-0 block w-full h-full touch-none cursor-grab active:cursor-grabbing"
              />

              {/* Quick Bookmarks Toggle (bottom-left of chart viewport) */}
              <div className="absolute bottom-3 left-3">
                <button
                  type="button"
                  onClick={() =>
                    setSideTab((prev) =>
                      prev === 'BOOKMARKS' ? 'INSPECTOR' : 'BOOKMARKS',
                    )
                  }
                  className={`h-10 px-3 rounded-lg border text-xs font-display font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    sideTab === 'BOOKMARKS'
                      ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                      : 'border-slate-700/90 bg-[#0A1326]/92 hover:bg-[#132240] text-slate-200'
                  }`}
                >
                  <Bookmark
                    className={`w-3.5 h-3.5 shrink-0 ${
                      sideTab === 'BOOKMARKS'
                        ? 'text-amber-300 fill-amber-300/30'
                        : 'text-amber-400/85'
                    }`}
                  />
                  <span>Bookmarks</span>
                  {totalBookmarkEntries > 0 && (
                    <span className="font-mono text-[10px] text-slate-300/90 tabular-nums">
                      ({totalBookmarkEntries})
                    </span>
                  )}
                </button>
              </div>

              {/* Floating Pan/Zoom Controls (bottom-right of chart viewport) */}
              <div className="absolute bottom-3 right-3 flex items-center gap-1.5">
                {state.homeBase && (
                  <button
                    type="button"
                    onClick={centerOnHome}
                    aria-label="Center chart on Home System"
                    className="h-10 px-3 rounded-lg border border-amber-500/50 bg-[#171208]/92 hover:bg-[#241B0B] text-xs font-display font-medium text-amber-200 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Home className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="hidden sm:inline">Center on Home</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={centerOnShip}
                  aria-label="Center chart on ship"
                  className="h-10 px-3 rounded-lg border border-slate-700/90 bg-[#0A1326]/92 hover:bg-[#132240] text-xs font-display font-medium text-sky-200 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Crosshair className="w-4 h-4 text-sky-300 shrink-0" />
                  <span className="hidden xs:inline">Center on Ship</span>
                </button>
                <div className="flex items-center rounded-lg border border-slate-700/90 bg-[#0A1326]/92 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => adjustZoom(0.78)}
                    aria-label="Zoom out"
                    className="w-10 h-10 hover:bg-[#132240] text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="px-2 font-mono text-[11px] text-slate-400 tabular-nums border-x border-slate-800 select-none">
                    {zoomPercent}%
                  </span>
                  <button
                    type="button"
                    onClick={() => adjustZoom(1.28)}
                    aria-label="Zoom in"
                    className="w-10 h-10 hover:bg-[#132240] text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Clean unboxed legend bar */}
            <div className="px-3.5 py-2 border-t border-slate-800/80 bg-[#060C18] flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono text-slate-400 shrink-0">
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-sky-400 inline-block" />
                  Ship
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Home className="w-3 h-3 text-amber-400" />
                  Home
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#101D36] border border-slate-600 inline-block" />
                  Visited
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#091224] border border-slate-700 inline-block" />
                  Scanned
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-400/85 inline-block" />
                  Pinned
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-sky-400/30 border border-sky-400/50 inline-block" />
                  Nebula
                </span>
              </div>
              <span className="text-slate-500 hidden sm:inline">
                Drag to pan · Pinch or scroll to zoom
              </span>
            </div>
          </div>

          {/* Right / Bottom Panel: Tabbed Inspector & Bookmarks + Seed Controls */}
          <div className="flex flex-col min-h-0 bg-[#080F1D]">
            {/* Compact Tab Bar */}
            <div className="grid grid-cols-2 border-b border-slate-800/80 shrink-0">
              <button
                type="button"
                onClick={() => setSideTab('INSPECTOR')}
                className={`py-2.5 px-3 font-display text-xs font-medium transition-colors cursor-pointer border-b-2 ${
                  sideTab === 'INSPECTOR'
                    ? 'border-sky-400 text-sky-200 bg-[#0C172B]/60'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                Sector Info
              </button>
              <button
                type="button"
                onClick={() => setSideTab('BOOKMARKS')}
                className={`py-2.5 px-3 font-display text-xs font-medium transition-colors cursor-pointer border-b-2 flex items-center justify-center gap-1.5 ${
                  sideTab === 'BOOKMARKS'
                    ? 'border-amber-400 text-amber-200 bg-[#141724]/70'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5 shrink-0" />
                <span>Bookmarks</span>
                {totalBookmarkEntries > 0 && (
                  <span className="font-mono text-[10px] opacity-80 tabular-nums">
                    ({totalBookmarkEntries})
                  </span>
                )}
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 flex flex-col justify-between gap-5">
              {sideTab === 'INSPECTOR' ? (
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-mono text-xs text-sky-400 tabular-nums truncate">
                      Sector ({selectedCoords.x}, {selectedCoords.y})
                      {isSelectedCurrent ? ' · Current' : ''}
                    </div>

                    {canBookmarkSelected && (
                      <button
                        type="button"
                        onClick={() =>
                          onToggleBookmark(selectedCoords.x, selectedCoords.y)
                        }
                        aria-label={
                          isSelectedBookmarked
                            ? 'Remove sector bookmark'
                            : 'Bookmark sector'
                        }
                        className={`h-7 px-2.5 rounded-md border font-mono text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                          isSelectedBookmarked
                            ? 'border-amber-400/70 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                            : 'border-slate-700/90 bg-[#0D172B] hover:bg-[#152440] text-slate-300'
                        }`}
                      >
                        <Bookmark
                          className={`w-3.5 h-3.5 ${
                            isSelectedBookmarked
                              ? 'text-amber-300 fill-amber-300'
                              : 'text-slate-400'
                          }`}
                        />
                        {isSelectedBookmarked ? 'Pinned' : 'Pin'}
                      </button>
                    )}
                  </div>

                  {selectedDiscovery === 'VISITED' && selectedSector ? (
                    <div className="mt-2 space-y-4">
                      <div>
                        <h3 className="font-display text-lg font-semibold text-slate-50">
                          {selectedSector.name}
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {formatSectorKindLabel(selectedSector)} ·{' '}
                          {formatRegionLabel(selectedSector.regionKind)}
                        </p>
                      </div>

                      {/* Home Base / Frontier Outpost Assignment */}
                      {isSelectedHome && state.homeBase ? (
                        <div className="rounded-lg border border-amber-500/45 bg-amber-950/20 px-3 py-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-amber-300 uppercase tracking-wider">
                              <Home className="w-3.5 h-3.5 text-amber-400" />
                              Home System
                            </span>
                            {!editingStationName && (
                              <button
                                type="button"
                                onClick={() => {
                                  setStationNameDraft(state.homeBase?.stationName ?? '');
                                  setEditingStationName(true);
                                }}
                                className="font-mono text-[10.5px] text-slate-400 hover:text-amber-200 flex items-center gap-1 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                Rename
                              </button>
                            )}
                          </div>

                          {editingStationName ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                onRenameHomeBase(stationNameDraft);
                                setEditingStationName(false);
                              }}
                              className="flex items-center gap-1.5"
                            >
                              <input
                                type="text"
                                value={stationNameDraft}
                                onChange={(e) => setStationNameDraft(e.target.value)}
                                maxLength={28}
                                aria-label="Outpost name"
                                className="flex-1 min-w-0 h-8 px-2 rounded-md border border-slate-700 bg-[#050811] font-mono text-xs text-slate-100 focus:outline-none focus:border-amber-400"
                              />
                              <button
                                type="submit"
                                aria-label="Save outpost name"
                                className="h-8 px-2 rounded-md bg-amber-400 hover:bg-amber-300 text-[#050811] flex items-center justify-center cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingStationName(false)}
                                className="h-8 px-2 rounded-md border border-slate-700 text-slate-400 hover:text-slate-200 flex items-center justify-center cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </form>
                          ) : (
                            <div>
                              <div className="font-display text-sm font-semibold text-amber-200 truncate">
                                {state.homeBase.stationName}
                              </div>
                              {selectedSector.planets[state.homeBase.planetIndex] && (
                                <div className="font-mono text-[10.5px] text-slate-400 mt-0.5">
                                  Orbiting{' '}
                                  {
                                    selectedSector.planets[
                                      state.homeBase.planetIndex
                                    ].name
                                  }
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ) : selectedSector.planets.length > 0 ? (
                        confirmingRelocate && state.homeBase ? (
                          <div className="rounded-lg border border-amber-500/45 bg-amber-950/20 px-3 py-2.5 space-y-2">
                            <p className="text-xs text-amber-200 leading-snug">
                              Relocate{' '}
                              <span className="font-semibold">
                                {state.homeBase.stationName}
                              </span>{' '}
                              from ({state.homeBase.q}, {state.homeBase.r}) to{' '}
                              {selectedSector.name}?
                            </p>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  onSetHomeBase(
                                    selectedSector.gridX,
                                    selectedSector.gridY,
                                  );
                                  setConfirmingRelocate(false);
                                }}
                                className="flex-1 h-8 px-2.5 rounded-md bg-amber-400 hover:bg-amber-300 text-[#050811] font-display text-xs font-semibold cursor-pointer whitespace-nowrap"
                              >
                                Confirm Relocate
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmingRelocate(false)}
                                className="h-8 px-2.5 rounded-md border border-slate-700 bg-[#0D172B] text-xs text-slate-300 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (state.homeBase) {
                                setConfirmingRelocate(true);
                              } else {
                                onSetHomeBase(
                                  selectedSector.gridX,
                                  selectedSector.gridY,
                                );
                              }
                            }}
                            className="w-full h-9 px-3 rounded-lg border border-amber-500/40 bg-amber-950/20 hover:bg-amber-950/40 text-amber-200 font-display text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Home className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            Set as Home System
                          </button>
                        )
                      ) : null}

                      {/* Key astronomical metrics */}
                      <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-800/80">
                        {selectedSector.kind === 'DEEP_SPACE' ? (
                          <>
                            <div>
                              <div className="text-[11px] text-slate-500">
                                Natural POIs
                              </div>
                              <div className="font-mono text-sm text-slate-100 tabular-nums mt-0.5">
                                {selectedSector.pois.length}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] text-slate-500">
                                Nebula Gas
                              </div>
                              <div className="font-mono text-sm text-slate-100 mt-0.5">
                                {selectedSector.nebula.isNebula
                                  ? 'Active'
                                  : 'Clear'}
                              </div>
                            </div>
                          </>
                        ) : (
                          <>
                            <div>
                              <div className="text-[11px] text-slate-500">
                                Primary
                              </div>
                              <div className="font-mono text-sm text-slate-100 mt-0.5 truncate">
                                {selectedSector.stars
                                  .map((s) => formatStarClassification(s))
                                  .join(' / ')}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] text-slate-500">
                                Planets
                              </div>
                              <div className="font-mono text-sm text-slate-100 tabular-nums mt-0.5">
                                {selectedSector.planets.length}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] text-slate-500">
                                Moons
                              </div>
                              <div className="font-mono text-sm text-slate-100 tabular-nums mt-0.5">
                                {selectedSector.planets.reduce(
                                  (sum, p) => sum + p.moons.length,
                                  0,
                                )}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] text-slate-500">
                                Asteroid Belts
                              </div>
                              <div className="font-mono text-sm text-slate-100 tabular-nums mt-0.5">
                                {selectedSector.asteroidBelts.length}
                              </div>
                            </div>
                          </>
                        )}
                      </div>

                      {/* Clean unboxed natural metadata tags */}
                      <div className="pt-3 border-t border-slate-800/80">
                        <div className="text-[11px] text-slate-500 mb-1">
                          Astronomical Tags
                        </div>
                        <div className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                          {selectedSector.tags
                            .map((tag) => formatTagLabel(tag))
                            .join(' · ')}
                        </div>
                      </div>

                      {selectedSector.sightedPhenomena.length > 0 && (
                        <div className="pt-3 border-t border-slate-800/80">
                          <div className="text-[11px] text-slate-500 mb-1.5">
                            Sighted Cosmic Phenomena
                          </div>
                          <ul className="space-y-1.5">
                            {selectedSector.sightedPhenomena.map((kind) => (
                              <li
                                key={kind}
                                className="flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="inline-flex items-center gap-1.5 font-display font-medium text-slate-100">
                                  <span
                                    className="w-2 h-2 rounded-xs rotate-45 shrink-0"
                                    style={{
                                      backgroundColor:
                                        getPhenomenonAccentColor(kind),
                                    }}
                                  />
                                  {formatPhenomenonKindName(kind)}
                                </span>
                                <span className="font-mono text-[10px] text-slate-400 truncate">
                                  {formatPhenomenonSubtitle(kind)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {selectedSector.sightedSpecies.length > 0 && (
                        <div className="pt-3 border-t border-slate-800/80">
                          <div className="text-[11px] text-slate-500 mb-1.5">
                            Sighted Spaceborne Life
                          </div>
                          <ul className="space-y-1.5">
                            {selectedSector.sightedSpecies.map((species) => (
                              <li
                                key={species}
                                className="flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="inline-flex items-center gap-1.5 font-display font-medium text-slate-100">
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{
                                      backgroundColor:
                                        getBioSpeciesAccentColor(species),
                                    }}
                                  />
                                  {formatBioSpeciesName(species)}
                                </span>
                                <span className="font-mono text-[10px] text-slate-400 truncate">
                                  {formatBioSpeciesHabitat(species)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {selectedSector.pois.length > 0 && (
                        <div className="pt-3 border-t border-slate-800/80">
                          <div className="text-[11px] text-slate-500 mb-1.5">
                            Deep-Space Phenomena
                          </div>
                          <ul className="space-y-1 font-mono text-xs text-slate-300">
                            {selectedSector.pois.map((poi) => (
                              <li key={poi.id}>{poi.name}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  ) : selectedDiscovery === 'SCANNED' && selectedSector ? (
                    <div className="mt-2 space-y-2.5">
                      <h3 className="font-display text-base font-semibold text-slate-200">
                        {selectedSector.kind === 'EXOTIC_SYSTEM'
                          ? 'Exotic Gravitational Signature'
                          : selectedSector.stars.length > 0
                            ? 'Stellar Signature Detected'
                            : selectedSector.nebula.isNebula
                              ? 'Nebula Gas Cloud'
                              : 'Empty Deep Space'}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                        {selectedSector.kind === 'EXOTIC_SYSTEM'
                          ? 'Long-range sensors register an intense compact-object anomaly. Enter sector to chart its remnant class.'
                          : selectedSector.stars.length > 0
                            ? 'Long-range sensors register stellar radiation in this sector. Enter to chart spectral class and planetary orbits.'
                            : 'No stellar mass detected on long-range scan. Enter to sweep for rogue worlds, comets, or nebula pockets.'}
                      </p>
                      {selectedSector.nebula.isNebula && (
                        <div className="text-xs text-slate-300 pt-1 flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                            style={{
                              backgroundColor: selectedSector.nebula.tintHex,
                            }}
                          />
                          <span>Nebula gas concentration detected</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="mt-2 space-y-2">
                      <h3 className="font-display text-base font-semibold text-slate-400">
                        Unexplored Space
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                        Beyond sensor range. Warp into an orthogonally adjacent
                        sector to scan this coordinate.
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-5">
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Tap any bookmark or notable discovery to smoothly pan and
                    center the Star Chart onto its coordinates.
                  </p>

                  {/* Home System Quick Jump */}
                  {state.homeBase && (
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono text-amber-300/95 uppercase tracking-wider mb-2">
                        <span className="flex items-center gap-1.5">
                          <Home className="w-3 h-3" />
                          Home Base
                        </span>
                        <span className="tabular-nums">
                          ({state.homeBase.q}, {state.homeBase.r})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={centerOnHome}
                        className="w-full text-left px-3 py-2.5 rounded-lg border border-amber-500/45 bg-amber-950/25 hover:bg-amber-950/45 transition-colors cursor-pointer"
                      >
                        <div className="font-display text-xs font-semibold text-amber-200 truncate">
                          {state.homeBase.stationName}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 mt-0.5 truncate">
                          {state.sectors[
                            sectorKey(state.homeBase.q, state.homeBase.r)
                          ]?.name ?? `Sector (${state.homeBase.q}, ${state.homeBase.r})`}
                        </div>
                      </button>
                    </div>
                  )}

                  {/* User Pinned Sectors */}
                  <div>
                    <div className="flex items-center justify-between text-[11px] font-mono text-amber-300/90 uppercase tracking-wider mb-2">
                      <span className="flex items-center gap-1.5">
                        <Bookmark className="w-3 h-3" />
                        Pinned Sectors
                      </span>
                      <span className="tabular-nums">
                        {pinnedBookmarks.length}
                      </span>
                    </div>

                    {pinnedBookmarks.length === 0 ? (
                      <div className="rounded-lg border border-slate-800/80 bg-[#050A14]/70 px-3 py-2.5 text-xs text-slate-500">
                        Select any visited or scanned sector and tap{' '}
                        <span className="text-slate-300 font-mono">Pin</span> to
                        save it here.
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {pinnedBookmarks.map((bm) => {
                          const sector = state.sectors[bm.sectorKey];
                          const disc = getDiscoveryState(
                            state.discovery,
                            bm.gridX,
                            bm.gridY,
                          );
                          const displayName =
                            disc === 'VISITED' && sector
                              ? sector.name
                              : bm.label;
                          const isSelected =
                            selectedCoords.x === bm.gridX &&
                            selectedCoords.y === bm.gridY;

                          return (
                            <div
                              key={bm.sectorKey}
                              className={`flex items-center gap-1.5 rounded-lg border transition-colors ${
                                isSelected
                                  ? 'border-sky-400/60 bg-sky-950/35'
                                  : 'border-slate-800/70 bg-[#0B1427]/70 hover:bg-[#11203D]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  panToSector(bm.gridX, bm.gridY, 1.05)
                                }
                                className="flex-1 min-w-0 text-left px-2.5 py-2 cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-display text-xs font-medium text-slate-100 truncate">
                                    {displayName}
                                  </span>
                                  <span className="font-mono text-[10px] text-sky-300 tabular-nums shrink-0">
                                    ({bm.gridX}, {bm.gridY})
                                  </span>
                                </div>
                                <div className="font-mono text-[10px] text-slate-400 mt-0.5 truncate">
                                  {disc === 'VISITED' && sector
                                    ? formatSectorKindLabel(sector)
                                    : 'Scanned sector'}
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onToggleBookmark(bm.gridX, bm.gridY)
                                }
                                aria-label={`Unpin ${displayName}`}
                                className="w-8 h-8 mr-1 rounded-md hover:bg-slate-800/90 text-slate-500 hover:text-amber-300 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Automatic Notable Discoveries */}
                  <div className="pt-3 border-t border-slate-800/80">
                    <div className="flex items-center justify-between text-[11px] font-mono text-sky-300/90 uppercase tracking-wider mb-2">
                      <span className="flex items-center gap-1.5">
                        <Sparkles className="w-3 h-3" />
                        Notable Discoveries
                      </span>
                      <span className="tabular-nums">
                        {notableDiscoveries.length}
                      </span>
                    </div>

                    {notableDiscoveries.length === 0 ? (
                      <div className="rounded-lg border border-slate-800/80 bg-[#050A14]/70 px-3 py-2.5 text-xs text-slate-500">
                        Sighted cosmic phenomena, spaceborne lifeforms, black
                        holes, neutron stars, white dwarfs, trinary systems, and
                        exotic signals appear here automatically as you explore.
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {notableDiscoveries.map((item) => {
                          const isSelected =
                            selectedCoords.x === item.gridX &&
                            selectedCoords.y === item.gridY;
                          const isPinned = Boolean(
                            state.bookmarks[sectorKey(item.gridX, item.gridY)],
                          );

                          return (
                            <button
                              key={item.key}
                              type="button"
                              onClick={() =>
                                panToSector(item.gridX, item.gridY, 1.05)
                              }
                              className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                                isSelected
                                  ? 'border-sky-400/60 bg-sky-950/35'
                                  : 'border-slate-800/70 bg-[#0B1427]/60 hover:bg-[#11203D]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{
                                      backgroundColor: item.accentColor,
                                    }}
                                  />
                                  <span className="font-display text-xs font-medium text-slate-100 truncate">
                                    {item.title}
                                  </span>
                                </div>
                                <span className="font-mono text-[10px] text-sky-300 tabular-nums shrink-0">
                                  ({item.gridX}, {item.gridY})
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 mt-0.5 pl-4 font-mono text-[10px] text-slate-400">
                                <span>{item.category}</span>
                                {isPinned && (
                                  <span className="text-amber-300/90">
                                    Pinned
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Universe Seed & Reset Controls */}
              <div className="pt-4 border-t border-slate-800/80 space-y-3 shrink-0">
                <form onSubmit={handleSeedSubmit} className="space-y-2">
                  <label
                    htmlFor="galaxy-seed-input"
                    className="block text-xs text-slate-400"
                  >
                    Galaxy Seed
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="galaxy-seed-input"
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
    </div>
  );
};
