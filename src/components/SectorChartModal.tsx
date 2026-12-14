import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Crosshair, Minus, Plus, RefreshCw, X } from 'lucide-react';
import { UniverseState } from '../types/universe';
import { getDiscoveryState } from '../simulation/engine';
import {
  formatRegionLabel,
  formatSectorKindLabel,
  formatStarClassification,
  formatTagLabel,
  sectorKey,
} from '../simulation/worldGen';

export interface SectorChartModalProps {
  isOpen: boolean;
  state: UniverseState;
  onClose: () => void;
  onGenerateNewSeed: () => void;
  onApplyCustomSeed: (seed: string) => void;
}

const BASE_CELL_SIZE = 34;
const MIN_ZOOM = 0.45;
const MAX_ZOOM = 2.6;

interface CameraState {
  /** World-grid coordinate at the center of the chart canvas (in cell units 0..32). */
  cx: number;
  cy: number;
  zoom: number;
}

export const SectorChartModal: React.FC<SectorChartModalProps> = ({
  isOpen,
  state,
  onClose,
  onGenerateNewSeed,
  onApplyCustomSeed,
}) => {
  const [selectedCoords, setSelectedCoords] = useState<{
    x: number;
    y: number;
  }>({ x: state.currentGridX, y: state.currentGridY });
  const [seedDraft, setSeedDraft] = useState<string>(state.globalSeed);
  const [zoomPercent, setZoomPercent] = useState<number>(115);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({
    width: 480,
    height: 360,
  });

  const cameraRef = useRef<CameraState>({
    cx: state.currentGridX + 0.5,
    cy: state.currentGridY + 0.5,
    zoom: 1.15,
  });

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

  const clampCamera = useCallback(
    (cam: CameraState): CameraState => {
      const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cam.zoom));
      const cx = Math.max(0, Math.min(state.gridSize, cam.cx));
      const cy = Math.max(0, Math.min(state.gridSize, cam.cy));
      return { cx, cy, zoom };
    },
    [state.gridSize],
  );

  const drawChart = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = sizeRef.current;
    const { cx, cy, zoom } = cameraRef.current;
    const cellPx = BASE_CELL_SIZE * zoom;
    const gridSize = state.gridSize;

    // Clear dark chart background
    ctx.fillStyle = '#04070F';
    ctx.fillRect(0, 0, width, height);

    const originX = width * 0.5 - cx * cellPx;
    const originY = height * 0.5 - cy * cellPx;

    // Visible cell range for fast mobile culling
    const startCol = Math.max(0, Math.floor(-originX / cellPx));
    const endCol = Math.min(gridSize - 1, Math.ceil((width - originX) / cellPx));
    const startRow = Math.max(0, Math.floor(-originY / cellPx));
    const endRow = Math.min(gridSize - 1, Math.ceil((height - originY) / cellPx));

    // Outer galactic boundary frame
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(
      originX,
      originY,
      gridSize * cellPx,
      gridSize * cellPx,
    );

    const gap = Math.max(1, Math.min(2.5, cellPx * 0.06));

    for (let y = startRow; y <= endRow; y++) {
      for (let x = startCol; x <= endCol; x++) {
        const px = originX + x * cellPx;
        const py = originY + y * cellPx;
        const innerX = px + gap * 0.5;
        const innerY = py + gap * 0.5;
        const innerS = Math.max(2, cellPx - gap);

        const disc = getDiscoveryState(state.discovery, x, y);
        const sector = state.sectors[sectorKey(x, y)];
        const isCurrent = x === state.currentGridX && y === state.currentGridY;
        const isSelected = x === selectedCoords.x && y === selectedCoords.y;

        // Cell fill based on strict fog of war
        if (disc === 'VISITED') {
          ctx.fillStyle = '#101D36';
        } else if (disc === 'SCANNED') {
          ctx.fillStyle = '#091224';
        } else {
          ctx.fillStyle = '#050811';
        }
        ctx.fillRect(innerX, innerY, innerS, innerS);

        // Subtle colored nebula tinting on scanned/visited nebula sectors only
        if (
          (disc === 'VISITED' || disc === 'SCANNED') &&
          sector &&
          sector.nebula.isNebula
        ) {
          const tintAlpha =
            disc === 'VISITED'
              ? 0.16 + sector.nebula.intensity * 0.16
              : 0.1 + sector.nebula.intensity * 0.1;
          ctx.fillStyle = `rgba(${sector.nebula.rgb}, ${tintAlpha.toFixed(3)})`;
          ctx.fillRect(innerX, innerY, innerS, innerS);
        }

        // Cell hairline border
        ctx.strokeStyle = isSelected
          ? '#38BDF8'
          : disc === 'VISITED'
            ? 'rgba(71, 85, 105, 0.65)'
            : disc === 'SCANNED'
              ? 'rgba(51, 65, 85, 0.5)'
              : 'rgba(15, 23, 42, 0.72)';
        ctx.lineWidth = isSelected ? 2 : 1;
        ctx.strokeRect(innerX, innerY, innerS, innerS);

        const midX = px + cellPx * 0.5;
        const midY = py + cellPx * 0.5;

        // Draw sector contents strictly according to fog of war
        if (disc === 'SCANNED' && sector && sector.stars.length > 0) {
          // Faint sensor ping icon if stellar/exotic signature is present
          const pingR = Math.max(3, cellPx * 0.22);
          ctx.save();
          ctx.strokeStyle =
            sector.kind === 'EXOTIC_SYSTEM'
              ? 'rgba(245, 158, 11, 0.55)'
              : 'rgba(56, 189, 248, 0.5)';
          ctx.lineWidth = 1.1;
          ctx.setLineDash([2.5, 2.5]);
          ctx.beginPath();
          ctx.arc(midX, midY, pingR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle =
            sector.kind === 'EXOTIC_SYSTEM'
              ? 'rgba(245, 158, 11, 0.7)'
              : 'rgba(56, 189, 248, 0.65)';
          ctx.beginPath();
          ctx.arc(midX, midY, Math.max(1.5, cellPx * 0.065), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (disc === 'VISITED' && sector) {
          const iconY = cellPx >= 32 ? midY - cellPx * 0.08 : midY;
          const primary = sector.stars[0];

          if (sector.kind === 'SINGLE_STAR' && primary) {
            const r = Math.max(2.6, cellPx * 0.14);
            ctx.fillStyle = primary.glowColor;
            ctx.beginPath();
            ctx.arc(midX, iconY, r * 1.9, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = primary.color;
            ctx.beginPath();
            ctx.arc(midX, iconY, r, 0, Math.PI * 2);
            ctx.fill();
          } else if (sector.kind === 'BINARY_STAR') {
            const r = Math.max(2.1, cellPx * 0.11);
            ctx.fillStyle = sector.stars[0]?.color ?? '#FCD34D';
            ctx.beginPath();
            ctx.arc(midX - r * 1.1, iconY - r * 0.25, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = sector.stars[1]?.color ?? '#93C5FD';
            ctx.beginPath();
            ctx.arc(midX + r * 1.1, iconY + r * 0.35, r * 0.82, 0, Math.PI * 2);
            ctx.fill();
          } else if (sector.kind === 'TRINARY_STAR') {
            const r = Math.max(1.9, cellPx * 0.095);
            ctx.fillStyle = sector.stars[0]?.color ?? '#FCD34D';
            ctx.beginPath();
            ctx.arc(midX, iconY - r * 1.2, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = sector.stars[1]?.color ?? '#93C5FD';
            ctx.beginPath();
            ctx.arc(midX - r * 1.15, iconY + r * 0.9, r * 0.85, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = sector.stars[2]?.color ?? '#FB923C';
            ctx.beginPath();
            ctx.arc(midX + r * 1.15, iconY + r * 0.9, r * 0.85, 0, Math.PI * 2);
            ctx.fill();
          } else if (sector.kind === 'EXOTIC_SYSTEM' && primary) {
            const r = Math.max(2.8, cellPx * 0.14);
            if (primary.objectKind === 'BLACK_HOLE') {
              ctx.strokeStyle = '#F59E0B';
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.ellipse(midX, iconY, r * 1.9, r * 0.72, -0.35, 0, Math.PI * 2);
              ctx.stroke();
              ctx.fillStyle = '#02040A';
              ctx.beginPath();
              ctx.arc(midX, iconY, r * 0.95, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = '#FEF3C7';
              ctx.lineWidth = 1;
              ctx.stroke();
            } else if (primary.objectKind === 'NEUTRON_STAR') {
              ctx.strokeStyle = 'rgba(103, 232, 249, 0.85)';
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.moveTo(midX - r * 2.1, iconY - r * 1.2);
              ctx.lineTo(midX + r * 2.1, iconY + r * 1.2);
              ctx.stroke();
              ctx.fillStyle = '#ECFEFF';
              ctx.beginPath();
              ctx.arc(midX, iconY, r * 0.75, 0, Math.PI * 2);
              ctx.fill();
            } else {
              // White Dwarf
              ctx.strokeStyle = 'rgba(186, 230, 253, 0.75)';
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.moveTo(midX - r * 1.6, iconY);
              ctx.lineTo(midX + r * 1.6, iconY);
              ctx.moveTo(midX, iconY - r * 1.6);
              ctx.lineTo(midX, iconY + r * 1.6);
              ctx.stroke();
              ctx.fillStyle = '#FFFFFF';
              ctx.beginPath();
              ctx.arc(midX, iconY, r * 0.7, 0, Math.PI * 2);
              ctx.fill();
            }
          } else if (sector.pois.length > 0) {
            // Natural Deep-Space POI marker (subtle open diamond)
            const r = Math.max(2.5, cellPx * 0.13);
            ctx.strokeStyle = sector.pois[0].color;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(midX, iconY - r);
            ctx.lineTo(midX + r, iconY);
            ctx.lineTo(midX, iconY + r);
            ctx.lineTo(midX - r, iconY);
            ctx.closePath();
            ctx.stroke();
          }

          // Compact planet/POI count when cells are large enough
          if (cellPx >= 32) {
            ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
            ctx.font = `500 ${Math.min(10, Math.max(8, cellPx * 0.23))}px "IBM Plex Mono", monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            const label =
              sector.kind === 'DEEP_SPACE'
                ? sector.pois.length > 0
                  ? `${sector.pois.length} poi`
                  : ''
                : `${sector.planets.length}p`;
            if (label) {
              ctx.fillText(label, midX, innerY + innerS - 2.5);
            }
          }
        }

        // Player ship current sector beacon
        if (isCurrent) {
          const badge = Math.max(4, Math.min(7, cellPx * 0.18));
          ctx.fillStyle = '#38BDF8';
          ctx.fillRect(innerX + innerS - badge - 2, innerY + 2, badge, badge);
        }
      }
    }

    // Coordinate ruler labels along top and left canvas edges
    const step = cellPx < 22 ? 4 : cellPx < 36 ? 2 : 1;
    ctx.font = '500 9.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';

    // Top X ticks
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let x = startCol; x <= endCol; x++) {
      if (x % step !== 0 && x !== state.currentGridX) continue;
      const sx = originX + (x + 0.5) * cellPx;
      if (sx < 22 || sx > width - 10) continue;
      ctx.fillStyle =
        x === state.currentGridX
          ? 'rgba(56, 189, 248, 0.95)'
          : 'rgba(148, 163, 184, 0.6)';
      ctx.fillText(String(x), sx, 5);
    }

    // Left Y ticks
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let y = startRow; y <= endRow; y++) {
      if (y % step !== 0 && y !== state.currentGridY) continue;
      const sy = originY + (y + 0.5) * cellPx;
      if (sy < 20 || sy > height - 10) continue;
      ctx.fillStyle =
        y === state.currentGridY
          ? 'rgba(56, 189, 248, 0.95)'
          : 'rgba(148, 163, 184, 0.6)';
      ctx.fillText(String(y), 5, sy);
    }
  }, [selectedCoords, state]);

  const centerOnShip = useCallback(() => {
    cameraRef.current = clampCamera({
      cx: state.currentGridX + 0.5,
      cy: state.currentGridY + 0.5,
      zoom: Math.max(cameraRef.current.zoom, 1.05),
    });
    setZoomPercent(Math.round(cameraRef.current.zoom * 100));
    setSelectedCoords({ x: state.currentGridX, y: state.currentGridY });
    drawChart();
  }, [clampCamera, drawChart, state.currentGridX, state.currentGridY]);

  const adjustZoom = useCallback(
    (factor: number) => {
      cameraRef.current = clampCamera({
        ...cameraRef.current,
        zoom: cameraRef.current.zoom * factor,
      });
      setZoomPercent(Math.round(cameraRef.current.zoom * 100));
      drawChart();
    },
    [clampCamera, drawChart],
  );

  // Reset view centered on ship whenever modal opens or seed changes
  useEffect(() => {
    if (!isOpen) return;
    setSelectedCoords({ x: state.currentGridX, y: state.currentGridY });
    setSeedDraft(state.globalSeed);
    cameraRef.current = {
      cx: state.currentGridX + 0.5,
      cy: state.currentGridY + 0.5,
      zoom: 1.15,
    };
    setZoomPercent(115);
  }, [isOpen, state.currentGridX, state.currentGridY, state.globalSeed]);

  const drawChartRef = useRef(drawChart);
  drawChartRef.current = drawChart;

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
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Pointer handlers for touch drag-to-pan, pinch-to-zoom, and tap-to-select
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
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
      gestureRef.current.movedDistance = 999; // Disable tap selection during pinch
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

      const cellPx = BASE_CELL_SIZE * cameraRef.current.zoom;
      cameraRef.current = clampCamera({
        ...cameraRef.current,
        cx: cameraRef.current.cx - dx / cellPx,
        cy: cameraRef.current.cy - dy / cellPx,
      });
      drawChart();
    } else if (pts.length >= 2) {
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);

      const oldCam = cameraRef.current;
      const oldCellPx = BASE_CELL_SIZE * oldCam.zoom;
      const scaleRatio =
        gestureRef.current.lastPinchDist > 8
          ? dist / gestureRef.current.lastPinchDist
          : 1;
      const nextZoom = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, oldCam.zoom * scaleRatio),
      );
      const nextCellPx = BASE_CELL_SIZE * nextZoom;

      // Keep grid point under pinch midpoint anchored smoothly
      const gridAtMidX =
        oldCam.cx + (gestureRef.current.lastMidX - width * 0.5) / oldCellPx;
      const gridAtMidY =
        oldCam.cy + (gestureRef.current.lastMidY - height * 0.5) / oldCellPx;

      cameraRef.current = clampCamera({
        cx: gridAtMidX - (midX - width * 0.5) / nextCellPx,
        cy: gridAtMidY - (midY - height * 0.5) / nextCellPx,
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
      const cellPx = BASE_CELL_SIZE * zoom;
      const gx = Math.floor(cx + (lx - width * 0.5) / cellPx);
      const gy = Math.floor(cy + (ly - height * 0.5) / cellPx);
      if (gx >= 0 && gx < state.gridSize && gy >= 0 && gy < state.gridSize) {
        setSelectedCoords({ x: gx, y: gy });
      }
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
    const rect = e.currentTarget.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;
    const { width, height } = sizeRef.current;

    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    const oldCam = cameraRef.current;
    const oldCellPx = BASE_CELL_SIZE * oldCam.zoom;
    const nextZoom = Math.max(
      MIN_ZOOM,
      Math.min(MAX_ZOOM, oldCam.zoom * factor),
    );
    const nextCellPx = BASE_CELL_SIZE * nextZoom;

    const gridX = oldCam.cx + (lx - width * 0.5) / oldCellPx;
    const gridY = oldCam.cy + (ly - height * 0.5) / oldCellPx;

    cameraRef.current = clampCamera({
      cx: gridX - (lx - width * 0.5) / nextCellPx,
      cy: gridY - (ly - height * 0.5) / nextCellPx,
      zoom: nextZoom,
    });
    setZoomPercent(Math.round(cameraRef.current.zoom * 100));
    drawChart();
  };

  let visitedCount = 0;
  let scannedCount = 0;
  const totalSectors = state.gridSize * state.gridSize;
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
      aria-label="32 by 32 Galactic Star Chart"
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
              visited · {scannedCount} scanned · {totalSectors} sectors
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

        {/* Main layout: Pan/Zoom Canvas + Sector Inspector */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] overflow-hidden">
          {/* Interactive Pan & Zoom 32x32 Canvas Area */}
          <div className="relative flex flex-col min-h-[260px] lg:min-h-0 border-b lg:border-b-0 lg:border-r border-slate-800/80 bg-[#04070F]">
            <div ref={viewportRef} className="relative flex-1 min-h-0 w-full overflow-hidden">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUpOrCancel}
                onPointerCancel={handlePointerUpOrCancel}
                onWheel={handleWheel}
                className="absolute inset-0 block w-full h-full touch-none cursor-grab active:cursor-grabbing"
              />

              {/* Floating Pan/Zoom Controls */}
              <div className="absolute bottom-3 right-3 flex items-center gap-1.5">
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
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#101D36] border border-slate-600 inline-block" />
                  Visited
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#091224] border border-slate-700 inline-block" />
                  Scanned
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

          {/* Selected Sector Inspector & Seed Controls */}
          <div className="overflow-y-auto p-4 sm:p-5 flex flex-col justify-between gap-5 bg-[#080F1D]">
            <div>
              <div className="font-mono text-xs text-sky-400 tabular-nums">
                Sector ({selectedCoords.x}, {selectedCoords.y})
                {isSelectedCurrent ? ' · Current' : ''}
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
                            {selectedSector.nebula.isNebula ? 'Active' : 'Clear'}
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
                          <div className="text-[11px] text-slate-500">Moons</div>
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
  );
};
