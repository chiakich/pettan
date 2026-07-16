'use client'

import { Box, Text } from '@chakra-ui/react'
import { useEffect, useRef, useState } from 'react'
import { ARTBOARD_W, ARTBOARD_H } from '@/lib/constants'
import type { StoredSheet, StoredSticker } from '@/lib/server/store'

const TOOLTIP_MAX_W = 260
// On small screens the sheet stays at least this scale — it may overflow the
// viewport, and pan/zoom takes over from there.
const MIN_SCALE_FLOOR = 0.5

type View = { s: number; tx: number; ty: number; cw: number; ch: number }

// Full-page sheet renderer with pan (drag), zoom (wheel / pinch), hover
// stories, and <a> stickers. Placements were baked at publish time.
const SheetView = ({ sheet }: { sheet: StoredSheet }) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View | null>(null)
  const [active, setActive] = useState<StoredSticker | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinchDist = useRef(0)
  const panned = useRef(false)
  const [grabbing, setGrabbing] = useState(false)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const fit = Math.min(rect.width / ARTBOARD_W, rect.height / ARTBOARD_H)
    const s = Math.max(fit, MIN_SCALE_FLOOR)
    setView({
      s,
      tx: (rect.width - ARTBOARD_W * s) / 2,
      ty: (rect.height - ARTBOARD_H * s) / 2,
      cw: rect.width,
      ch: rect.height,
    })
  }, [])

  const zoomAt = (factor: number, ox: number, oy: number) =>
    setView((v) => {
      if (!v) return v
      const s = Math.min(3, Math.max(0.2, v.s * factor))
      const k = s / v.s
      return {
        ...v,
        s,
        tx: ox - k * (ox - v.tx),
        ty: oy - k * (oy - v.ty),
      }
    })

  // Wheel zoom needs a non-passive listener to preventDefault page scroll.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (evt: WheelEvent) => {
      evt.preventDefault()
      const rect = el.getBoundingClientRect()
      zoomAt(
        Math.exp(-evt.deltaY * 0.0015),
        evt.clientX - rect.left,
        evt.clientY - rect.top
      )
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const hasStory = (sticker: StoredSticker) =>
    sticker.title !== '' || sticker.description !== ''

  return (
    <Box
      ref={containerRef}
      position="relative"
      w="100%"
      h="100%"
      overflow="hidden"
      style={{
        backgroundColor: sheet.bgColor || '#000000',
        touchAction: 'none',
        cursor: grabbing ? 'move' : 'grab',
      }}
      onPointerDown={(evt) => {
        containerRef.current?.setPointerCapture(evt.pointerId)
        pointers.current.set(evt.pointerId, { x: evt.clientX, y: evt.clientY })
        if (pointers.current.size === 2) {
          const [a, b] = [...pointers.current.values()]
          pinchDist.current = Math.hypot(a.x - b.x, a.y - b.y)
        }
        panned.current = false
        setGrabbing(true)
      }}
      onPointerMove={(evt) => {
        const prev = pointers.current.get(evt.pointerId)
        if (!prev) return
        const next = { x: evt.clientX, y: evt.clientY }
        pointers.current.set(evt.pointerId, next)
        if (pointers.current.size === 1) {
          const dx = next.x - prev.x
          const dy = next.y - prev.y
          if (Math.abs(dx) + Math.abs(dy) > 2) panned.current = true
          setView((v) => (v ? { ...v, tx: v.tx + dx, ty: v.ty + dy } : v))
        } else if (pointers.current.size === 2) {
          const [a, b] = [...pointers.current.values()]
          const dist = Math.hypot(a.x - b.x, a.y - b.y)
          const rect = containerRef.current!.getBoundingClientRect()
          const mid = {
            x: (a.x + b.x) / 2 - rect.left,
            y: (a.y + b.y) / 2 - rect.top,
          }
          if (pinchDist.current > 0) {
            zoomAt(dist / pinchDist.current, mid.x, mid.y)
          }
          pinchDist.current = dist
          panned.current = true
        }
      }}
      onPointerUp={(evt) => {
        pointers.current.delete(evt.pointerId)
        if (pointers.current.size < 2) pinchDist.current = 0
        if (pointers.current.size === 0) setGrabbing(false)
      }}
      onPointerCancel={(evt) => {
        pointers.current.delete(evt.pointerId)
        if (pointers.current.size < 2) pinchDist.current = 0
        if (pointers.current.size === 0) setGrabbing(false)
      }}
      onClickCapture={(evt) => {
        // A drag that ends on a link sticker must not navigate.
        if (panned.current) {
          evt.preventDefault()
          evt.stopPropagation()
        }
      }}
    >
      {view && (
        <>
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: ARTBOARD_W,
              height: ARTBOARD_H,
              transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.s})`,
              transformOrigin: '0 0',
            }}
          >
            {sheet.stickers.map((sticker) => {
              const Wrapper = sticker.url ? 'a' : 'div'
              return (
                <Wrapper
                  key={sticker.id}
                  href={sticker.url || undefined}
                  target={sticker.url ? '_blank' : undefined}
                  rel={sticker.url ? 'noopener noreferrer' : undefined}
                  style={{
                    position: 'absolute',
                    left: sticker.cx,
                    top: sticker.cy,
                    width: sticker.renderW,
                    height: sticker.renderH,
                    transform: `translate(-50%, -50%) rotate(${sticker.rotation}deg) scale(${active?.id === sticker.id ? 1.08 : 1})`,
                    transition: 'transform 0.15s ease-out',
                    cursor: grabbing
                      ? 'move'
                      : sticker.url || hasStory(sticker)
                        ? 'pointer'
                        : 'default',
                  }}
                  onPointerEnter={() => setActive(sticker)}
                  onPointerLeave={() =>
                    setActive((current) =>
                      current?.id === sticker.id ? null : current
                    )
                  }
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={sticker.publicUrl}
                    alt={sticker.title || 'sticker'}
                    draggable={false}
                    style={{
                      width: '100%',
                      height: '100%',
                      filter: 'drop-shadow(0 5px 8px rgba(0,0,0,0.45))',
                      userSelect: 'none',
                    }}
                  />
                </Wrapper>
              )
            })}
          </div>

          {active && hasStory(active) && (
            <Box
              position="absolute"
              maxW={`${TOOLTIP_MAX_W}px`}
              px={3}
              py={2}
              bg="rgba(17,17,17,0.94)"
              borderWidth="1px"
              borderColor="whiteAlpha.300"
              borderRadius="md"
              color="white"
              pointerEvents="none"
              zIndex={5}
              style={{
                left: Math.max(
                  8 + TOOLTIP_MAX_W / 2,
                  Math.min(
                    view.cw - 8 - TOOLTIP_MAX_W / 2,
                    view.tx + active.cx * view.s
                  )
                ),
                top: Math.min(
                  view.ty + (active.cy + active.renderH / 2) * view.s + 10,
                  view.ch - 90
                ),
                transform: 'translateX(-50%)',
              }}
            >
              {active.title && (
                <Text textStyle="label" mb={active.description ? 1 : 0}>
                  {active.title}
                </Text>
              )}
              {active.description && (
                <Text textStyle="supporting" color="whiteAlpha.800">
                  {active.description}
                </Text>
              )}
              {active.url && (
                <Text textStyle="supporting" color="primary" mt={1}>
                  {active.url.replace(/^https?:\/\//, '')} ↗
                </Text>
              )}
            </Box>
          )}
        </>
      )}
    </Box>
  )
}

export default SheetView
