'use client'

import {
  Box,
  Button,
  Flex,
  Heading,
  HStack,
  Input,
  Link,
  SegmentGroup,
  Spacer,
  Spinner,
  Switch,
  Text,
  Textarea,
} from '@chakra-ui/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import SettingSlider from './SettingSlider'
import SheetCanvas from './SheetCanvas'
import type { EditorMode, EditorSticker, ManualPlacement } from './types'
import { ARTBOARD_W, ARTBOARD_H } from '@/lib/constants'
import { makeDemoImages } from '@/lib/demo'
import { downloadBlob, renderSheetImage } from '@/lib/export'
import { loadImage } from '@/lib/images'
import { computeLayout, type Placement } from '@/lib/layout'
import { publishSheet } from '@/lib/publish'
import { MAX_FILE_BYTES, processSticker } from '@/lib/stickerize'

// Auto mode offers three size tiers instead of free scaling; the layout
// re-packs immediately after picking one. Weights are area-relative, so the
// on-screen edge ratio is roughly 1 : 1.9 : 3.4.
const SIZE_TIERS = [
  { label: '小', weight: 40 },
  { label: '中', weight: 140 },
  { label: '大', weight: 450 },
]

const nearestTier = (weight: number) =>
  SIZE_TIERS.reduce((best, tier) =>
    Math.abs(Math.log(weight / tier.weight)) <
    Math.abs(Math.log(weight / best.weight))
      ? tier
      : best
  )

const defaultManualPlacement = (
  processed: { width: number; height: number },
  rotation: number
): ManualPlacement => {
  const scale = 200 / Math.max(processed.width, processed.height)
  return {
    cx: ARTBOARD_W / 2,
    cy: ARTBOARD_H / 2,
    baseW: processed.width * scale,
    baseH: processed.height * scale,
    scale: 1,
    rotation,
  }
}

const randomTilt = () => (Math.random() * 2 - 1) * 12

