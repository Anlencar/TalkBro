"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ImagePlus, Rocket, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { customEmojiSrc } from "@/lib/chat/emojis";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { ServerSettingsData } from "@/services/server-settings-queries";
import { useAction } from "./use-action";

const MAX_BYTES = 512 * 1024;
const TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

/** Reduz imagens estáticas para 128 px (GIF fica como está, para continuar animado). */
async function prepare(file: File): Promise<Blob> {
  if (file.type === "image/gif") return file;
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 128 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Não foi possível processar a imagem."))), "image/png"),
  );
}

const nameFromFile = (n: string) =>
  n
    .replace(/\.[^.]+$/, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32) || "emoji";

export function EmojisTab({ data }: { data: ServerSettingsData }) {
  const supabase = getSupabaseBrowserClient();
  const { run, busy } = useAction();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const used = data.emojis.length;
  const full = used >= data.emojiLimit;

  const pick = (f: File | undefined) => {
    setError(null);
    if (!f) return;
    if (!TYPES.includes(f.type)) return setError("Use PNG, JPG, GIF ou WebP.");
    if (f.size > MAX_BYTES * 4) return setError("Imagem muito grande (máximo 2 MB antes de reduzir; GIF até 512 KB).");
    if (f.type === "image/gif" && f.size > MAX_BYTES) return setError("GIF animado precisa ter até 512 KB.");
    setFile(f);
    setName(nameFromFile(f.name));
  };

  const upload = () =>
    run(
      "upload",
      async () => {
        if (!file) throw new Error("Escolha uma imagem.");
        if (!/^[a-zA-Z0-9_]{2,32}$/.test(name)) throw new Error("O nome precisa ter de 2 a 32 letras, números ou _.");
        const blob = await prepare(file);
        if (blob.size > MAX_BYTES) throw new Error("A imagem ficou maior que 512 KB.");
        const id = crypto.randomUUID();
        const ins = await supabase
          .from("server_emojis")
          .insert({ id, server_id: data.server.id, name, animated: file.type === "image/gif" });
        if (ins.error) return ins;
        const up = await supabase.storage
          .from("emojis")
          .upload(id, blob, { contentType: file.type === "image/gif" ? "image/gif" : "image/png", cacheControl: "31536000" });
        if (up.error) {
          await supabase.from("server_emojis").delete().eq("id", id);
          throw new Error("Falha ao enviar a imagem do emoji.");
        }
        setFile(null);
        setName("");
        if (input.current) input.current.value = "";
      },
      "Emoji adicionado!",
    );

  const remove = (id: string, emojiName: string) => {
    if (!window.confirm(`Excluir o emoji :${emojiName}:? Mensagens antigas vão mostrar uma imagem quebrada.`)) return;
    void run(
      `del:${id}`,
      async () => {
        await supabase.storage.from("emojis").remove([id]);
        return await supabase.from("server_emojis").delete().eq("id", id);
      },
      "Emoji excluído.",
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-extrabold">Emojis</h2>
        <p className="text-sm text-muted">
          Emojis do servidor podem ser usados por todos os membros, digitando <code className="rounded bg-surface-2 px-1">:nome:</code>{" "}
          ou pelo seletor de emojis. GIF animado é aceito.
        </p>
      </div>

      <div className="rounded-3xl border border-line bg-surface p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">
            {used} de {data.emojiLimit} emojis
          </p>
          <Link href="?tab=boosts" className="flex items-center gap-1 text-xs font-semibold text-accent hover:underline">
            <Rocket className="h-3.5 w-3.5" /> Mais espaço com impulsos
          </Link>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-surface-2">
          <div
            className="h-full rounded-full bg-gradient-to-r from-accent to-accent-strong"
            style={{ width: `${Math.min(100, (used / data.emojiLimit) * 100)}%` }}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={full}
            className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-line bg-surface-2 text-faint transition hover:border-accent hover:text-accent disabled:opacity-40"
            aria-label="Escolher imagem"
          >
            {file ? (
              // eslint-disable-next-line @next/next/no-img-element -- prévia local
              <img src={URL.createObjectURL(file)} alt="" className="h-12 w-12 object-contain" />
            ) : (
              <ImagePlus className="h-6 w-6" />
            )}
          </button>
          <input ref={input} type="file" accept={TYPES.join(",")} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          <label className="flex min-w-48 flex-1 flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wide text-faint">Nome</span>
            <span className="flex items-center rounded-xl border border-line bg-surface-2 px-3 focus-within:border-accent">
              <span className="text-faint">:</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 32))}
                placeholder="nome_do_emoji"
                className="h-10 flex-1 bg-transparent px-1 text-sm outline-none"
              />
              <span className="text-faint">:</span>
            </span>
          </label>
          <Button onClick={() => void upload()} loading={busy === "upload"} disabled={!file || full}>
            Adicionar emoji
          </Button>
        </div>
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
        {full && <p className="mt-2 text-sm text-warning">Limite atingido. Impulsione o servidor para liberar mais espaço.</p>}
      </div>

      {data.emojis.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {data.emojis.map((e) => (
            <li key={e.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- emoji do servidor */}
              <img src={customEmojiSrc(e.id)} alt="" className="h-9 w-9 object-contain" loading="lazy" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono text-sm">:{e.name}:</p>
                <p className="truncate text-xs text-faint">
                  por {e.creator ? e.creator.display_name || e.creator.username : "alguém"}
                  {e.animated ? " · animado" : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => remove(e.id, e.name)}
                disabled={busy === `del:${e.id}`}
                className="rounded-lg p-2 text-faint hover:bg-danger/10 hover:text-danger"
                aria-label={`Excluir :${e.name}:`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
