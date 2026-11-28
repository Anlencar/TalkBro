/**
 * Converte erros do Supabase (Auth, PostgREST e exceções das funções SQL)
 * em mensagens amigáveis em português, sem expor detalhes internos.
 */
const DB_MESSAGES: Record<string, string> = {
  rate_limited: "Calma aí! Você está fazendo isso rápido demais. Tente novamente em instantes.",
  slowmode: "Este canal está em modo lento. Aguarde um pouco para enviar outra mensagem.",
  blocked: "Não é possível interagir com este usuário.",
  already_friends: "Vocês já são amigos.",
  username_taken: "Este nome de usuário já está em uso.",
  invalid_username: "Nome de usuário inválido.",
  invite_not_found: "Convite não encontrado.",
  invite_invalid: "Este convite expirou ou atingiu o limite de usos.",
  banned: "Você foi banido deste servidor.",
  server_limit_reached: "Você atingiu o limite de servidores.",
  role_hierarchy: "Você não pode gerenciar alguém com cargo igual ou superior ao seu.",
  cannot_target_owner: "O dono do servidor não pode ser moderado.",
  cannot_target_self: "Você não pode aplicar esta ação em si mesmo.",
  dms_disabled: "Este usuário não aceita mensagens diretas.",
  forbidden: "Você não tem permissão para isso.",
  not_found: "Item não encontrado.",
  pin_limit: "Este canal atingiu o limite de mensagens fixadas.",
  reaction_limit: "Esta mensagem atingiu o limite de reações.",
  attachment_limit: "Limite de anexos por mensagem atingido.",
  invalid_expiration: "Data de expiração inválida.",
  invalid_duration: "Duração inválida.",
  insufficient_funds: "Saldo de BroCoins insuficiente.",
  already_owned: "Você já tem esse item.",
  own_item: "Essa moldura é sua: ela já está liberada para você.",
  creator_only: "Assine o Imperador de 3 meses ou 1 ano para criar molduras.",
  invalid_price: "Preço inválido.",
  invalid_name: "Nome inválido.",
  too_many_pending: "Você já tem 5 criações em análise. Aguarde a aprovação.",
  monthly_limit: "Limite de 10 criações a cada 30 dias. Volte depois.",
  total_limit: "Limite de 40 itens à venda. Tire algum da loja para criar outro.",
  invalid_anim: "Configuração de animação inválida.",
  invalid_media: "Tipo de arquivo inválido.",
  premium_only: "Isso é exclusivo do TalkBro Imperador.",
  not_owned: "Compre o item na loja antes de usar.",
  no_premium_boosts: "Você já usou os 2 impulsos inclusos no Imperador.",
  not_member: "Você precisa ser membro do servidor.",
  emoji_limit: "O servidor atingiu o limite de emojis do nível atual. Impulsione para liberar mais.",
  request_not_found: "Esse pedido de amizade não existe mais.",
  item_not_found: "Item não encontrado.",
  blocked_by_user: "Essa pessoa bloqueou você. A mensagem não foi entregue.",
  you_blocked: "Você bloqueou essa pessoa. Desbloqueie no perfil dela para conversar.",
  bot_target: "Bots não recebem pedidos de amizade, mensagens diretas nem BroCoins.",
  transfer_self: "Você não pode enviar BroCoins para você mesmo.",
  invalid_amount: "Valor inválido. Envie de 1 a 100.000 BroCoins.",
  transfer_limit: "Limite diário de envio atingido (200.000 BroCoins por dia).",
  user_not_found: "Usuário não encontrado.",
  vanity_taken: "Esse link personalizado já está em uso.",
  invalid_color: "Cor inválida.",
  invalid_layout: "Não foi possível salvar a nova ordem. Atualize a página.",
  bot_limit: "Você pode ter no máximo 10 bots.",
  invalid_url: "Use um link que comece com https://",
  invalid_description: "Descrição muito longa.",
};

const AUTH_MESSAGES: Record<string, string> = {
  invalid_credentials: "E-mail ou senha incorretos.",
  email_not_confirmed: "Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada.",
  user_already_exists: "Já existe uma conta com este e-mail.",
  email_exists: "Já existe uma conta com este e-mail.",
  weak_password: "Senha fraca. Use letras maiúsculas, minúsculas e números.",
  over_email_send_rate_limit: "Muitos e-mails enviados. Aguarde um minuto e tente novamente.",
  over_request_rate_limit: "Muitas tentativas. Aguarde um pouco e tente novamente.",
  same_password: "A nova senha precisa ser diferente da atual.",
  otp_expired: "O link expirou. Solicite um novo.",
  session_not_found: "Sua sessão expirou. Entre novamente.",
};

type MaybeError = { code?: string | null; message?: string | null } | null | undefined;

export function friendlyError(error: MaybeError, fallback = "Algo deu errado. Tente novamente."): string {
  if (!error) return fallback;
  const code = error.code ?? "";
  const message = error.message ?? "";

  if (AUTH_MESSAGES[code]) return AUTH_MESSAGES[code];
  if (DB_MESSAGES[message]) return DB_MESSAGES[message];

  // Erro de trigger no cadastro chega embrulhado pelo GoTrue
  for (const key of Object.keys(DB_MESSAGES)) {
    if (message.includes(key)) return DB_MESSAGES[key]!;
  }
  if (code === "42501" || message.includes("row-level security")) return DB_MESSAGES.forbidden!;
  if (message.includes("servers_vanity_code_check")) return "Esse link personalizado não pode ser usado. Tente outro.";
  if (message.includes("vanity_code")) return "Esse link personalizado já está em uso.";
  if (message.includes("server_emojis_name_idx")) return "Já existe um emoji com esse nome no servidor.";
  if (message.includes("friendship_requests_pending_pair_idx")) return "Já existe um pedido de amizade pendente entre vocês.";
  if (code === "23505") return "Esse item já existe.";
  if (message.toLowerCase().includes("database error saving new user")) {
    return "Não foi possível criar a conta. Verifique se o nome de usuário está disponível.";
  }
  return fallback;
}
