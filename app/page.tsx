import { Box, Button, Heading, Text } from "@chakra-ui/react";
import Link from "next/link";
import AuthStatus from "@/components/AuthStatus";
import { getViewer } from "@/lib/server/viewer";

export const dynamic = "force-dynamic";

const glow = (color: string) =>
  `radial-gradient(circle, ${color} 0%, transparent 70%)`;

const FloatingEmoji = ({
  children,
  top,
  left,
  right,
  bottom,
  rotate,
  size = "3xl",
}: {
  children: string;
  top?: string;
  left?: string;
  right?: string;
  bottom?: string;
  rotate: number;
  size?: string;
}) => (
  <Text
    position="absolute"
    top={top}
    left={left}
    right={right}
    bottom={bottom}
    fontSize={size}
    transform={`rotate(${rotate}deg)`}
    aria-hidden
    userSelect="none"
    filter="drop-shadow(0 4px 10px rgba(0,0,0,0.5))"
  >
    {children}
  </Text>
);

// Kicks off Google OAuth and lands the user in the editor afterwards.
async function loginWithGoogle() {
  "use server";
  const { signIn } = await import("@/auth");
  await signIn("google", { redirectTo: "/me" });
}

export default async function Home() {
  const viewer = await getViewer();
  const loggedIn = viewer.mode === "local" || viewer.mode === "user";

  return (
    <Box
      position="relative"
      overflow="hidden"
      minH="100dvh"
      display="flex"
      alignItems="center"
      justifyContent="center"
    >
      {viewer.mode === "user" && (
        <AuthStatus name={viewer.name} image={viewer.image} />
      )}
      {/* candy glows on the black stage */}
      <Box
        position="absolute"
        top="-140px"
        left="-100px"
        w="480px"
        h="480px"
        opacity={0.45}
        filter="blur(70px)"
        style={{ background: glow("#F351C0") }}
      />
      <Box
        position="absolute"
        bottom="-160px"
        right="-80px"
        w="520px"
        h="520px"
        opacity={0.35}
        filter="blur(80px)"
        style={{ background: glow("#9081FF") }}
      />
      <Box
        position="absolute"
        top="24%"
        right="16%"
        w="240px"
        h="240px"
        opacity={0.3}
        filter="blur(60px)"
        style={{ background: glow("#6FF4FF") }}
      />

      <Box position="relative" maxW="2xl" px={6} textAlign="center">
        <FloatingEmoji top="-64px" left="4%" rotate={-14}>
          🎀
        </FloatingEmoji>
        <FloatingEmoji top="-40px" right="8%" rotate={10}>
          ⭐
        </FloatingEmoji>
        <FloatingEmoji bottom="-56px" left="14%" rotate={8}>
          🍓
        </FloatingEmoji>
        <FloatingEmoji bottom="-32px" right="16%" rotate={-10} size="2xl">
          ✨
        </FloatingEmoji>

        <Heading textStyle="display" fontSize={{ base: "5xl", md: "6xl" }} mb={5}>
          pettan{" "}
          <Text
            as="span"
            style={{
              backgroundImage:
                "linear-gradient(115deg, #F8C6E9, #F351C0 45%, #9081FF)",
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              color: "transparent",
            }}
          >
            ぺったん
          </Text>
        </Heading>
        <Text color="mutedForeground" fontSize="lg" lineHeight="relaxed" mb={10}>
          上傳你的貼紙,自動排出一頁密密麻麻的貼紙自介。
          <br />
          像筆電背蓋一樣,把你是誰貼出來。
        </Text>

        {loggedIn ? (
          <Button
            asChild
            size="xl"
            px={10}
            borderRadius="full"
            className="corner-round"
          >
            <Link href="/me">開始製作 🩷</Link>
          </Button>
        ) : (
          <form action={loginWithGoogle}>
            <Button
              type="submit"
              size="xl"
              px={10}
              borderRadius="full"
              className="corner-round"
            >
              使用 Google 登入,開始製作 🩷
            </Button>
          </form>
        )}
      </Box>
    </Box>
  );
}
