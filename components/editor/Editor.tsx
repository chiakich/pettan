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
import AuthMenu from '@/components/AuthMenu'
import SettingSlider from './SettingSlider'
import SheetCanvas from './SheetCanvas'
import {
  isEditable,
  type EditorMode,
  type EditorSticker,
  type InitialSheet,
  type ManualPlacement,
} from './types'
import { ARTBOARD_W, ARTBOARD_H } from '@/lib/constants'
import { makeDemoImages } from '@/lib/demo'
import {
  clearDraft,
  loadDraft,
  saveDraft,
  type Draft,
  type DraftSticker,
} from '@/lib/draft'
import { downloadBlob, renderSheetImage } from '@/lib/export'
import { loadImage } from '@/lib/images'
import { computeLayout, type Placement } from '@/lib/layout'
import { publishSheet, type PublishProgress } from '@/lib/publish'
import { imageSig, MAX_FILE_BYTES, processSticker } from '@/lib/stickerize'

// Auto mode offers five size tiers instead of free scaling; the layout
// re-packs immediately after picking one. Weights are area-relative, so the
// on-screen edge ratio across XS–XL is roughly 1 : 1.5 : 2.4 : 3.8 : 5.8.
const SIZE_TIERS = [
  { label: 'XS', weight: 25 },
  { label: 'S', weight: 60 },
  { label: 'M', weight: 150 },
  { label: 'L', weight: 360 },
  { label: 'XL', weight: 850 },
]

// Fine-tune step between tiers; ~6 clicks span one tier (ratio ≈ 2.4×).
const WEIGHT_NUDGE = 1.15
const MIN_TIER_WEIGHT = SIZE_TIERS[0].weight
const MAX_TIER_WEIGHT = SIZE_TIERS[SIZE_TIERS.length - 1].weight

const nearestTier = (weight: number) =>
  SIZE_TIERS.reduce((best, tier) =>
    Math.abs(Math.log(weight / tier.weight)) <
    Math.abs(Math.log(weight / best.weight))
      ? tier
      : best
  )

const displayUrl = (s: EditorSticker) =>
  s.processed?.url ?? s.remote?.publicUrl ?? ''

const defaultManualPlacement = (
  size: { width: number; height: number },
  rotation: number
): ManualPlacement => {
  const scale = 200 / Math.max(size.width, size.height)
  return {
    cx: ARTBOARD_W / 2,
    cy: ARTBOARD_H / 2,
    baseW: size.width * scale,
    baseH: size.height * scale,
    scale: 1,
    rotation,
  }
}

const randomTilt = () => (Math.random() * 2 - 1) * 12

