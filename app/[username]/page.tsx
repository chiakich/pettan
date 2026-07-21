import { Box, Flex, Heading, Text } from '@chakra-ui/react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import AuthStatus from '@/components/AuthStatus'
import SheetView from '@/components/SheetView'
import { isLocalMode } from '@/lib/server/env'
import { getSheet } from '@/lib/server/store'
import { getViewer } from '@/lib/server/viewer'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ username: string }> }

const loadSheet = async (username: string) => {
  if (!/^[a-z0-9][a-z0-9-]{1,30}$/.test(username)) return null
  if (isLocalMode()) return getSheet(username)
  try {
    const { getSheetFromDb } = await import('@/lib/server/sheets')
    return await getSheetFromDb(username)
  } catch {
    // DB unreachable/unconfigured reads as "no such sheet".
    return null
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params
  const sheet = await loadSheet(username)
  if (!sheet) return {}
  return {
    title: `${sheet.title || sheet.handle} - pettan ぺったん`,
    description: `${sheet.handle} 的貼紙自介`,
  }
}

export default async function UserSheetPage({ params }: Props) {
  const { username } = await params
  const sheet = await loadSheet(username)
  if (!sheet) notFound()
  const viewer = await getViewer()

  return (
    <Box
      position="fixed"
      inset={0}
      style={{ backgroundColor: sheet.bgColor || '#000000' }}
    >
      {viewer.mode === 'user' && (
        <AuthStatus name={viewer.name} image={viewer.image} />
      )}
      <SheetView sheet={sheet} />
      <Flex
        position="absolute"
        top={0}
        left={0}
        right={0}
        px={5}
        py={4}
        align="baseline"
        gap={3}
        pointerEvents="none"
        style={{
          background:
            'linear-gradient(to bottom, rgba(0,0,0,0.45), transparent)',
        }}
      >
        <Heading textStyle="heading" color="white">
          {sheet.title || sheet.handle}
        </Heading>
        <Text textStyle="supporting" color="whiteAlpha.700">
          @{sheet.handle}
        </Text>
      </Flex>
      <Text
        position="absolute"
        bottom={3}
        right={4}
        textStyle="supporting"
        color="whiteAlpha.700"
        style={{ textShadow: '0 1px 4px rgba(0,0,0,0.6)' }}
      >
        made with{' '}
        <Link href="/" style={{ textDecoration: 'underline', pointerEvents: 'auto' }}>
          pettan ぺったん
        </Link>
      </Text>
    </Box>
  )
}
