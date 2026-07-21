'use client'

import { Box, Menu, Text } from '@chakra-ui/react'
import { logout } from '@/lib/server/actions'

// Fixed on every page (incl. the full-bleed public sheet), so a high z-index
// and pointerEvents scoping are needed to sit above page-specific overlays.
const AuthStatus = ({
  name,
  image,
}: {
  name: string | null
  image: string | null
}) => {
  const initial = (name ?? '?').trim().charAt(0).toUpperCase() || '?'

  return (
    <Box
      position="fixed"
      top={4}
      right={4}
      zIndex={1000}
      pointerEvents="none"
    >
      <Menu.Root positioning={{ placement: 'bottom-end' }}>
        <Menu.Trigger asChild>
          <Box
            as="button"
            w="40px"
            h="40px"
            borderRadius="full"
            className="corner-round"
            overflow="hidden"
            borderWidth="1px"
            borderColor="border"
            boxShadow="med"
            bg="card"
            display="flex"
            alignItems="center"
            justifyContent="center"
            cursor="pointer"
            pointerEvents="auto"
          >
            {image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={image}
                alt={name ?? '使用者頭像'}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <Text textStyle="label" color="foreground">
                {initial}
              </Text>
            )}
          </Box>
        </Menu.Trigger>
        <Menu.Positioner pointerEvents="auto">
          <Menu.Content minW="10rem">
            {name && (
              <Box px={2} py={1.5}>
                <Text textStyle="supporting" color="mutedForeground" truncate>
                  {name}
                </Text>
              </Box>
            )}
            <Menu.Item
              value="logout"
              onSelect={() => {
                logout()
              }}
            >
              登出
            </Menu.Item>
          </Menu.Content>
        </Menu.Positioner>
      </Menu.Root>
    </Box>
  )
}

export default AuthStatus
