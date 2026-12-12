import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Zap, Lock, Flame } from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { ItemGraphic } from '../ui/ItemGraphic';
import { CobwebGraphic } from './CobwebGraphic';

const DRAG_THRESHOLD_PX = 6;

interface DragSession {
  sourceIndex: number;
  pointerId: number;
  startX: number;
  startY: number;
  isTouch: boolean;
  isDragging: boolean;
}

export const MergeBoard: React.FC = () => {
  const {
    board,
    selectedTileIndex,
    dragOverIndex,
    handleTileClick,
    comboCount,
    isFeverActive,
    feverTimeLeft,
    luckyBubbles,
    popLuckyBubble
  } = useGameStore();

  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const dragSessionRef = useRef<DragSession | null>(null);
  const latestDragPosRef = useRef<{ x: number; y: number; isTouch: boolean }>({
    x: 0,
    y: 0,
    isTouch: false
  });
  const justDraggedRef = useRef<boolean>(false);
  const justDraggedTimerRef = useRef<number | null>(null);

  const [boardSize, setBoardSize] = useState<{ width: number; height: number; tileSize: number }>({
    width: 350,
    height: 450,
    tileSize: 50
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      if (cw <= 0 || ch <= 0) return;

      // Fit 7 columns and 9 rows perfectly inside available container
      // to ensure each tile is a 100% mathematically exact square on any device!
      const availableWidth = Math.max(0, cw - 8);
      const availableHeight = Math.max(0, ch - 8);
      const sizeByWidth = availableWidth / 7;
      const sizeByHeight = availableHeight / 9;
      const tileSize = Math.floor(Math.min(sizeByWidth, sizeByHeight));

      if (tileSize > 0) {
        setBoardSize({
          width: tileSize * 7,
          height: tileSize * 9,
          tileSize
        });
      }
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const getTileIndexFromPoint = (clientX: number, clientY: number): number | null => {
    const gridEl = gridRef.current;
    if (!gridEl) return null;

    const rect = gridEl.getBoundingClientRect();
    const innerLeft = rect.left + gridEl.clientLeft;
    const innerTop = rect.top + gridEl.clientTop;
    const innerWidth = gridEl.clientWidth;
    const innerHeight = gridEl.clientHeight;
    if (innerWidth <= 0 || innerHeight <= 0) return null;

    const relX = clientX - innerLeft;
    const relY = clientY - innerTop;
    if (relX < 0 || relX >= innerWidth || relY < 0 || relY >= innerHeight) {
      return null;
    }

    const col = Math.floor((relX / innerWidth) * 7);
    const row = Math.floor((relY / innerHeight) * 9);
    if (col < 0 || col >= 7 || row < 0 || row >= 9) return null;

    return row * 7 + col;
  };

  const getGhostTransform = (x: number, y: number, isTouch: boolean) => {
    const offsetY = isTouch ? -16 : 0;
    return `translate3d(${x}px, ${y + offsetY}px, 0) translate(-50%, -50%) scale(1.16)`;
  };

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session || e.pointerId !== session.pointerId) return;

      const dx = e.clientX - session.startX;
      const dy = e.clientY - session.startY;
      const dist = Math.hypot(dx, dy);

      if (!session.isDragging) {
        if (dist < DRAG_THRESHOLD_PX) return;
        session.isDragging = true;
        justDraggedRef.current = true;
        latestDragPosRef.current = { x: e.clientX, y: e.clientY, isTouch: session.isTouch };
        setDraggingIdx(session.sourceIndex);
      } else {
        latestDragPosRef.current = { x: e.clientX, y: e.clientY, isTouch: session.isTouch };
        if (ghostRef.current) {
          ghostRef.current.style.transform = getGhostTransform(e.clientX, e.clientY, session.isTouch);
        }
      }

      const targetIndex = getTileIndexFromPoint(e.clientX, e.clientY);
      const store = useGameStore.getState();
      if (store.dragOverIndex !== targetIndex) {
        store.setDragOverIndex(targetIndex);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session || e.pointerId !== session.pointerId) return;

      const wasDragging = session.isDragging;
      const sourceIndex = session.sourceIndex;
      dragSessionRef.current = null;

      if (wasDragging) {
        const targetIndex = getTileIndexFromPoint(e.clientX, e.clientY);
        const store = useGameStore.getState();
        setDraggingIdx(null);
        store.setDragOverIndex(null);

        if (targetIndex !== null && targetIndex !== sourceIndex) {
          store.mergeOrMoveTile(sourceIndex, targetIndex, {
            x: e.clientX,
            y: e.clientY
          });
        }

        // Prevent the browser's synthetic click event right after pointerup
        justDraggedRef.current = true;
        if (justDraggedTimerRef.current !== null) {
          window.clearTimeout(justDraggedTimerRef.current);
        }
        justDraggedTimerRef.current = window.setTimeout(() => {
          justDraggedRef.current = false;
          justDraggedTimerRef.current = null;
        }, 150);
      }
    };

    const handlePointerCancel = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session || e.pointerId !== session.pointerId) return;
      dragSessionRef.current = null;
      setDraggingIdx(null);
      useGameStore.getState().setDragOverIndex(null);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      if (justDraggedTimerRef.current !== null) {
        window.clearTimeout(justDraggedTimerRef.current);
      }
    };
  }, []);

  const handleTilePointerDown = (e: React.PointerEvent, index: number) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    if (justDraggedTimerRef.current !== null) {
      window.clearTimeout(justDraggedTimerRef.current);
      justDraggedTimerRef.current = null;
    }
    justDraggedRef.current = false;

    const cell = useGameStore.getState().board[index];
    if (!cell || cell.state !== 'OPEN' || !cell.item) return;

    dragSessionRef.current = {
      sourceIndex: index,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      isTouch: e.pointerType === 'touch',
      isDragging: false
    };
    latestDragPosRef.current = {
      x: e.clientX,
      y: e.clientY,
      isTouch: e.pointerType === 'touch'
    };
  };

  const draggingItem = draggingIdx !== null ? board[draggingIdx]?.item ?? null : null;

  return (
    <div
      ref={containerRef}
      className={`w-full h-full flex items-center justify-center select-none touch-none px-0 sm:px-1 overflow-hidden ${
        draggingIdx !== null ? 'cursor-grabbing' : ''
      }`}
    >
      <div className="relative flex-shrink-0">
        
        {/* Floating Combo / Fever Status Badge */}
        {isFeverActive ? (
          <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 z-30 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 text-white font-black text-[11px] px-3 py-0.5 rounded-full shadow-lg border-2 border-white flex items-center gap-1.5 animate-bounce">
            <Flame className="w-3.5 h-3.5 text-amber-200 fill-amber-200 animate-pulse" />
            <span>FEVER! 에너지 0 소모 ({feverTimeLeft}s)</span>
          </div>
        ) : comboCount >= 2 ? (
          <div className="absolute -top-3 left-1/2 -translate-x-1/2 z-30 bg-gradient-to-r from-rose-500 via-amber-500 to-orange-500 text-white font-black text-[10px] px-2.5 py-0.5 rounded-full shadow-md border-2 border-white flex items-center gap-1 animate-pulse">
            <span>🔥 COMBO x{comboCount}!</span>
          </div>
        ) : null}

        {/* 7x9 = 63 Exact Mathematical 1:1 Square Checkerboard Grid */}
        <div
          ref={gridRef}
          className={`box-content rounded-2xl overflow-hidden shadow-2xl mx-auto flex-shrink-0 border-2 transition-[border-color,box-shadow] duration-300 ${
            isFeverActive
              ? 'border-amber-400 ring-4 ring-amber-300 shadow-[0_0_25px_rgba(245,158,11,0.9)] animate-pulse'
              : 'border-[#166d62]/80 ring-1 ring-black/15'
          }`}
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(7, ${boardSize.tileSize}px)`,
            gridTemplateRows: `repeat(9, ${boardSize.tileSize}px)`,
            width: `${boardSize.width}px`,
            height: `${boardSize.height}px`,
            gap: 0,
            touchAction: 'none'
          }}
        >
        {board.map(cell => {
          const isSelected = selectedTileIndex === cell.index;
          const isGen = cell.item?.isGenerator;
          const bubble = luckyBubbles.find(b => b.cellIndex === cell.index);

          // 7 columns grid calculation
          const row = Math.floor(cell.index / 7);
          const col = cell.index % 7;
          const isLight = (row + col) % 2 === 0;

          // Exact seamless checkerboard colors
          // Light: #97c0e0, Dark: #7fb0d8, Cobweb: #5a8c2f (olive green)
          const isOliveTile = cell.state === 'COBWEB' || cell.state === 'LOCKED';
          const tileBgColor = isOliveTile
            ? cell.state === 'LOCKED'
              ? '#4a7526'
              : '#5a8c2f'
            : isLight
            ? '#97c0e0'
            : '#7fb0d8';

          const isDraggable = cell.state === 'OPEN' && !!cell.item;
          const isBeingDragged = draggingIdx === cell.index;
          const isDragCandidate =
            draggingIdx !== null &&
            draggingIdx !== cell.index &&
            !!cell.item &&
            !!draggingItem &&
            !draggingItem.isGenerator &&
            !cell.item.isGenerator &&
            draggingItem.chainId === cell.item.chainId &&
            draggingItem.level === cell.item.level;

          const isEmptyOpenTarget =
            draggingIdx !== null &&
            draggingIdx !== cell.index &&
            cell.state === 'OPEN' &&
            !cell.item;

          const isHoveredTarget = dragOverIndex === cell.index;

          return (
            <motion.div
              id={`tile-${cell.index}`}
              key={cell.index}
              onPointerDown={e => handleTilePointerDown(e, cell.index)}
              onClick={() => {
                if (justDraggedRef.current) {
                  justDraggedRef.current = false;
                  return;
                }
                handleTileClick(cell.index);
              }}
              whileHover={draggingIdx === null && cell.item ? { scale: 1.04 } : undefined}
              whileTap={draggingIdx === null && cell.item ? { scale: 0.94 } : undefined}
              animate={
                isSelected && draggingIdx === null
                  ? { scale: [1, 0.95, 1], transition: { repeat: Infinity, duration: 1.4 } }
                  : { scale: 1 }
              }
              className={`relative flex items-center justify-center transition-shadow overflow-hidden ${
                draggingIdx !== null
                  ? 'cursor-grabbing'
                  : isDraggable
                  ? 'cursor-grab active:cursor-grabbing'
                  : 'cursor-pointer'
              } ${
                isSelected && draggingIdx === null
                  ? 'ring-4 ring-amber-300 ring-inset z-20 shadow-2xl'
                  : isHoveredTarget && isDragCandidate
                  ? 'ring-4 ring-emerald-400 ring-inset bg-emerald-200/50 z-20 animate-pulse'
                  : isHoveredTarget && isEmptyOpenTarget
                  ? 'ring-[3px] ring-white ring-inset z-20 shadow-[inset_0_0_14px_rgba(255,255,255,0.65)]'
                  : isDragCandidate
                  ? 'ring-2 ring-amber-300 ring-inset ring-dashed animate-pulse'
                  : ''
              }`}
              style={{
                backgroundColor: tileBgColor,
                width: `${boardSize.tileSize}px`,
                height: `${boardSize.tileSize}px`,
                touchAction: 'none'
              }}
            >
              {/* Empty Tile Drop Target Guide */}
              {isHoveredTarget && isEmptyOpenTarget && (
                <div className="w-[78%] h-[78%] rounded-xl border-2 border-dashed border-white/90 bg-white/25 pointer-events-none transition-opacity" />
              )}

              {/* Tile States */}
              {cell.state === 'LOCKED' && (
                <div className="flex flex-col items-center justify-center text-white/90 drop-shadow">
                  <Lock className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
                  <span className="text-[8px] font-black tracking-tighter mt-0.5 text-white">
                    상자
                  </span>
                </div>
              )}

              {cell.state === 'COBWEB' && (
                <div className="w-full h-full flex items-center justify-center relative p-0 overflow-hidden">
                  {/* Trapped Item (if any) beneath the web */}
                  {cell.item && (
                    <div className="w-[96%] h-[96%] flex items-center justify-center z-0 relative opacity-85 filter brightness-90">
                      <ItemGraphic
                        chainId={cell.item.chainId}
                        level={cell.item.level}
                        isGenerator={cell.item.isGenerator}
                        className="w-full h-full"
                      />
                    </div>
                  )}

                  {/* Bright Gray Realistic Cobweb Overlay (No text, no black box) */}
                  <CobwebGraphic className="absolute inset-0 w-full h-full pointer-events-none z-10" />
                </div>
              )}

              {cell.state === 'OPEN' && cell.item && (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={cell.item.id}
                    initial={{ scale: 0.75, opacity: 0 }}
                    animate={{
                      scale: isBeingDragged ? 0.88 : 1,
                      opacity: isBeingDragged ? 0.25 : 1
                    }}
                    exit={{ scale: 0.75, opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 28 }}
                    className="relative w-full h-full flex items-center justify-center p-0 pointer-events-none"
                  >
                    {/* Glowing Magenta Lightning Badge at Bottom-Right */}
                    {isGen && (
                      <div
                        title="스포너 (탭하여 재료 생성 · 드래그하여 이동)"
                        className="absolute bottom-1 right-1 z-10 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-gradient-to-tr from-fuchsia-600 via-pink-500 to-rose-400 border-2 border-white shadow-lg flex items-center justify-center animate-pulse drop-shadow-[0_2px_4px_rgba(236,72,153,0.6)]"
                      >
                        <Zap className="w-3.5 h-3.5 text-white fill-white" />
                      </div>
                    )}

                    {/* Maximized 3D Graphic Filling ~96% of Tile for superior mobile usability */}
                    <div
                      className={`w-[96%] h-[96%] flex items-center justify-center ${
                        isSelected && !isBeingDragged
                          ? 'animate-bounceSubtle'
                          : isGen && !isBeingDragged
                          ? 'hover:scale-105'
                          : ''
                      }`}
                    >
                      <ItemGraphic
                        chainId={cell.item.chainId}
                        level={cell.item.level}
                        isGenerator={isGen}
                        className="w-full h-full"
                      />
                    </div>
                  </motion.div>
                </AnimatePresence>
              )}

              {/* Lucky Mystery Bubble Overlay */}
              {bubble && (
                <div
                  onPointerDown={e => e.stopPropagation()}
                  onClick={e => {
                    e.stopPropagation();
                    popLuckyBubble(bubble.id);
                  }}
                  title="터치하여 럭키 버블 터뜨리기!"
                  className="absolute inset-0 z-30 flex items-center justify-center cursor-pointer pointer-events-auto"
                >
                  <div className="w-[94%] h-[94%] rounded-full bg-gradient-to-tr from-sky-400/50 via-pink-400/50 to-amber-300/60 border-2 border-white/95 shadow-[0_0_12px_rgba(236,72,153,0.9)] backdrop-blur-[1px] flex items-center justify-center relative animate-pulse">
                    <div className="w-[75%] h-[75%] opacity-90 animate-bounceSubtle">
                      <ItemGraphic
                        chainId={bubble.item.chainId}
                        level={bubble.item.level}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    {/* Bubble shine reflection */}
                    <div className="absolute top-1 left-2 w-2 h-2 rounded-full bg-white/90" />
                    {/* Bubble POP text badge */}
                    <div className="absolute -bottom-1 bg-pink-600 text-white font-black text-[8px] px-1.5 py-0.2 rounded-full border border-white shadow">
                      POP!
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          );
        })}
      </div>
      </div>

      {/* Floating Drag Ghost (Works across both Touch & Mouse via Portal) */}
      {draggingIdx !== null &&
        draggingItem &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={ghostRef}
            className="fixed top-0 left-0 z-[9999] pointer-events-none select-none will-change-transform"
            style={{
              width: `${boardSize.tileSize}px`,
              height: `${boardSize.tileSize}px`,
              transform: getGhostTransform(
                latestDragPosRef.current.x,
                latestDragPosRef.current.y,
                latestDragPosRef.current.isTouch
              )
            }}
          >
            <div className="relative w-full h-full flex items-center justify-center drop-shadow-[0_10px_16px_rgba(0,0,0,0.42)]">
              <ItemGraphic
                chainId={draggingItem.chainId}
                level={draggingItem.level}
                isGenerator={draggingItem.isGenerator}
                priority
                className="w-[96%] h-[96%]"
              />
              {draggingItem.isGenerator && (
                <div className="absolute bottom-1 right-1 z-10 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-gradient-to-tr from-fuchsia-600 via-pink-500 to-rose-400 border-2 border-white shadow-lg flex items-center justify-center">
                  <Zap className="w-3.5 h-3.5 text-white fill-white" />
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
