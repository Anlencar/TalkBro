import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TalkBro",
    short_name: "TalkBro",
    description: "Converse. Faça amigos. Seja parte da comunidade!",
    start_url: "/home",
    display: "standalone",
    background_color: "#0b0a12",
    theme_color: "#8b5cf6",
    icons: [
      { src: "/images/branding/talkbro-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/images/branding/talkbro-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
