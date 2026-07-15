'use client'

import { Box } from '@chakra-ui/react'
import { useEffect, useRef, useState } from 'react'
import { ARTBOARD_W, ARTBOARD_H } from '@/lib/constants'
import type { Placement } from '@/lib/layout'
import type { EditorMode } from './types'

const GLIDE =
  'left 0.4s cubic-bezier(0.22,1,0.36,1), top 0.4s cubic-bezier(0.22,1,0.36,1), width 0.4s cubic-bezier(0.22,1,0.36,1), height 0.4s cubic-bezier(0.22,1,0.36,1), transform 0.4s cubic-bezier(0.22,1,0.36,1)'

// Renders the fixed-aspect artboard scaled to fit its container. Stickers
// glide between layouts; the sticker being dragged tracks the pointer with
// no transition. Selection shows a delete button; manual mode adds an
// IG-story-style corner handle for scale + rotate.
const SheetCanvas = ({
  placements,
  urlById,
  nameById,
  mode,
  bgColor,
  selectedId,
  onSelect,
  onMove,
  onTransformMove,
  onTransformEnd,
  onDelete,
  selectionExtra,
}: {
  placements: Placement[]
  urlById: Map<string, string>
  nameById: Map<string, string>
  mode: EditorMode
  bgColor: string
  selectedId: string | null
  onSelect: (id: string | null) => void
  onMove: (id: string, cx: number, cy: number) => void
  // factor: cumulative scale since drag start; rotation: absolute degrees.
  onTransformMove: (id: string, factor: number, rotation: number) => void
  onTransformEnd: (id: string) => void
  onDelete: (id: string) => void
  // Rendered in a floating strip just below the selected sticker.
  selectionExtra?: React.ReactNode
}) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const boardRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)
  const [interactingId, setInteractingId] = useState<string | null>(null)
  const moveRef = useRef<{
    id: string
    startX: number
    startY: number
    cx: number
    cy: number
  } | null>(null)
  const handleRef = useRef<{
    id: string
    centerX: number
    centerY: number
    startDist: number
    startAngle: number
    startRotation: number
  } | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const measure = () => {
      const rect = el.getBoundingClientRect()
      setScale(
        Math.min(rect.width / ARTBOARD_W, (rect.height || Infinity) / ARTBOARD_H)
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const selectedPlace = placements.find((p) => p.id === selectedId) ?? null

  const startHandleDrag = (evt: React.PointerEvent, place: Placement) => {
    const board = boardRef.current
    if (!board) return
    evt.stopPropagation()
    evt.preventDefault()
    ;(evt.target as HTMLElement).setPointerCapture(evt.pointerId)
    const rect = board.getBoundingClientRect()
    const centerX = rect.left + place.cx * scale
    const centerY = rect.top + place.cy * scale
    const dx = evt.clientX - centerX
    const dy = evt.clientY - centerY
    handleRef.current = {
      id: place.id,
      centerX,
      centerY,
      startDist: Math.max(8, Math.hypot(dx, dy)),
      startAngle: (Math.atan2(dy, dx) * 180) / Math.PI,
      startRotation: place.rotation,
    }
    setInteractingId(place.id)
  }

  const moveHandleDrag = (evt: React.PointerEvent) => {
    const drag = handleRef.current
    if (!drag) return
    const dx = evt.clientX - drag.centerX
    const dy = evt.clientY - drag.centerY
    const factor = Math.hypot(dx, dy) / drag.startDist
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI
    let rotation = drag.startRotation + (angle - drag.startAngle)
    rotation = ((rotation + 540) % 360) - 180
    onTransformMove(drag.id, Math.max(0.2, Math.min(4, factor)), rotation)
  }

  const endHandleDrag = () => {
    const drag = handleRef.current
    if (!drag) return
    handleRef.current = null
    setInteractingId(null)
    onTransformEnd(drag.id)
  }

  const cornerButtonStyle: React.CSSProperties = {
    position: 'absolute',
    width: 26,
    height: 26,
    borderRadius: '50%',
    border: '1px solid rgba(255,255,255,0.35)',
    background: 'rgba(15,13,17,0.92)',
    color: '#fff',
    fontSize: 13,
    lineHeight: '24px',
    textAlign: 'center',
    pointerEvents: 'auto',
    boxShadow: '0 2px 8px rgba(0,0,0,0.5)',
  }

  return (
    <Box ref={containerRef} w="100%" h="100%" minH={0}>
      {scale > 0 && (
        <Box
          ref={boardRef}
          position="relative"
          mx="auto"
          overflow="hidden"
          borderWidth="1px"
          borderColor="border"
          borderRadius="lg"
          style={{
            width: ARTBOARD_W * scale,
            height: ARTBOARD_H * scale,
            backgroundColor: bgColor,
          }}
          onPointerDown={() => onSelect(null)}
        >
          {placements.map((place) => {
            const url = urlById.get(place.id)
            if (!url) return null
            return (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={place.id}
                src={url}
                alt={nameById.get(place.id) ?? ''}
                draggable={false}
                style={{
                  position: 'absolute',
                  left: place.cx * scale,
                  top: place.cy * scale,
                  width: place.width * scale,
                  height: place.height * scale,
                  transform: `translate(-50%, -50%) rotate(${place.rotation}deg)`,
                  transition: interactingId === place.id ? 'none' : GLIDE,
                  cursor: mode === 'manual' ? 'grab' : 'pointer',
                  userSelect: 'none',
                  touchAction: 'none',
                  filter: 'drop-shadow(0 5px 8px rgba(0,0,0,0.45))',
                }}
                onPointerDown={(evt) => {
                  evt.stopPropagation()
                  onSelect(place.id)
                  if (mode !== 'manual') return
                  evt.currentTarget.setPointerCapture(evt.pointerId)
                  moveRef.current = {
                    id: place.id,
                    startX: evt.clientX,
                    startY: evt.clientY,
                    cx: place.cx,
                    cy: place.cy,
                  }
                  setInteractingId(place.id)
                }}
                onPointerMove={(evt) => {
                  const drag = moveRef.current
                  if (!drag || drag.id !== place.id || scale === 0) return
                  const cx = drag.cx + (evt.clientX - drag.startX) / scale
                  const cy = drag.cy + (evt.clientY - drag.startY) / scale
                  onMove(
                    place.id,
                    Math.max(0, Math.min(ARTBOARD_W, cx)),
                    Math.max(0, Math.min(ARTBOARD_H, cy))
                  )
                }}
                onPointerUp={() => {
                  moveRef.current = null
                  setInteractingId(null)
                }}
                onPointerCancel={() => {
                  moveRef.current = null
                  setInteractingId(null)
                }}
              />
            )
          })}

          {selectedPlace && (
            <div
              style={{
                position: 'absolute',
                left: selectedPlace.cx * scale,
                top: selectedPlace.cy * scale,
                width: selectedPlace.width * scale,
                height: selectedPlace.height * scale,
                transform: `translate(-50%, -50%) rotate(${selectedPlace.rotation}deg)`,
                transition:
                  interactingId === selectedPlace.id ? 'none' : GLIDE,
                border: '1.5px dashed var(--chakra-colors-ring)',
                borderRadius: 6,
                pointerEvents: 'none',
                zIndex: 3,
              }}
            >
              <button
                type="button"
                aria-label="刪除貼紙"
                style={{ ...cornerButtonStyle, top: -13, right: -13 }}
                onPointerDown={(evt) => evt.stopPropagation()}
                onClick={(evt) => {
                  evt.stopPropagation()
                  onDelete(selectedPlace.id)
                }}
              >
                ✕
              </button>
              {mode === 'manual' && (
                <button
                  type="button"
                  aria-label="縮放與旋轉"
                  style={{
                    ...cornerButtonStyle,
                    bottom: -13,
                    right: -13,
                    cursor: 'nwse-resize',
                    touchAction: 'none',
                  }}
                  onPointerDown={(evt) => startHandleDrag(evt, selectedPlace)}
                  onPointerMove={moveHandleDrag}
                  onPointerUp={endHandleDrag}
                  onPointerCancel={endHandleDrag}
                >
                  ⤡
                </button>
              )}
            </div>
          )}

          {selectedPlace && selectionExtra && (
            <div
              style={{
                position: 'absolute',
                left: selectedPlace.cx * scale,
                // Flip above the sticker when there is no room below.
                top:
                  (selectedPlace.cy + selectedPlace.height / 2) * scale + 44 >
                  ARTBOARD_H * scale
                    ? (selectedPlace.cy - selectedPlace.height / 2) * scale - 46
                    : (selectedPlace.cy + selectedPlace.height / 2) * scale + 14,
                transform: 'translateX(-50%)',
                zIndex: 4,
              }}
              // Without this, pointerdown bubbles to the board, deselects the
              // sticker, and unmounts these buttons before their click fires.
              onPointerDown={(evt) => evt.stopPropagation()}
            >
              {selectionExtra}
            </div>
          )}
        </Box>
      )}
    </Box>
  )
}

export default SheetCanvas
