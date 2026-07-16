'use client'

import { Box, Button, Flex, Heading, Input, Text } from '@chakra-ui/react'
import { useEffect, useState } from 'react'
import { validateHandle } from '@/lib/handle'

type Availability = 'idle' | 'checking' | 'ok' | 'taken' | 'invalid'

const UsernameSetup = ({ suggestion }: { suggestion?: string }) => {
  const [value, setValue] = useState(suggestion ?? '')
  const [state, setState] = useState<Availability>('idle')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handle = validateHandle(value)

  // Debounced availability check against the server.
  useEffect(() => {
    if (value === '') return setState('idle')
    if (!handle) return setState('invalid')
    setState('checking')
    const ctrl = new AbortController()
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/username?u=${encodeURIComponent(handle)}`, {
          signal: ctrl.signal,
        })
        const data = await res.json()
        setState(data.available ? 'ok' : 'taken')
      } catch {
        // Aborted or offline; leave the state as-is.
      }
    }, 350)
    return () => {
      ctrl.abort()
      clearTimeout(t)
    }
  }, [value, handle])

  const submit = async () => {
    if (!handle || state !== 'ok') return
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch('/api/username', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: handle }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        setError(data?.error ?? '設定失敗,再試一次')
        setState('taken')
        return
      }
      window.location.href = '/me'
    } catch {
      setError('設定失敗,再試一次')
    } finally {
      setSubmitting(false)
    }
  }

  const hint = {
    idle: '2–31 字,小寫英數與 -',
    checking: '檢查中…',
    ok: '可以使用 🩷',
    taken: '這個名稱已經被使用了',
    invalid: '只能用小寫英數與 -,開頭不能是 -',
  }[state]

  return (
    <Flex minH="100dvh" align="center" justify="center" px={6}>
      <Box maxW="md" w="100%" textAlign="center">
        <Heading textStyle="display" fontSize={{ base: '3xl', md: '4xl' }} mb={3}>
          選一個你的網址名稱
        </Heading>
        <Text color="mutedForeground" mb={8}>
          這會是你的貼紙自介頁網址,之後無法更改。
        </Text>
        <Flex
          align="center"
          gap={1}
          px={3}
          py={1}
          borderWidth="1px"
          borderColor="border"
          borderRadius="control"
          className="corner-round"
        >
          <Text color="mutedForeground" whiteSpace="nowrap">
            pettan.chiaki.ch/
          </Text>
          <Input
            variant="flushed"
            border="none"
            placeholder="your-name"
            value={value}
            autoFocus
            onChange={(evt) => setValue(evt.target.value.toLowerCase().trim())}
            onKeyDown={(evt) => evt.key === 'Enter' && submit()}
          />
        </Flex>
        <Text
          textStyle="supporting"
          mt={2}
          textAlign="left"
          color={
            state === 'ok'
              ? 'primary'
              : state === 'taken' || state === 'invalid'
                ? 'destructive'
                : 'mutedForeground'
          }
        >
          {error ?? hint}
        </Text>
        <Button
          mt={8}
          size="lg"
          w="100%"
          borderRadius="full"
          className="corner-round"
          disabled={state !== 'ok' || submitting}
          onClick={submit}
        >
          {submitting ? '設定中…' : '就用這個名稱 →'}
        </Button>
      </Box>
    </Flex>
  )
}

export default UsernameSetup