const Editor = ({ localMode }: { localMode: boolean }) => {
  const [stickers, setStickers] = useState<EditorSticker[]>([])
  const [mode, setMode] = useState<EditorMode>('auto')
  const [manual, setManual] = useState<Record<string, ManualPlacement>>({})
  const [autoPlacements, setAutoPlacements] = useState<Placement[]>([])
  const [fillRatio, setFillRatio] = useState(0.55)
  const [gap, setGap] = useState(4)
  const [seed, setSeed] = useState(1)
  const [bgColor, setBgColor] = useState('#000000')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [layoutTick, setLayoutTick] = useState(0)
  const [layoutBusy, setLayoutBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [handle, setHandle] = useState('')
  const [publishBusy, setPublishBusy] = useState(false)
  const [publishedUrl, setPublishedUrl] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const stickersRef = useRef<EditorSticker[]>(stickers)
  stickersRef.current = stickers
  // Guards against out-of-order re-process results per sticker.
  const processRuns = useRef(new Map<string, number>())
  // Baseline scale for the current manual resize gesture.
  const transformBase = useRef<{ id: string; manualScale: number } | null>(null)

  const scheduleLayout = useCallback(() => setLayoutTick((t) => t + 1), [])

  const runLayout = useCallback(
    async (items: EditorSticker[], layoutSeed: number) => {
      const ready = items.filter((s) => s.processed)
      if (ready.length === 0) return []
      const images = await Promise.all(
        ready.map((s) => loadImage(s.processed!.url))
      )
      return computeLayout(
        ready.map((s, i) => ({
          id: s.id,
          image: images[i],
          width: s.processed!.width,
          height: s.processed!.height,
          weight: s.weight,
          rotation: s.rotation,
        })),
        {
          width: ARTBOARD_W,
          height: ARTBOARD_H,
          fillRatio,
          gap,
          seed: layoutSeed,
        }
      )
    },
    [fillRatio, gap]
  )

  useEffect(() => {
    let cancelled = false
    setLayoutBusy(true)
    runLayout(stickersRef.current, seed).then((placements) => {
      if (cancelled) return
      setAutoPlacements(placements)
      setLayoutBusy(false)
    })
    return () => {
      cancelled = true
    }
  }, [layoutTick, seed, runLayout])

  const readyStickers = stickers.filter((s) => s.processed)
  const urlById = new Map(
    readyStickers.map((s) => [s.id, s.processed!.url] as const)
  )
  const nameById = new Map(stickers.map((s) => [s.id, s.name] as const))

  const placements: Placement[] =
    mode === 'auto'
      ? autoPlacements
      : readyStickers.flatMap((s) => {
          const m = manual[s.id]
          if (!m) return []
          return [
            {
              id: s.id,
              cx: m.cx,
              cy: m.cy,
              width: m.baseW * m.scale,
              height: m.baseH * m.scale,
              rotation: m.rotation,
            },
          ]
        })

  const manualFromPlacements = (source: Placement[]) =>
    Object.fromEntries(
      source.map((p) => [
        p.id,
        {
          cx: p.cx,
          cy: p.cy,
          baseW: p.width,
          baseH: p.height,
          scale: 1,
          rotation: p.rotation,
        },
      ])
    )

  const handleModeChange = (next: EditorMode) => {
    if (next === 'manual' && mode === 'auto') {
      setManual(manualFromPlacements(autoPlacements))
    }
    setMode(next)
  }

  const reshuffle = async () => {
    const nextSeed = seed + 1
    setSeed(nextSeed)
    if (mode === 'manual') {
      // Deterministic: matches what the auto effect computes for nextSeed.
      setManual(
        manualFromPlacements(await runLayout(stickersRef.current, nextSeed))
      )
    }
  }

  const updateSticker = (id: string, patch: Partial<EditorSticker>) => {
    setStickers((current) =>
      current.map((s) => (s.id === id ? { ...s, ...patch } : s))
    )
  }

  const addImages = useCallback(
    async (
      items: Array<{ name: string; blob: Blob; weight?: number }>
    ): Promise<string[]> => {
      setBusy(true)
      setError(null)
      const added: string[] = []
      try {
        for (const item of items) {
          if (item.blob.size > MAX_FILE_BYTES) {
            setError(`${item.name}:檔案超過 15MB 上限`)
            continue
          }
          const id = crypto.randomUUID()
          const sticker: EditorSticker = {
            id,
            name: item.name,
            title: '',
            description: '',
            url: '',
            rotation: randomTilt(),
            original: item.blob,
            weight: item.weight ?? 140,
            outline: true,
            radius: 0,
            processed: null,
          }
          try {
            sticker.processed = await processSticker(item.blob, {
              outline: sticker.outline,
              radius: 0,
            })
          } catch {
            setError(`${item.name}:無法讀取這張圖片`)
            continue
          }
          setStickers((current) => [...current, sticker])
          if (mode === 'manual') {
            setManual((current) => ({
              ...current,
              [id]: defaultManualPlacement(
                sticker.processed!,
                sticker.rotation
              ),
            }))
          }
          added.push(id)
        }
      } finally {
        setBusy(false)
        if (added.length > 0) scheduleLayout()
      }
      return added
    },
    [mode, scheduleLayout]
  )

  const addFiles = useCallback(
    (files: Iterable<File>) =>
      addImages(
        [...files]
          .filter((f) => f.type.startsWith('image/'))
          .map((f) => ({ name: f.name.replace(/\.[^.]+$/, ''), blob: f }))
      ),
    [addImages]
  )

  // The whole page is a drop target; the first new sticker gets selected so
  // the edit panel is ready to fill in.
  useEffect(() => {
    const onDragOver = (evt: DragEvent) => {
      if (evt.dataTransfer?.types.includes('Files')) {
        evt.preventDefault()
        setDragging(true)
      }
    }
    const onDragLeave = (evt: DragEvent) => {
      if (!evt.relatedTarget) setDragging(false)
    }
    const onDrop = async (evt: DragEvent) => {
      if (!evt.dataTransfer?.files.length) return
      evt.preventDefault()
      setDragging(false)
      const ids = await addFiles(evt.dataTransfer.files)
      if (ids.length > 0) setSelectedId(ids[0])
    }
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [addFiles])

  // outline / radius changes re-run the pipeline from the original upload.
  const reprocess = async (
    sticker: EditorSticker,
    patch: { outline: boolean; radius: number }
  ) => {
    const run = (processRuns.current.get(sticker.id) ?? 0) + 1
    processRuns.current.set(sticker.id, run)
    updateSticker(sticker.id, patch)
    try {
      const processed = await processSticker(sticker.original, {
        outline: patch.outline,
        radius: patch.radius / 100,
      })
      if (processRuns.current.get(sticker.id) !== run) {
        URL.revokeObjectURL(processed.url)
        return
      }
      const previous = sticker.processed?.url
      updateSticker(sticker.id, { processed })
      if (previous) URL.revokeObjectURL(previous)
      // Keep the manual footprint width; follow the new aspect ratio.
      setManual((current) => {
        const m = current[sticker.id]
        if (!m) return current
        return {
          ...current,
          [sticker.id]: {
            ...m,
            baseH: (m.baseW * processed.height) / processed.width,
          },
        }
      })
      scheduleLayout()
    } catch {
      setError(`${sticker.name}:重新處理失敗`)
    }
  }

  const removeSticker = (id: string) => {
    setStickers((current) => {
      const target = current.find((s) => s.id === id)
      if (target?.processed) URL.revokeObjectURL(target.processed.url)
      return current.filter((s) => s.id !== id)
    })
    setManual((current) => {
      const next = { ...current }
      delete next[id]
      return next
    })
    setSelectedId((current) => (current === id ? null : current))
    scheduleLayout()
  }

  // Manual mode: IG-story style corner handle streams scale/rotation live.
  const onTransformMove = (id: string, factor: number, rotation: number) => {
    if (transformBase.current?.id !== id) {
      transformBase.current = { id, manualScale: manual[id]?.scale ?? 1 }
    }
    const base = transformBase.current
    setManual((current) => ({
      ...current,
      [id]: {
        ...current[id],
        scale: Math.max(0.15, Math.min(4, base.manualScale * factor)),
        rotation,
      },
    }))
  }

  const onTransformEnd = (id: string) => {
    transformBase.current = null
    // Keep sticker.rotation in sync so a later switch to auto honours it.
    const m = manual[id]
    if (m) updateSticker(id, { rotation: m.rotation })
  }

  const setSizeTier = (id: string, weight: number) => {
    updateSticker(id, { weight })
    scheduleLayout()
  }

  const loadDemo = async () => {
    const demo = await makeDemoImages()
    await addImages(demo)
  }

  const exportSheet = async () => {
    if (placements.length === 0) return
    setBusy(true)
    try {
      const imageById = new Map<string, HTMLImageElement>()
      for (const place of placements) {
        const url = urlById.get(place.id)
        if (url) imageById.set(place.id, await loadImage(url))
      }
      const blob = await renderSheetImage(placements, imageById, {
        background: bgColor,
      })
      downloadBlob(blob, 'pettan-sheet.png')
    } finally {
      setBusy(false)
    }
  }

  const handlePublish = async () => {
    setPublishBusy(true)
    setError(null)
    try {
      const result = await publishSheet({
        handle,
        mode,
        fillRatio,
        gap,
        seed,
        bgColor,
        stickers,
        placements,
      })
      setPublishedUrl(result.url)
    } catch (e) {
      setError(e instanceof Error ? e.message : '發佈失敗')
    } finally {
      setPublishBusy(false)
    }
  }

  const selected = stickers.find((s) => s.id === selectedId) ?? null
  const selectedTier = selected ? nearestTier(selected.weight) : null

  return (
    <Flex direction="column" h="100dvh">
      <Flex
        as="header"
        px={4}
        py={2}
        borderBottomWidth="1px"
        borderColor="border"
        align="center"
        gap={3}
        wrap="wrap"
      >
        <Heading textStyle="heading">
          pettan{' '}
          <Text as="span" color="primary">
            ぺったん
          </Text>
        </Heading>
        <Spacer />
        {localMode && (
          <Text textStyle="supporting" color="mutedForeground">
            本機模式
          </Text>
        )}
        <HStack gap={2}>
          <Input
            size="sm"
            w="150px"
            placeholder="你的網址名稱"
            value={handle}
            onChange={(evt) => setHandle(evt.target.value.toLowerCase().trim())}
          />
          <Button
            size="sm"
            disabled={publishBusy || handle === '' || placements.length === 0}
            onClick={handlePublish}
          >
            {publishBusy ? '發佈中…' : '發佈'}
          </Button>
          {publishedUrl && (
            <Link href={publishedUrl} target="_blank" color="primary">
              {publishedUrl} ↗
            </Link>
          )}
        </HStack>
      </Flex>

      <Flex flex="1" minH={0} direction={{ base: 'column', lg: 'row' }}>
        {/* Edit panel: left on desktop, below the canvas on mobile. */}
        <Flex
          as="aside"
          w={{ base: '100%', lg: '300px' }}
          maxH={{ base: '45dvh', lg: 'none' }}
          order={{ base: 2, lg: 1 }}
          flexShrink={0}
          direction="column"
          gap={3}
          p={3}
          borderColor="border"
          borderTopWidth={{ base: '1px', lg: 0 }}
          borderRightWidth={{ base: 0, lg: '1px' }}
          overflowY="auto"
        >
          <Flex gap={2} align="center">
            <Button
              size="sm"
              flex="1"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
            >
              上傳貼紙
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={loadDemo}>
              載入範例
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={async (evt) => {
                if (!evt.target.files) return
                const ids = await addFiles(evt.target.files)
                evt.target.value = ''
                if (ids.length > 0) setSelectedId(ids[0])
              }}
            />
          </Flex>
          <Text textStyle="supporting" color="mutedForeground">
            也可以直接把圖片拖進頁面任何地方。
          </Text>

          {error && (
            <Text textStyle="supporting" color="destructive">
              {error}
            </Text>
          )}

          {selected ? (
            <Flex direction="column" gap={3}>
              <Flex align="center" gap={3}>
                {selected.processed && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={selected.processed.url}
                    alt={selected.name}
                    style={{
                      width: 56,
                      height: 56,
                      objectFit: 'contain',
                      filter: 'drop-shadow(0 3px 6px rgba(0,0,0,0.45))',
                    }}
                  />
                )}
                <Text textStyle="label" truncate>
                  {selected.name}
                </Text>
              </Flex>
              <Input
                size="sm"
                placeholder="標題(hover 時顯示)"
                value={selected.title}
                onChange={(evt) =>
                  updateSticker(selected.id, { title: evt.target.value })
                }
              />
              <Textarea
                size="sm"
                rows={3}
                placeholder="說明——這張貼紙的故事"
                value={selected.description}
                onChange={(evt) =>
                  updateSticker(selected.id, { description: evt.target.value })
                }
              />
              <Input
                size="sm"
                type="url"
                placeholder="連結(https://…,點貼紙會開啟)"
                value={selected.url}
                onChange={(evt) =>
                  updateSticker(selected.id, { url: evt.target.value })
                }
              />
              <Switch.Root
                size="sm"
                checked={selected.outline}
                onCheckedChange={(d) =>
                  reprocess(selected, {
                    outline: d.checked,
                    radius: selected.radius,
                  })
                }
              >
                <Switch.HiddenInput />
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
                <Switch.Label>白色描邊</Switch.Label>
              </Switch.Root>
              <SettingSlider
                label="圓角"
                value={selected.radius}
                min={0}
                max={50}
                step={1}
                format={(v) => `${v}%`}
                onChange={(v) => updateSticker(selected.id, { radius: v })}
                onChangeEnd={(v) =>
                  reprocess(selected, { outline: selected.outline, radius: v })
                }
              />
              <Button
                size="xs"
                variant="outline"
                colorPalette="red"
                onClick={() => removeSticker(selected.id)}
              >
                移除這張貼紙
              </Button>
            </Flex>
          ) : (
            stickers.length > 0 && (
              <Text textStyle="supporting" color="mutedForeground">
                點畫布上的貼紙來編輯它的故事、白邊與圓角。
              </Text>
            )
          )}
        </Flex>

        <Flex
          flex="1"
          order={{ base: 1, lg: 2 }}
          direction="column"
          minW={0}
          minH={0}
          p={{ base: 2, lg: 4 }}
          gap={3}
        >
          <Flex align="center" gap={3} wrap="wrap">
            <SegmentGroup.Root
              size="sm"
              value={mode}
              onValueChange={(d) => {
                if (d.value) handleModeChange(d.value as EditorMode)
              }}
            >
              <SegmentGroup.Indicator />
              <SegmentGroup.Item value="auto">
                <SegmentGroup.ItemText>自動排列</SegmentGroup.ItemText>
                <SegmentGroup.ItemHiddenInput />
              </SegmentGroup.Item>
              <SegmentGroup.Item value="manual">
                <SegmentGroup.ItemText>手動排列</SegmentGroup.ItemText>
                <SegmentGroup.ItemHiddenInput />
              </SegmentGroup.Item>
            </SegmentGroup.Root>
            {mode === 'auto' && (
              <>
                <Box w="120px" display={{ base: 'none', md: 'block' }}>
                  <SettingSlider
                    label="密度"
                    value={fillRatio}
                    min={0.3}
                    max={0.75}
                    step={0.05}
                    format={(v) => v.toFixed(2)}
                    onChange={setFillRatio}
                  />
                </Box>
                <Box w="120px" display={{ base: 'none', md: 'block' }}>
                  <SettingSlider
                    label="間距"
                    value={gap}
                    min={0}
                    max={16}
                    step={1}
                    format={(v) => `${v}px`}
                    onChange={setGap}
                  />
                </Box>
              </>
            )}
            <Button size="sm" variant="outline" onClick={reshuffle}>
              {mode === 'auto' ? '換一種排法' : '重新自動排列'}
            </Button>
            <Spacer />
            <Button
              size="sm"
              disabled={placements.length === 0 || busy}
              onClick={exportSheet}
            >
              匯出圖片
            </Button>
          </Flex>

          <Box position="relative" flex="1" minH={0}>
            <SheetCanvas
              placements={placements}
              urlById={urlById}
              nameById={nameById}
              mode={mode}
              bgColor={bgColor}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onMove={(id, cx, cy) =>
                setManual((current) => ({
                  ...current,
                  [id]: { ...current[id], cx, cy },
                }))
              }
              onTransformMove={onTransformMove}
              onTransformEnd={onTransformEnd}
              onDelete={removeSticker}
              selectionExtra={
                mode === 'auto' && selected ? (
                  <HStack
                    gap={1}
                    px={2}
                    py={1}
                    bg="rgba(15,13,17,0.92)"
                    borderWidth="1px"
                    borderColor="border"
                    borderRadius="full"
                    className="corner-round"
                    boxShadow="0 6px 18px rgba(0,0,0,0.5)"
                  >
                    {SIZE_TIERS.map((tier) => (
                      <Button
                        key={tier.label}
                        size="xs"
                        borderRadius="full"
                        className="corner-round"
                        variant={
                          selectedTier?.label === tier.label ? 'solid' : 'ghost'
                        }
                        onClick={() => setSizeTier(selected.id, tier.weight)}
                      >
                        {tier.label}
                      </Button>
                    ))}
                  </HStack>
                ) : undefined
              }
            />

            {/* Re-pack indicator: sizes changed, spiral is running. */}
            {layoutBusy && mode === 'auto' && readyStickers.length > 0 && (
              <Flex
                position="absolute"
                inset={0}
                align="center"
                justify="center"
                zIndex={6}
                pointerEvents="none"
              >
                <Spinner size="lg" color="primary" borderWidth="3px" />
              </Flex>
            )}

          </Box>

          <Flex justify="flex-end" align="center" gap={2}>
            <Text textStyle="supporting" color="mutedForeground">
              背景顏色
            </Text>
            <input
              type="color"
              value={bgColor}
              onChange={(evt) => setBgColor(evt.target.value)}
              style={{
                width: 30,
                height: 30,
                padding: 0,
                border: '1px solid var(--chakra-colors-border)',
                borderRadius: 8,
                background: 'transparent',
                cursor: 'pointer',
              }}
            />
          </Flex>
        </Flex>
      </Flex>

      {dragging && (
        <Flex
          position="fixed"
          inset={0}
          zIndex={100}
          align="center"
          justify="center"
          pointerEvents="none"
          bg="rgba(243,81,192,0.12)"
          backdropFilter="blur(2px)"
        >
          <Text textStyle="display" color="primary">
            放開,把貼紙貼上來 🩷
          </Text>
        </Flex>
      )}
    </Flex>
  )
}

export default Editor
