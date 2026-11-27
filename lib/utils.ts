import { clsx, type ClassValue } from "clsx";

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

/** Iniciais para avatares/ícones sem imagem */
export function initials(name: string, max = 2) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, max)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

export function displayNameOf(p: { display_name: string | null; username: string }) {
  return p.display_name || p.username;
}
