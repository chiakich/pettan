'use client'

import { Box } from '@chakra-ui/react'
import AuthMenu from '@/components/AuthMenu'

// Floating top-right badge for pages with no nav bar of their own (home,
// welcome, the full-bleed public sheet). The editor embeds AuthMenu directly
// in its header instead of using this.
const AuthStatus = ({
  name,
  image,
}: {
  name: string | null
  image: string | null
}) => (
  <Box position="fixed" top={4} right={4} zIndex={1000}>
    <AuthMenu name={name} image={image} />
  </Box>
)

export default AuthStatus