const Editor = ({
  localMode,
  initial,
  username,
  authName,
  authImage,
}: {
  localMode: boolean
  initial?: InitialSheet | null
  // When set (a logged-in user), the URL slug is fixed to the username and the
  // free handle input is hidden.
  username?: string | null
  // Logged-in user's profile, shown as an avatar/menu in the header.
  authName?: string | null
  authImage?: string | null
}) => {
  // Only a sheet with no prior publish counts as "發布" — once it exists in
  // the DB, every subsequent save is an "更新".
  const hasPublished = initial != null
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
  const [doneLayoutKey, setDoneLayoutKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [handle, setHandle] = useState('')
  const [publishBusy, setPublishBusy] = useState(false)
  const [publishStatus, setPublishStatus] = useState<string | null>(null)
  const [publishedUrl, setPublishedUrl] = useState<string | null>(null)
  const [hydrated, setHydrated] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const replaceInputRef = useRef<HTMLInputElement>(null)
  const stickersRef = useRef<EditorSticker[]>(stickers)
  // Synced via effect (before the layout effect below) so layout reads the
  // latest list without depending on `stickers` and re-packing every edit.
  useEffect(() => {
    stickersRef.current = stickers
  }, [stickers])
  // Guards against out-of-order re-process results per sticker.
  const processRuns = useRef(new Map<string, number>())
  // Baseline scale for the current manual resize gesture.
  const transformBase = useRef<{ id: string; manualScale: number } | null>(null)

  const scheduleLayout = useCallback(() => setLayoutTick((t) => t + 1), [])

  const runLayout = useCallback(
    async (items: EditorSticker[], layoutSeed: number) => {
      const ready = items.filter((s) => displayUrl(s))
      if (ready.length === 0) return []
      const images = await Promise.all(ready.map((s) => loadImage(displayUrl(s))))
      return computeLayout(
        ready.map((s, i) => ({
          id: s.id,
          image: images[i],
          width: s.width,
          height: s.height,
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

  // Busy = the current layout inputs haven't produced a result yet; deriving
  // it avoids a synchronous setState inside the effect.
  const layoutKey = `${layoutTick}:${seed}:${fillRatio}:${gap}`
  const layoutBusy = layoutKey !== doneLayoutKey

  useEffect(() => {
    let cancelled = false
    runLayout(stickersRef.current, seed).then((placements) => {
      if (cancelled) return
      setAutoPlacements(placements)
      setDoneLayoutKey(layoutKey)
    })
    return () => {
      cancelled = true
    }
  }, [layoutKey, seed, runLayout])

  const readyStickers = stickers.filter((s) => displayUrl(s))
  const urlById = new Map(readyStickers.map((s) => [s.id, displayUrl(s)] as const))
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
            setError(`${item.name}:檔案超過 5MB 上限`)
            continue
          }
          const id = crypto.randomUUID()
          let processed
          try {
            processed = await processSticker(item.blob, {
              outline: true,
              radius: 0,
            })
          } catch {
            setError(`${item.name}:無法讀取這張圖片`)
            continue
          }
          const rotation = randomTilt()
          const sticker: EditorSticker = {
            id,
            name: item.name,
            title: '',
            description: '',
            url: '',
            rotation,
            original: item.blob,
            weight: item.weight ?? 150,
            outline: true,
            radius: 0,
            processed,
            width: processed.width,
            height: processed.height,
            remote: null,
            uploadedSig: null,
          }
          setStickers((current) => [...current, sticker])
          if (mode === 'manual') {
            setManual((current) => ({
              ...current,
              [id]: defaultManualPlacement(processed, rotation),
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

  // --- Draft persistence (IndexedDB) -------------------------------------

  // Restore the working sheet from this device, or fall back to the published
  // sheet (as online-only stickers) when there's no local draft.
  useEffect(() => {
    let cancelled = false
    const hydrate = async () => {
      const draft = localMode ? null : await loadDraft()
      const source = draft ?? (initial ? draftFromInitial(initial) : null)
      if (cancelled || !source) {
        setHydrated(true)
        return
      }
      const restored: EditorSticker[] = []
      for (const d of source.stickers) {
        let processed = null
        let width = d.width
        let height = d.height
        if (d.original) {
          try {
            processed = await processSticker(d.original, {
              outline: d.outline,
              radius: d.radius / 100,
            })
            width = processed.width
            height = processed.height
          } catch {
            continue
          }
        } else if (!d.remotePublicUrl) {
          continue
        }
        restored.push({
          id: d.id,
          name: d.name,
          title: d.title,
          description: d.description,
          url: d.url,
          rotation: d.rotation,
          original: d.original,
          weight: d.weight,
          outline: d.outline,
          radius: d.radius,
          processed,
          width,
          height,
          remote:
            d.remoteKey && d.remotePublicUrl
              ? { key: d.remoteKey, publicUrl: d.remotePublicUrl }
              : null,
          uploadedSig: d.uploadedSig,
        })
      }
      if (cancelled) return
      setStickers(restored)
      setManual(source.manual)
      setMode(source.mode)
      setFillRatio(source.fillRatio)
      setGap(source.gap)
      setSeed(source.seed)
      setBgColor(source.bgColor)
      if (!username) setHandle(source.handle)
      setHydrated(true)
      scheduleLayout()
    }
    hydrate()
    return () => {
      cancelled = true
    }
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toDraft = useCallback(
    (items: EditorSticker[]): Draft => ({
      mode,
      fillRatio,
      gap,
      seed,
      bgColor,
      handle: username ?? handle,
      manual,
      updatedAt: Date.now(),
      stickers: items.map((s) => ({
        id: s.id,
        name: s.name,
        title: s.title,
        description: s.description,
        url: s.url,
        rotation: s.rotation,
        weight: s.weight,
        outline: s.outline,
        radius: s.radius,
        original: s.original,
        remoteKey: s.remote?.key ?? null,
        remotePublicUrl: s.remote?.publicUrl ?? null,
        uploadedSig: s.uploadedSig,
        width: s.width,
        height: s.height,
      })),
    }),
    [mode, fillRatio, gap, seed, bgColor, handle, username, manual]
  )

  // Debounced autosave. Skipped until the initial hydrate finishes so we never
  // clobber a good draft with the empty initial state.
  useEffect(() => {
    if (!hydrated || localMode) return
    const t = setTimeout(() => {
      if (stickers.length === 0) {
        clearDraft().catch(() => {})
      } else {
        saveDraft(toDraft(stickers)).catch(() => {})
      }
    }, 700)
    return () => clearTimeout(t)
  }, [hydrated, localMode, stickers, toDraft])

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
  // Online-only stickers have no original and can't be re-processed.
  const reprocess = async (
    sticker: EditorSticker,
    patch: { outline: boolean; radius: number }
  ) => {
    if (!sticker.original) return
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
      updateSticker(sticker.id, {
        processed,
        width: processed.width,
        height: processed.height,
      })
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

  // Swaps a sticker's source image while keeping its title/description/link
  // and placement. Clearing remote/uploadedSig forces a re-upload next
  // publish; the old key drops out of the sheet's key set then, so the
  // server's existing reconcile removes it from R2 — the published page
  // must keep showing the old image until that publish actually happens.
  const replaceImage = async (sticker: EditorSticker, file: File) => {
    if (file.size > MAX_FILE_BYTES) {
      setError(`${file.name}:檔案超過 5MB 上限`)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const processed = await processSticker(file, {
        outline: sticker.outline,
        radius: sticker.radius / 100,
      })
      const previousUrl = sticker.processed?.url
      updateSticker(sticker.id, {
        original: file,
        processed,
        width: processed.width,
        height: processed.height,
        remote: null,
        uploadedSig: null,
      })
      if (previousUrl) URL.revokeObjectURL(previousUrl)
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
      setError(`${file.name}:無法讀取這張圖片`)
    } finally {
      setBusy(false)
    }
  }

  // A remote sticker isn't deleted from R2 here — it's still live on the
  // published page until the next publish, whose reconcile drops it once
  // it's no longer in the saved key set.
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

  // Auto mode: weight drives both size and centrality (heavier packs first,
  // nearer the middle), so fine-tuning weight nudges a sticker in/out.
  const nudgeWeight = (id: string, dir: -1 | 1) => {
    setStickers((current) =>
      current.map((s) =>
        s.id === id
          ? {
              ...s,
              weight: Math.min(
                MAX_TIER_WEIGHT,
                Math.max(MIN_TIER_WEIGHT, s.weight * WEIGHT_NUDGE ** dir)
              ),
            }
          : s
      )
    )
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
    setPublishStatus('準備中…')
    const describe = (p: PublishProgress) => {
      if (p.phase === 'upload')
        setPublishStatus(
          p.total > 0 ? `上傳貼紙 ${p.done}/${p.total}…` : '整理貼紙…'
        )
      else if (p.phase === 'save') setPublishStatus('儲存貼紙簿…')
      else setPublishStatus('完成,前往你的頁面…')
    }
    try {
      const { url, uploaded } = await publishSheet(
        {
          handle: username ?? handle,
          mode,
          fillRatio,
          gap,
          seed,
          bgColor,
          stickers,
          placements,
        },
        describe
      )
      // Persist the (possibly new) keys before navigating away so a return to
      // /me on this device reuses them instead of re-uploading.
      const next = stickers.map((s) => {
        const ref = uploaded.get(s.id)
        return ref
          ? {
              ...s,
              remote: { key: ref.key, publicUrl: ref.publicUrl },
              uploadedSig: ref.sig,
            }
          : s
      })
      setStickers(next)
      if (!localMode && next.length > 0) {
        await saveDraft(toDraft(next)).catch(() => {})
      }
      setPublishedUrl(url)
      window.location.href = url
    } catch (e) {
      setError(
        e instanceof Error ? e.message : hasPublished ? '更新失敗' : '發佈失敗'
      )
      setPublishStatus(null)
    } finally {
      setPublishBusy(false)
    }
  }

  const selected = stickers.find((s) => s.id === selectedId) ?? null
  const selectedTier = selected ? nearestTier(selected.weight) : null
  const selectedEditable = selected ? isEditable(selected) : false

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
          {username ? (
            <Text textStyle="supporting" color="mutedForeground">
              pettan.chiaki.ch/
              <Text as="span" color="foreground">
                {username}
              </Text>
            </Text>
          ) : (
            <Input
              size="sm"
              w="150px"
              placeholder="你的網址名稱"
              value={handle}
              onChange={(evt) =>
                setHandle(evt.target.value.toLowerCase().trim())
              }
            />
          )}
          <Button
            size="sm"
            disabled={
              publishBusy ||
              (username ?? handle) === '' ||
              placements.length === 0
            }
            onClick={handlePublish}
          >
            {publishBusy
              ? publishStatus ?? (hasPublished ? '更新中…' : '發佈中…')
              : hasPublished
                ? '更新'
                : '發佈'}
          </Button>
          {publishedUrl && (
            <Link href={publishedUrl} target="_blank" color="primary">
              {publishedUrl} ↗
            </Link>
          )}
        </HStack>
        {authName !== undefined && (
          <AuthMenu name={authName} image={authImage ?? null} />
        )}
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
                {displayUrl(selected) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={displayUrl(selected)}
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
              {selectedEditable ? (
                <>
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
                      reprocess(selected, {
                        outline: selected.outline,
                        radius: v,
                      })
                    }
                  />
                </>
              ) : (
                <Text textStyle="supporting" color="mutedForeground">
                  貼紙上傳後無法再次編輯。
                </Text>
              )}
              <Button
                size="xs"
                variant="outline"
                onClick={() => replaceInputRef.current?.click()}
              >
                替換圖片
              </Button>
              <input
                ref={replaceInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={async (evt) => {
                  const file = evt.target.files?.[0]
                  evt.target.value = ''
                  if (file && selected) await replaceImage(selected, file)
                }}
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
                  <Flex direction="column" gap={1} align="center">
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
                            selectedTier?.label === tier.label
                              ? 'solid'
                              : 'ghost'
                          }
                          onClick={() => setSizeTier(selected.id, tier.weight)}
                        >
                          {tier.label}
                        </Button>
                      ))}
                    </HStack>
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
                      <Button
                        size="xs"
                        variant="ghost"
                        borderRadius="full"
                        className="corner-round"
                        disabled={selected.weight <= MIN_TIER_WEIGHT}
                        onClick={() => nudgeWeight(selected.id, -1)}
                      >
                        − 變小外移
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        borderRadius="full"
                        className="corner-round"
                        disabled={selected.weight >= MAX_TIER_WEIGHT}
                        onClick={() => nudgeWeight(selected.id, 1)}
                      >
                        變大內移 +
                      </Button>
                    </HStack>
                  </Flex>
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

      {publishBusy && (
        <Flex
          position="fixed"
          inset={0}
          zIndex={200}
          direction="column"
          align="center"
          justify="center"
          gap={4}
          bg="rgba(0,0,0,0.6)"
          backdropFilter="blur(3px)"
        >
          <Spinner size="xl" color="primary" borderWidth="4px" />
          <Text textStyle="label" color="white">
            {publishStatus ?? (hasPublished ? '更新中…' : '發佈中…')}
          </Text>
        </Flex>
      )}
    </Flex>
  )
}

// A published sheet becomes a draft-shaped source of online-only stickers.
const draftFromInitial = (initial: InitialSheet): Draft => ({
  mode: initial.mode,
  fillRatio: initial.fillRatio,
  gap: initial.gap,
  seed: initial.seed,
  bgColor: initial.bgColor,
  handle: initial.handle,
  manual: Object.fromEntries(
    initial.stickers.map((s) => [
      s.key,
      {
        cx: s.cx,
        cy: s.cy,
        baseW: s.renderW,
        baseH: s.renderH,
        scale: 1,
        rotation: s.rotation,
      },
    ])
  ),
  updatedAt: Date.now(),
  stickers: initial.stickers.map(
    (s): DraftSticker => ({
      id: s.key,
      name: s.title || 'sticker',
      title: s.title,
      description: s.description,
      url: s.url,
      rotation: s.rotation,
      weight: s.weight,
      outline: s.outline,
      radius: s.radius,
      original: null,
      remoteKey: s.key,
      remotePublicUrl: s.publicUrl,
      uploadedSig: imageSig(s.outline, s.radius),
      width: s.width,
      height: s.height,
    })
  ),
})

export default Editor
