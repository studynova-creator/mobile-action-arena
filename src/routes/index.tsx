import { createFileRoute } from "@tanstack/react-router";

import GameArena from "@/components/game/GameArena";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "The Ashen Keep — DOS Fantasy Shooter" },
      {
        name: "description",
        content: "Enter one haunted DOS-era fantasy level, wield three spell weapons, and break the curse of the Fallen Star.",
      },
      { property: "og:title", content: "The Ashen Keep — DOS Fantasy Shooter" },
      {
        property: "og:description",
        content: "A single-level first-person fantasy shooter inspired by classic DOS games.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return <GameArena />;
}
