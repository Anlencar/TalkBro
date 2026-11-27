import { Hash, Video, Volume2 } from "lucide-react";

// Módulo compartilhado (sem "use client") para poder ser usado tanto em
// Server Components quanto em Client Components.
export const CHANNEL_ICONS = { text: Hash, voice: Volume2, video: Video } as const;
