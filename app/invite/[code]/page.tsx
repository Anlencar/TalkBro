import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Users } from "lucide-react";
import { AcceptInviteButton } from "@/components/servers/accept-invite-button";
import { createSupabaseServerClient, getCurrentUser } from "@/lib/supabase/server";
import { initials } from "@/lib/utils";

export const metadata: Metadata = { title: "Convite" };

interface Preview {
  server_id: string;
  name: string;
  description: string | null;
  icon_url: string | null;
  banner_url: string | null;
  member_count: number;
  is_valid: boolean;
  already_member: boolean;
}

export default async function InvitePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const safeCode = /^[A-Za-z0-9]{4,32}$/.test(code) ? code : null;

  const supabase = await createSupabaseServerClient();
  const user = await getCurrentUser();
  const { data } = safeCode ? await supabase.rpc("get_invite_preview", { p_code: safeCode }) : { data: null };
  const invite = (Array.isArray(data) ? data[0] : null) as Preview | null;

  if (invite?.already_member) redirect(`/servers/${invite.server_id}`);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg p-5">
      <div className="w-full max-w-sm overflow-hidden rounded-3xl border border-line bg-surface text-center shadow-2xl animate-slide-up">
        <div className="relative h-24 bg-gradient-to-br from-accent/70 to-accent-strong/20">
          {invite?.banner_url && <Image src={invite.banner_url} alt="" fill className="object-cover" unoptimized />}
        </div>
        <div className="px-6 pb-7">
          {invite ? (
            <>
              <span className="-mt-10 mx-auto flex h-20 w-20 items-center justify-center overflow-hidden rounded-3xl border-4 border-surface bg-surface-2 text-xl font-bold">
                {invite.icon_url ? (
                  <Image src={invite.icon_url} alt="" width={80} height={80} className="h-full w-full object-cover" unoptimized />
                ) : (
                  initials(invite.name)
                )}
              </span>
              <p className="mt-4 text-sm text-muted">Você foi convidado para</p>
              <h1 className="font-display text-2xl font-extrabold">{invite.name}</h1>
              {invite.description && <p className="mt-2 text-sm text-muted">{invite.description}</p>}
              <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-muted">
                <Users className="h-4 w-4" /> {invite.member_count} membros
              </p>
              <div className="mt-6">
                {!invite.is_valid ? (
                  <p className="rounded-xl bg-danger/10 p-3 text-sm text-danger">Este convite expirou ou atingiu o limite de usos.</p>
                ) : user ? (
                  <AcceptInviteButton code={safeCode!} />
                ) : (
                  <Link
                    href={`/login?next=${encodeURIComponent(`/invite/${safeCode}`)}`}
                    className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-accent font-semibold text-white hover:bg-accent-strong"
                  >
                    Entrar para aceitar
                  </Link>
                )}
              </div>
            </>
          ) : (
            <>
              <Image
                src="/images/branding/talkbro-mascot-head.png"
                alt=""
                width={80}
                height={80}
                className="-mt-10 mx-auto rounded-3xl border-4 border-surface"
              />
              <h1 className="mt-4 font-display text-2xl font-extrabold">Convite inválido</h1>
              <p className="mt-2 text-sm text-muted">Este convite não existe ou foi removido.</p>
              <Link href="/home" className="mt-6 inline-block text-sm font-semibold text-accent hover:underline">
                Ir para o TalkBro
              </Link>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
