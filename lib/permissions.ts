/**
 * Espelho do enum public.permission. A verificação real acontece no banco
 * (RLS + funções SQL); aqui usamos apenas para decidir o que exibir na UI.
 */
export const PERMISSIONS = [
  "administrator",
  "manage_server",
  "manage_channels",
  "manage_roles",
  "manage_messages",
  "kick_members",
  "ban_members",
  "mute_members",
  "create_invites",
  "view_audit_log",
  "view_channel",
  "send_messages",
  "attach_files",
  "add_reactions",
  "mention_everyone",
  "pin_messages",
  "connect_voice",
  "speak",
  "video",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const PERMISSION_LABELS: Record<Permission, { label: string; description: string }> = {
  administrator: { label: "Administrador", description: "Todas as permissões e acesso a todos os canais." },
  manage_server: { label: "Gerenciar servidor", description: "Editar nome, ícone, banner e convites." },
  manage_channels: { label: "Gerenciar canais", description: "Criar, editar e excluir canais." },
  manage_roles: { label: "Gerenciar cargos", description: "Criar cargos abaixo do seu e atribuí-los." },
  manage_messages: { label: "Gerenciar mensagens", description: "Excluir mensagens de outros membros." },
  kick_members: { label: "Expulsar membros", description: "Remover membros do servidor." },
  ban_members: { label: "Banir membros", description: "Banir e desbanir membros." },
  mute_members: { label: "Silenciar membros", description: "Impedir temporariamente que membros falem." },
  create_invites: { label: "Criar convites", description: "Gerar links de convite." },
  view_audit_log: { label: "Ver registro de auditoria", description: "Ver as ações de moderação." },
  view_channel: { label: "Ver canais", description: "Ler canais e o histórico de mensagens." },
  send_messages: { label: "Enviar mensagens", description: "Escrever em canais de texto." },
  attach_files: { label: "Anexar arquivos", description: "Enviar imagens e arquivos." },
  add_reactions: { label: "Adicionar reações", description: "Reagir a mensagens com emojis." },
  mention_everyone: { label: "Mencionar @todos", description: "Notificar todos os membros do canal." },
  pin_messages: { label: "Fixar mensagens", description: "Fixar e desafixar mensagens." },
  connect_voice: { label: "Conectar", description: "Entrar em canais de voz e vídeo." },
  speak: { label: "Falar", description: "Usar o microfone em canais de voz." },
  video: { label: "Vídeo", description: "Ligar a câmera em canais de vídeo." },
};

export function hasPermission(perms: readonly string[] | null | undefined, perm: Permission): boolean {
  if (!perms) return false;
  return perms.includes("administrator") || perms.includes(perm);
}
