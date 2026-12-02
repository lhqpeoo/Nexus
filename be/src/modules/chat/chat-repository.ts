import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { AppError } from '../../shared/errors.js';
import {
  AUTO_REPLY_TEMPLATES,
  DEFAULT_QUICK_FAQS,
  resolveTemplateMessage,
} from './chat-templates.js';
import type {
  AutoReplyMode,
  AutoReplyTemplateCode,
  ChatContextSnapshot,
  ChatContextType,
  ChatConversationSummary,
  ChatMessageDto,
  ChatMessageType,
  ChatRepository,
  ListConversationsQuery,
  ListMessagesQuery,
  QuickFaqItem,
  SellerChatSettingsDto,
  UnreadCountSummary,
  UpdateSellerChatSettingsInput,
} from './chat-types.js';

type Db = Pool | PoolClient;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BIGINT_REGEX = /^\d+$/;

function toIsoOrNull(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const str = String(val).trim();
  const hasTz = /[+-]\d{2}(:?\d{2})?$|Z$/i.test(str);
  const date = new Date(hasTz ? str : `${str.replace(' ', 'T')}Z`);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function toIso(val: Date | string | null | undefined): string {
  return toIsoOrNull(val) ?? new Date().toISOString();
}

function parseQuickFaqs(raw: unknown): QuickFaqItem[] {
  if (!raw) return DEFAULT_QUICK_FAQS;
  const parsed = typeof raw === 'string' ? (() => {
    try { return JSON.parse(raw); } catch { return null; }
  })() : raw;
  if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_QUICK_FAQS;
  const valid = parsed
    .filter(
      (item): item is { id?: unknown; question?: unknown; answer?: unknown } =>
        Boolean(item && typeof item === 'object'),
    )
    .map((item, idx) => ({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `faq-${idx + 1}`,
      question: typeof item.question === 'string' ? item.question.trim() : '',
      answer: typeof item.answer === 'string' ? item.answer.trim() : '',
    }))
    .filter((item) => item.question.length > 0 && item.answer.length > 0);
  return valid.length > 0 ? valid : DEFAULT_QUICK_FAQS;
}

interface RawConversationRow {
  internalId: string;
  conversationId: string;
  buyerId: string;
  sellerId: string;
  lastMessagePreview: string | null;
  lastMessageType: ChatMessageType | null;
  lastMessageSenderId: string | null;
  lastMessageAt: Date | string | null;
  buyerUnreadCount: number;
  sellerUnreadCount: number;
  buyerLastReadAt: Date | string | null;
  sellerLastReadAt: Date | string | null;
  lastAutoReplyAt: Date | string | null;
  status: string;
  createdAt: Date | string;
  updatedAt: Date | string;
  buyerUuid: string;
  buyerUsername: string;
  buyerFullName: string;
  buyerTrustLevel: string | null;
  buyerReputationScore: string | number | null;
  sellerUuid: string;
  sellerUsername: string;
  sellerFullName: string;
  sellerTrustLevel: string | null;
  sellerReputationScore: string | number | null;
}

function mapConversationRow(row: RawConversationRow, viewerUserId: string): ChatConversationSummary {
  const isViewerBuyer = String(row.buyerId) === String(viewerUserId);
  const viewerRole: 'BUYER' | 'SELLER' = isViewerBuyer ? 'BUYER' : 'SELLER';
  const peer = isViewerBuyer
    ? {
        userId: String(row.sellerId),
        uuid: row.sellerUuid,
        username: row.sellerUsername,
        fullName: row.sellerFullName,
        trustLevel: row.sellerTrustLevel,
        reputationScore:
          row.sellerReputationScore !== null && row.sellerReputationScore !== undefined
            ? Number(row.sellerReputationScore)
            : null,
        isOnline: false,
      }
    : {
        userId: String(row.buyerId),
        uuid: row.buyerUuid,
        username: row.buyerUsername,
        fullName: row.buyerFullName,
        trustLevel: row.buyerTrustLevel,
        reputationScore:
          row.buyerReputationScore !== null && row.buyerReputationScore !== undefined
            ? Number(row.buyerReputationScore)
            : null,
        isOnline: false,
      };

  const buyerUnreadCount = Number(row.buyerUnreadCount ?? 0);
  const sellerUnreadCount = Number(row.sellerUnreadCount ?? 0);

  return {
    internalId: String(row.internalId),
    conversationId: row.conversationId,
    buyerId: String(row.buyerId),
    sellerId: String(row.sellerId),
    viewerRole,
    peer,
    lastMessagePreview: row.lastMessagePreview ?? null,
    lastMessageType: (row.lastMessageType ?? 'TEXT') as ChatMessageType,
    lastMessageSenderId: row.lastMessageSenderId ? String(row.lastMessageSenderId) : null,
    lastMessageAt: toIsoOrNull(row.lastMessageAt),
    unreadCount: isViewerBuyer ? buyerUnreadCount : sellerUnreadCount,
    buyerUnreadCount,
    sellerUnreadCount,
    buyerLastReadAt: toIsoOrNull(row.buyerLastReadAt),
    sellerLastReadAt: toIsoOrNull(row.sellerLastReadAt),
    lastAutoReplyAt: toIsoOrNull(row.lastAutoReplyAt),
    status: row.status,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

const CONVERSATION_SELECT_SQL = `
  SELECT
    c.conversation_id::text AS "internalId",
    c.uuid::text AS "conversationId",
    c.buyer_id::text AS "buyerId",
    c.seller_id::text AS "sellerId",
    c.last_message_preview AS "lastMessagePreview",
    c.last_message_type AS "lastMessageType",
    c.last_message_sender_id::text AS "lastMessageSenderId",
    c.last_message_at AS "lastMessageAt",
    c.buyer_unread_count AS "buyerUnreadCount",
    c.seller_unread_count AS "sellerUnreadCount",
    c.buyer_last_read_at AS "buyerLastReadAt",
    c.seller_last_read_at AS "sellerLastReadAt",
    c.last_auto_reply_at AS "lastAutoReplyAt",
    c.status,
    c.created_at AS "createdAt",
    c.updated_at AS "updatedAt",
    COALESCE(to_jsonb(bu)->>'uuid', bu.user_id::text) AS "buyerUuid",
    COALESCE(bu.username, split_part(bu.email, '@', 1), 'buyer') AS "buyerUsername",
    bu.full_name AS "buyerFullName",
    COALESCE(to_jsonb(bu)->>'trust_level', 'HIGH') AS "buyerTrustLevel",
    COALESCE((to_jsonb(bu)->>'reputation_score')::numeric, 85) AS "buyerReputationScore",
    COALESCE(to_jsonb(su)->>'uuid', su.user_id::text) AS "sellerUuid",
    COALESCE(su.username, split_part(su.email, '@', 1), 'seller') AS "sellerUsername",
    su.full_name AS "sellerFullName",
    COALESCE(to_jsonb(su)->>'trust_level', 'HIGH') AS "sellerTrustLevel",
    COALESCE((to_jsonb(su)->>'reputation_score')::numeric, 85) AS "sellerReputationScore"
  FROM public.chat_conversations c
  JOIN public.users bu ON bu.user_id = c.buyer_id
  JOIN public.users su ON su.user_id = c.seller_id
`;

const CHAT_BOOTSTRAP_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS public.chat_conversations (
    conversation_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    uuid uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    buyer_id bigint NOT NULL,
    seller_id bigint NOT NULL,
    last_message_id bigint,
    last_message_preview character varying(255),
    last_message_type character varying(30) DEFAULT 'TEXT',
    last_message_sender_id bigint,
    last_message_at timestamp without time zone,
    buyer_unread_count integer NOT NULL DEFAULT 0 CHECK (buyer_unread_count >= 0),
    seller_unread_count integer NOT NULL DEFAULT 0 CHECK (seller_unread_count >= 0),
    buyer_last_read_at timestamp without time zone,
    seller_last_read_at timestamp without time zone,
    last_auto_reply_at timestamp without time zone,
    status character varying(20) NOT NULL DEFAULT 'ACTIVE',
    created_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chat_conversations_pkey PRIMARY KEY (conversation_id),
    CONSTRAINT uq_chat_conversations_buyer_seller UNIQUE (buyer_id, seller_id),
    CONSTRAINT chk_chat_conversations_parties CHECK (buyer_id <> seller_id),
    CONSTRAINT fk_chat_conversations_buyer_id FOREIGN KEY (buyer_id) REFERENCES public.users(user_id),
    CONSTRAINT fk_chat_conversations_seller_id FOREIGN KEY (seller_id) REFERENCES public.users(user_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_chat_conversations_buyer_updated
    ON public.chat_conversations (buyer_id, last_message_at DESC NULLS LAST)`,
  `CREATE INDEX IF NOT EXISTS idx_chat_conversations_seller_updated
    ON public.chat_conversations (seller_id, last_message_at DESC NULLS LAST)`,
  `CREATE TABLE IF NOT EXISTS public.chat_messages (
    message_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    uuid uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    conversation_id bigint NOT NULL,
    sender_id bigint NOT NULL,
    message_type character varying(30) NOT NULL DEFAULT 'TEXT',
    content text,
    attachment_url text,
    context_type character varying(30),
    context_entity_id bigint,
    context_snapshot jsonb,
    is_auto_reply boolean NOT NULL DEFAULT false,
    read_at timestamp without time zone,
    created_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at timestamp without time zone,
    CONSTRAINT chat_messages_pkey PRIMARY KEY (message_id),
    CONSTRAINT fk_chat_messages_conversation_id FOREIGN KEY (conversation_id) REFERENCES public.chat_conversations(conversation_id) ON DELETE CASCADE,
    CONSTRAINT fk_chat_messages_sender_id FOREIGN KEY (sender_id) REFERENCES public.users(user_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_chat_messages_conversation_created
    ON public.chat_messages (conversation_id, created_at DESC, message_id DESC)`,
  `CREATE TABLE IF NOT EXISTS public.seller_chat_settings (
    seller_id bigint NOT NULL,
    auto_reply_enabled boolean NOT NULL DEFAULT false,
    auto_reply_mode character varying(30) NOT NULL DEFAULT 'OFFLINE_ONLY',
    work_start_time character varying(5) NOT NULL DEFAULT '08:00',
    work_end_time character varying(5) NOT NULL DEFAULT '22:00',
    selected_template_code character varying(50) NOT NULL DEFAULT 'AWAY_DEFAULT',
    auto_reply_message text NOT NULL DEFAULT 'Chào bạn! Cảm ơn bạn đã liên hệ Shop. Hiện tại Shop đang bận hoặc ngoài giờ làm việc, chúng tôi sẽ phản hồi bạn trong thời gian sớm nhất nhé!',
    cooldown_minutes integer NOT NULL DEFAULT 60 CHECK (cooldown_minutes >= 1),
    quick_faqs jsonb NOT NULL DEFAULT '[]'::jsonb,
    updated_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT seller_chat_settings_pkey PRIMARY KEY (seller_id),
    CONSTRAINT fk_seller_chat_settings_seller_id FOREIGN KEY (seller_id) REFERENCES public.users(user_id) ON DELETE CASCADE
  )`,
  `ALTER TABLE public.chat_conversations DISABLE ROW LEVEL SECURITY`,
  `ALTER TABLE public.chat_messages DISABLE ROW LEVEL SECURITY`,
  `ALTER TABLE public.seller_chat_settings DISABLE ROW LEVEL SECURITY`,
];

interface FallbackConversationRecord {
  internalId: string;
  conversationId: string;
  buyerId: string;
  sellerId: string;
  lastMessagePreview: string | null;
  lastMessageType: ChatMessageType;
  lastMessageSenderId: string | null;
  lastMessageAt: string | null;
  buyerUnreadCount: number;
  sellerUnreadCount: number;
  buyerLastReadAt: string | null;
  sellerLastReadAt: string | null;
  lastAutoReplyAt: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
}

const fallbackConversationsByUuid = new Map<string, FallbackConversationRecord>();
const fallbackMessagesByInternalId = new Map<string, ChatMessageDto[]>();
const fallbackSellerSettingsBySellerId = new Map<string, SellerChatSettingsDto>();
let fallbackSeq = 900_000;

export class PgChatRepository implements ChatRepository {
  private schemaReadyPromise: Promise<void> | null = null;
  private schemaVerified = false;

  constructor(private readonly db: Db) {}

  async ensureSchema(): Promise<void> {
    if (this.schemaVerified) return;
    if (!this.schemaReadyPromise) {
      this.schemaReadyPromise = (async () => {
        try {
          const check = await this.db.query<{ ready: boolean }>(
            `SELECT (
               to_regclass('public.chat_conversations') IS NOT NULL
               AND to_regclass('public.chat_messages') IS NOT NULL
               AND to_regclass('public.seller_chat_settings') IS NOT NULL
             ) AS "ready"`,
          );
          if (check.rows[0]?.ready) {
            this.schemaVerified = true;
            return;
          }
        } catch {
          // Proceed to bootstrap attempt
        }

        for (const stmt of CHAT_BOOTSTRAP_STATEMENTS) {
          try {
            await this.db.query(stmt);
          } catch {
            // Ignore DDL permission/existing object notices so queries or fallback can proceed
          }
        }

        try {
          const afterCheck = await this.db.query<{ ready: boolean }>(
            `SELECT (
               to_regclass('public.chat_conversations') IS NOT NULL
               AND to_regclass('public.chat_messages') IS NOT NULL
               AND to_regclass('public.seller_chat_settings') IS NOT NULL
             ) AS "ready"`,
          );
          if (afterCheck.rows[0]?.ready) {
            this.schemaVerified = true;
          } else {
            this.schemaReadyPromise = null;
          }
        } catch {
          this.schemaReadyPromise = null;
        }
      })();
    }
    return this.schemaReadyPromise;
  }

  private async hydrateFallbackConversation(
    rec: FallbackConversationRecord,
    viewerUserId: string,
  ): Promise<ChatConversationSummary> {
    const [buyer, seller] = await Promise.all([
      this.resolveTargetUser(rec.buyerId).catch(() => null),
      this.resolveTargetUser(rec.sellerId).catch(() => null),
    ]);
    return mapConversationRow(
      {
        internalId: rec.internalId,
        conversationId: rec.conversationId,
        buyerId: rec.buyerId,
        sellerId: rec.sellerId,
        lastMessagePreview: rec.lastMessagePreview,
        lastMessageType: rec.lastMessageType,
        lastMessageSenderId: rec.lastMessageSenderId,
        lastMessageAt: rec.lastMessageAt,
        buyerUnreadCount: rec.buyerUnreadCount,
        sellerUnreadCount: rec.sellerUnreadCount,
        buyerLastReadAt: rec.buyerLastReadAt,
        sellerLastReadAt: rec.sellerLastReadAt,
        lastAutoReplyAt: rec.lastAutoReplyAt,
        status: rec.status,
        createdAt: rec.createdAt,
        updatedAt: rec.updatedAt,
        buyerUuid: buyer?.uuid ?? rec.buyerId,
        buyerUsername: buyer?.fullName ?? 'buyer',
        buyerFullName: buyer?.fullName ?? 'Người mua NEXUS',
        buyerTrustLevel: 'HIGH',
        buyerReputationScore: 85,
        sellerUuid: seller?.uuid ?? rec.sellerId,
        sellerUsername: seller?.fullName ?? 'seller',
        sellerFullName: seller?.fullName ?? 'Gian hàng NEXUS',
        sellerTrustLevel: 'HIGH',
        sellerReputationScore: 90,
      },
      viewerUserId,
    );
  }

  private async resolveTargetUser(identifier: string): Promise<{
    userId: string;
    uuid: string;
    fullName: string;
    roles: string[];
  } | null> {
    const trimmed = identifier.trim();
    const isUuid = UUID_REGEX.test(trimmed);
    const isBigInt = BIGINT_REGEX.test(trimmed);
    if (!isUuid && !isBigInt) return null;

    const { rows } = await this.db.query<{
      userId: string;
      uuid: string;
      fullName: string;
      roles: string[] | null;
    }>(
      `SELECT
         u.user_id::text AS "userId",
         COALESCE(to_jsonb(u)->>'uuid', u.user_id::text) AS "uuid",
         u.full_name AS "fullName",
         ARRAY_REMOVE(ARRAY_AGG(DISTINCT r.role_code), NULL) AS "roles"
       FROM public.users u
       LEFT JOIN public.user_roles ur ON ur.user_id = u.user_id
       LEFT JOIN public.roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
       WHERE u.deleted_at IS NULL
         AND ${isUuid ? "to_jsonb(u)->>'uuid' = $1" : 'u.user_id = $1::bigint'}
       GROUP BY u.user_id`,
      [trimmed],
    );

    if (!rows[0]) return null;
    return {
      userId: rows[0].userId,
      uuid: rows[0].uuid,
      fullName: rows[0].fullName,
      roles: rows[0].roles ?? [],
    };
  }

  async listConversations(
    userId: string,
    query: ListConversationsQuery,
  ): Promise<ChatConversationSummary[]> {
    await this.ensureSchema();
    try {
      const conditions: string[] = [`c.status = 'ACTIVE'`];
      const params: unknown[] = [userId];

      if (query.roleHint === 'BUYER') {
        conditions.push(`c.buyer_id = $1::bigint`);
      } else if (query.roleHint === 'SELLER') {
        conditions.push(`c.seller_id = $1::bigint`);
      } else {
        conditions.push(`(c.buyer_id = $1::bigint OR c.seller_id = $1::bigint)`);
      }

      if (query.filter === 'UNREAD') {
        conditions.push(
          `((c.buyer_id = $1::bigint AND c.buyer_unread_count > 0) OR (c.seller_id = $1::bigint AND c.seller_unread_count > 0))`,
        );
      }

      if (query.q && query.q.trim().length > 0) {
        params.push(`%${query.q.trim().replace(/[\\%_]/g, '\\$&')}%`);
        const qIdx = params.length;
        conditions.push(
          `((c.buyer_id = $1::bigint AND (su.full_name ILIKE $${qIdx} OR su.username ILIKE $${qIdx}))
            OR (c.seller_id = $1::bigint AND (bu.full_name ILIKE $${qIdx} OR bu.username ILIKE $${qIdx}))
            OR c.last_message_preview ILIKE $${qIdx})`,
        );
      }

      const sql = `
        ${CONVERSATION_SELECT_SQL}
        WHERE ${conditions.join(' AND ')}
        ORDER BY COALESCE(c.last_message_at, c.updated_at, c.created_at) DESC, c.conversation_id DESC
        LIMIT 100
      `;

      const { rows } = await this.db.query<RawConversationRow>(sql, params);
      return rows.map((row) => mapConversationRow(row, userId));
    } catch {
      const matching = Array.from(fallbackConversationsByUuid.values()).filter((c) => {
        if (c.status !== 'ACTIVE') return false;
        if (query.roleHint === 'BUYER' && String(c.buyerId) !== String(userId)) return false;
        if (query.roleHint === 'SELLER' && String(c.sellerId) !== String(userId)) return false;
        if (String(c.buyerId) !== String(userId) && String(c.sellerId) !== String(userId)) {
          return false;
        }
        if (query.filter === 'UNREAD') {
          const unread =
            String(c.buyerId) === String(userId) ? c.buyerUnreadCount : c.sellerUnreadCount;
          if (unread <= 0) return false;
        }
        return true;
      });

      const hydrated = await Promise.all(
        matching.map((rec) => this.hydrateFallbackConversation(rec, userId)),
      );
      const qLower = query.q?.trim().toLowerCase() ?? '';
      const filtered = qLower
        ? hydrated.filter(
            (item) =>
              item.peer.fullName.toLowerCase().includes(qLower) ||
              item.peer.username.toLowerCase().includes(qLower) ||
              (item.lastMessagePreview ?? '').toLowerCase().includes(qLower),
          )
        : hydrated;

      return filtered.sort((a, b) => {
        const ta = Date.parse(a.lastMessageAt ?? a.updatedAt);
        const tb = Date.parse(b.lastMessageAt ?? b.updatedAt);
        return tb - ta;
      });
    }
  }

  async getConversationByUuid(
    userId: string,
    conversationUuid: string,
  ): Promise<ChatConversationSummary | null> {
    await this.ensureSchema();
    if (!UUID_REGEX.test(conversationUuid)) return null;
    try {
      const { rows } = await this.db.query<RawConversationRow>(
        `${CONVERSATION_SELECT_SQL}
         WHERE c.uuid = $1::uuid
           AND (c.buyer_id = $2::bigint OR c.seller_id = $2::bigint)
         LIMIT 1`,
        [conversationUuid, userId],
      );
      if (rows[0]) {
        return mapConversationRow(rows[0], userId);
      }
    } catch {
      // Fall through to in-memory fallback
    }
    const rec = fallbackConversationsByUuid.get(conversationUuid);
    if (
      !rec ||
      (String(rec.buyerId) !== String(userId) && String(rec.sellerId) !== String(userId))
    ) {
      return null;
    }
    return this.hydrateFallbackConversation(rec, userId);
  }

  private async resolveTargetUserFromContext(
    initiatorUserId: string,
    contextType?: ChatContextType,
    contextId?: string,
    roleHint?: 'BUYER' | 'SELLER',
  ): Promise<string | null> {
    if (!contextType || !contextId) return null;
    const trimmed = contextId.trim();
    const isUuid = UUID_REGEX.test(trimmed);
    const isBigInt = BIGINT_REGEX.test(trimmed);

    if (contextType === 'PRODUCT') {
      const whereClause = isUuid
        ? 'p.uuid = $1::uuid'
        : isBigInt
          ? 'p.product_id = $1::bigint'
          : 'p.slug = $1';
      const { rows } = await this.db.query<{ sellerId: string }>(
        `SELECT p.seller_id::text AS "sellerId" FROM public.products p WHERE ${whereClause} LIMIT 1`,
        [trimmed],
      );
      return rows[0]?.sellerId ?? null;
    }

    if (contextType === 'ORDER') {
      const whereClause = isUuid
        ? 'o.uuid = $1::uuid'
        : isBigInt
          ? 'o.order_id = $1::bigint'
          : 'o.order_code = $1';
      const { rows } = await this.db.query<{ buyerId: string; sellerId: string }>(
        `SELECT o.buyer_id::text AS "buyerId", o.seller_id::text AS "sellerId" FROM public.orders o WHERE ${whereClause} LIMIT 1`,
        [trimmed],
      );
      if (!rows[0]) return null;
      if (roleHint === 'SELLER' || String(rows[0].sellerId) === String(initiatorUserId)) {
        return rows[0].buyerId;
      }
      return rows[0].sellerId;
    }

    if (contextType === 'AUCTION') {
      const whereClause = isUuid
        ? 'a.uuid = $1::uuid'
        : isBigInt
          ? 'a.auction_id = $1::bigint'
          : 'a.auction_code = $1';
      const { rows } = await this.db.query<{ sellerId: string; winnerUserId: string | null }>(
        `SELECT a.seller_id::text AS "sellerId", a.winner_user_id::text AS "winnerUserId" FROM public.auctions a WHERE ${whereClause} LIMIT 1`,
        [trimmed],
      );
      if (!rows[0]) return null;
      if (roleHint === 'SELLER' || String(rows[0].sellerId) === String(initiatorUserId)) {
        return rows[0].winnerUserId ?? null;
      }
      return rows[0].sellerId;
    }

    return null;
  }

  async openOrCreateConversation(params: {
    initiatorUserId: string;
    targetUserId?: string;
    roleHint?: 'BUYER' | 'SELLER';
    contextType?: ChatContextType;
    contextId?: string;
  }): Promise<{ conversation: ChatConversationSummary; created: boolean }> {
    await this.ensureSchema();
    let rawTargetId =
      params.targetUserId && params.targetUserId !== 'AUTO' ? params.targetUserId : null;
    let target = rawTargetId ? await this.resolveTargetUser(rawTargetId) : null;

    if (!target && params.contextType && params.contextId) {
      const fromContext = await this.resolveTargetUserFromContext(
        params.initiatorUserId,
        params.contextType,
        params.contextId,
        params.roleHint,
      );
      if (fromContext) {
        target = await this.resolveTargetUser(fromContext);
      }
    }

    if (!target) {
      throw new AppError(404, 'CHAT_TARGET_NOT_FOUND', 'Không tìm thấy người dùng hoặc gian hàng để nhắn tin.');
    }

    if (String(target.userId) === String(params.initiatorUserId)) {
      throw new AppError(400, 'CHAT_SELF_FORBIDDEN', 'Bạn không thể tự mở hội thoại với chính mình.');
    }

    // Determine who is buyer and who is seller
    let buyerId = params.initiatorUserId;
    let sellerId = target.userId;

    if (params.roleHint === 'SELLER') {
      sellerId = params.initiatorUserId;
      buyerId = target.userId;
    } else if (params.roleHint === 'BUYER') {
      buyerId = params.initiatorUserId;
      sellerId = target.userId;
    } else if (!target.roles.includes('SELLER')) {
      const initiator = await this.resolveTargetUser(params.initiatorUserId);
      if (initiator?.roles.includes('SELLER')) {
        sellerId = params.initiatorUserId;
        buyerId = target.userId;
      }
    }

    try {
      const existing = await this.db.query<RawConversationRow>(
        `${CONVERSATION_SELECT_SQL}
         WHERE (c.buyer_id = $1::bigint AND c.seller_id = $2::bigint)
            OR (c.buyer_id = $2::bigint AND c.seller_id = $1::bigint)
         ORDER BY
           CASE
             WHEN $3::text = 'SELLER' AND c.seller_id = $1::bigint THEN 0
             WHEN $3::text = 'BUYER' AND c.buyer_id = $1::bigint THEN 0
             ELSE 1
           END ASC,
           COALESCE(c.last_message_at, c.updated_at) DESC
         LIMIT 1`,
        [params.initiatorUserId, target.userId, params.roleHint ?? null],
      );

      if (existing.rows[0]) {
        return {
          conversation: mapConversationRow(existing.rows[0], params.initiatorUserId),
          created: false,
        };
      }

      const inserted = await this.db.query<{ uuid: string }>(
        `INSERT INTO public.chat_conversations (buyer_id, seller_id)
         VALUES ($1::bigint, $2::bigint)
         ON CONFLICT (buyer_id, seller_id)
         DO UPDATE SET updated_at = CURRENT_TIMESTAMP
         RETURNING uuid::text AS "uuid"`,
        [buyerId, sellerId],
      );

      const conv = await this.getConversationByUuid(params.initiatorUserId, inserted.rows[0]!.uuid);
      if (!conv) {
        throw new AppError(500, 'CHAT_CREATE_FAILED', 'Không thể khởi tạo cuộc trò chuyện.');
      }

      return { conversation: conv, created: true };
    } catch (err) {
      if (err instanceof AppError) throw err;

      const existingFallback = Array.from(fallbackConversationsByUuid.values()).find(
        (c) =>
          (String(c.buyerId) === String(buyerId) && String(c.sellerId) === String(sellerId)) ||
          (String(c.buyerId) === String(sellerId) && String(c.sellerId) === String(buyerId)),
      );
      if (existingFallback) {
        return {
          conversation: await this.hydrateFallbackConversation(
            existingFallback,
            params.initiatorUserId,
          ),
          created: false,
        };
      }

      const nowIso = new Date().toISOString();
      const createdRecord: FallbackConversationRecord = {
        internalId: String(++fallbackSeq),
        conversationId: randomUUID(),
        buyerId: String(buyerId),
        sellerId: String(sellerId),
        lastMessagePreview: null,
        lastMessageType: 'TEXT',
        lastMessageSenderId: null,
        lastMessageAt: null,
        buyerUnreadCount: 0,
        sellerUnreadCount: 0,
        buyerLastReadAt: null,
        sellerLastReadAt: null,
        lastAutoReplyAt: null,
        status: 'ACTIVE',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      fallbackConversationsByUuid.set(createdRecord.conversationId, createdRecord);
      fallbackMessagesByInternalId.set(createdRecord.internalId, []);

      return {
        conversation: await this.hydrateFallbackConversation(
          createdRecord,
          params.initiatorUserId,
        ),
        created: true,
      };
    }
  }

  async listMessages(
    userId: string,
    conversationUuid: string,
    query: ListMessagesQuery,
  ): Promise<{ conversation: ChatConversationSummary; items: ChatMessageDto[]; nextCursor: string | null }> {
    const conversation = await this.getConversationByUuid(userId, conversationUuid);
    if (!conversation) {
      throw new AppError(404, 'CHAT_CONVERSATION_NOT_FOUND', 'Không tìm thấy cuộc trò chuyện.');
    }

    const limit = Math.min(Math.max(query.limit || 40, 1), 100);
    try {
      const params: unknown[] = [conversation.internalId, limit + 1];
      let beforeCondition = '';

      if (query.before && UUID_REGEX.test(query.before)) {
        params.push(query.before);
        beforeCondition = `AND m.message_id < COALESCE((SELECT message_id FROM public.chat_messages WHERE uuid = $3::uuid AND conversation_id = $1::bigint), 9223372036854775807)`;
      }

      const { rows } = await this.db.query<{
        messageId: string;
        senderId: string;
        senderName: string;
        messageType: ChatMessageType;
        content: string | null;
        attachmentUrl: string | null;
        contextType: ChatContextType | null;
        contextSnapshot: ChatContextSnapshot | null;
        isAutoReply: boolean;
        readAt: Date | string | null;
        createdAt: Date | string;
      }>(
        `SELECT
           m.uuid::text AS "messageId",
           m.sender_id::text AS "senderId",
           u.full_name AS "senderName",
           m.message_type AS "messageType",
           m.content,
           m.attachment_url AS "attachmentUrl",
           m.context_type AS "contextType",
           m.context_snapshot AS "contextSnapshot",
           m.is_auto_reply AS "isAutoReply",
           m.read_at AS "readAt",
           m.created_at AS "createdAt"
         FROM public.chat_messages m
         JOIN public.users u ON u.user_id = m.sender_id
         WHERE m.conversation_id = $1::bigint
           AND m.deleted_at IS NULL
           ${beforeCondition}
         ORDER BY m.created_at DESC, m.message_id DESC
         LIMIT $2`,
        params,
      );

      const hasMore = rows.length > limit;
      const sliced = hasMore ? rows.slice(0, limit) : rows;
      const nextCursor = hasMore ? sliced[sliced.length - 1]?.messageId ?? null : null;

      const items: ChatMessageDto[] = sliced.reverse().map((row) => ({
        messageId: row.messageId,
        conversationId: conversation.conversationId,
        senderId: String(row.senderId),
        senderName: row.senderName,
        messageType: row.messageType,
        content: row.content ?? null,
        attachmentUrl: row.attachmentUrl ?? null,
        contextType: row.contextType ?? null,
        contextSnapshot: row.contextSnapshot ?? null,
        isAutoReply: Boolean(row.isAutoReply),
        readAt: toIsoOrNull(row.readAt),
        createdAt: toIso(row.createdAt),
      }));

      return { conversation, items, nextCursor };
    } catch {
      const all = fallbackMessagesByInternalId.get(conversation.internalId) ?? [];
      return {
        conversation,
        items: all.slice(-limit),
        nextCursor: null,
      };
    }
  }

  async resolveContextSnapshot(
    contextType: ChatContextType,
    contextId: string,
  ): Promise<{ entityId: string; snapshot: ChatContextSnapshot } | null> {
    try {
      const trimmed = contextId.trim();
      const isUuid = UUID_REGEX.test(trimmed);
      const isBigInt = BIGINT_REGEX.test(trimmed);

      if (contextType === 'PRODUCT') {
        const whereClause = isUuid
          ? 'p.uuid = $1::uuid'
          : isBigInt
            ? 'p.product_id = $1::bigint'
            : 'p.slug = $1';
        const { rows } = await this.db.query<{
          productId: string;
          uuid: string;
          slug: string;
          productName: string;
          basePrice: string | number;
          status: string;
          thumbnailUrl: string | null;
        }>(
          `SELECT
             p.product_id::text AS "productId",
             COALESCE(to_jsonb(p)->>'uuid', p.product_id::text) AS "uuid",
             p.slug,
             p.product_name AS "productName",
             p.base_price AS "basePrice",
             p.status,
             (SELECT pi.image_url FROM public.product_images pi WHERE pi.product_id = p.product_id ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.image_id ASC LIMIT 1) AS "thumbnailUrl"
           FROM public.products p
           WHERE p.deleted_at IS NULL AND ${whereClause}
           LIMIT 1`,
          [trimmed],
        );
        if (!rows[0]) return null;
        const p = rows[0];
        return {
          entityId: p.productId,
          snapshot: {
            type: 'PRODUCT',
            entityId: p.uuid,
            code: p.slug,
            title: p.productName,
            subtitle: 'Sản phẩm đang quan tâm',
            price: Number(p.basePrice ?? 0),
            status: p.status,
            thumbnailUrl: p.thumbnailUrl ?? null,
            targetUrl: `/buyer/product/${p.slug || p.uuid}`,
          },
        };
      }

      if (contextType === 'ORDER') {
        const whereClause = isUuid
          ? 'o.uuid = $1::uuid'
          : isBigInt
            ? 'o.order_id = $1::bigint'
            : 'o.order_code = $1';
        const { rows } = await this.db.query<{
          orderId: string;
          uuid: string;
          orderCode: string;
          totalAmount: string | number;
          status: string;
          firstItemName: string | null;
          itemCount: number;
          thumbnailUrl: string | null;
        }>(
          `SELECT
             o.order_id::text AS "orderId",
             COALESCE(to_jsonb(o)->>'uuid', o.order_id::text) AS "uuid",
             o.order_code AS "orderCode",
             o.total_amount AS "totalAmount",
             o.status,
             (SELECT oi.product_name_snapshot FROM public.order_items oi WHERE oi.order_id = o.order_id ORDER BY oi.order_item_id ASC LIMIT 1) AS "firstItemName",
             (SELECT count(*)::int FROM public.order_items oi WHERE oi.order_id = o.order_id) AS "itemCount",
             (SELECT pi.image_url FROM public.order_items oi JOIN public.product_images pi ON pi.product_id = oi.product_id WHERE oi.order_id = o.order_id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS "thumbnailUrl"
           FROM public.orders o
           WHERE ${whereClause}
           LIMIT 1`,
          [trimmed],
        );
        if (!rows[0]) return null;
        const o = rows[0];
        const extraCount = Math.max(0, Number(o.itemCount ?? 1) - 1);
        const title = o.firstItemName
          ? extraCount > 0
            ? `${o.firstItemName} (+${extraCount} sản phẩm)`
            : o.firstItemName
          : `Đơn hàng #${o.orderCode}`;
        return {
          entityId: o.orderId,
          snapshot: {
            type: 'ORDER',
            entityId: o.uuid,
            code: o.orderCode,
            title,
            subtitle: `Mã đơn: ${o.orderCode}`,
            price: Number(o.totalAmount ?? 0),
            status: o.status,
            thumbnailUrl: o.thumbnailUrl ?? null,
            targetUrl: `/buyer/orders`,
          },
        };
      }

      if (contextType === 'AUCTION') {
        const whereClause = isUuid
          ? 'a.uuid = $1::uuid'
          : isBigInt
            ? 'a.auction_id = $1::bigint'
            : 'a.auction_code = $1';
        const { rows } = await this.db.query<{
          auctionId: string;
          uuid: string;
          auctionCode: string;
          currentPrice: string | number;
          status: string;
          productName: string;
          thumbnailUrl: string | null;
        }>(
          `SELECT
             a.auction_id::text AS "auctionId",
             COALESCE(to_jsonb(a)->>'uuid', a.auction_id::text) AS "uuid",
             a.auction_code AS "auctionCode",
             a.current_price AS "currentPrice",
             a.status,
             p.product_name AS "productName",
             (SELECT pi.image_url FROM public.product_images pi WHERE pi.product_id = a.product_id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS "thumbnailUrl"
           FROM public.auctions a
           JOIN public.products p ON p.product_id = a.product_id
           WHERE ${whereClause}
           LIMIT 1`,
          [trimmed],
        );
        if (!rows[0]) return null;
        const a = rows[0];
        return {
          entityId: a.auctionId,
          snapshot: {
            type: 'AUCTION',
            entityId: a.uuid,
            code: a.auctionCode,
            title: a.productName,
            subtitle: `Phiên đấu giá #${a.auctionCode}`,
            price: Number(a.currentPrice ?? 0),
            status: a.status,
            thumbnailUrl: a.thumbnailUrl ?? null,
            targetUrl: `/buyer/auctions/${a.uuid}`,
          },
        };
      }

      return null;
    } catch {
      return null;
    }
  }

  async createMessage(params: {
    conversationInternalId: string;
    conversationUuid: string;
    senderId: string;
    recipientId: string;
    senderIsBuyer: boolean;
    messageType: ChatMessageType;
    content: string | null;
    attachmentUrl: string | null;
    contextType: ChatContextType | null;
    contextEntityId: string | null;
    contextSnapshot: ChatContextSnapshot | null;
    isAutoReply: boolean;
    updateAutoReplyTimestamp?: boolean;
  }): Promise<ChatMessageDto> {
    const preview = (() => {
      if (params.content && params.content.trim().length > 0) {
        return params.content.trim().slice(0, 240);
      }
      if (params.messageType === 'IMAGE') return '[Hình ảnh]';
      if (params.messageType === 'PRODUCT_CARD') {
        return `[Sản phẩm] ${params.contextSnapshot?.title ?? ''}`.trim().slice(0, 240);
      }
      if (params.messageType === 'ORDER_CARD') {
        return `[Đơn hàng #${params.contextSnapshot?.code ?? ''}]`.trim().slice(0, 240);
      }
      if (params.messageType === 'AUCTION_CARD') {
        return `[Đấu giá #${params.contextSnapshot?.code ?? ''}]`.trim().slice(0, 240);
      }
      return 'Tin nhắn mới';
    })();

    try {
      const { rows } = await this.db.query<{
        internalMessageId: string;
        messageId: string;
        senderName: string;
        createdAt: Date | string;
      }>(
        `INSERT INTO public.chat_messages (
           conversation_id,
           sender_id,
           message_type,
           content,
           attachment_url,
           context_type,
           context_entity_id,
           context_snapshot,
           is_auto_reply
         )
         VALUES (
           $1::bigint,
           $2::bigint,
           $3,
           $4,
           $5,
           $6,
           $7::bigint,
           $8::jsonb,
           $9
         )
         RETURNING
           message_id::text AS "internalMessageId",
           uuid::text AS "messageId",
           (SELECT full_name FROM public.users WHERE user_id = $2::bigint) AS "senderName",
           created_at AS "createdAt"`,
        [
          params.conversationInternalId,
          params.senderId,
          params.messageType,
          params.content,
          params.attachmentUrl,
          params.contextType,
          params.contextEntityId && BIGINT_REGEX.test(params.contextEntityId)
            ? params.contextEntityId
            : null,
          params.contextSnapshot ? JSON.stringify(params.contextSnapshot) : null,
          params.isAutoReply,
        ],
      );

      const inserted = rows[0]!;

      await this.db.query(
        `UPDATE public.chat_conversations
         SET
           last_message_id = $2::bigint,
           last_message_preview = $3,
           last_message_type = $4,
           last_message_sender_id = $5::bigint,
           last_message_at = CURRENT_TIMESTAMP,
           buyer_unread_count = CASE WHEN $6::boolean THEN buyer_unread_count ELSE buyer_unread_count + 1 END,
           seller_unread_count = CASE WHEN $6::boolean THEN seller_unread_count + 1 ELSE seller_unread_count END,
           last_auto_reply_at = CASE WHEN $7::boolean THEN CURRENT_TIMESTAMP ELSE last_auto_reply_at END,
           updated_at = CURRENT_TIMESTAMP
         WHERE conversation_id = $1::bigint`,
        [
          params.conversationInternalId,
          inserted.internalMessageId,
          preview,
          params.messageType,
          params.senderId,
          params.senderIsBuyer,
          Boolean(params.updateAutoReplyTimestamp),
        ],
      );

      return {
        messageId: inserted.messageId,
        conversationId: params.conversationUuid,
        senderId: String(params.senderId),
        senderName: inserted.senderName ?? 'Người dùng',
        messageType: params.messageType,
        content: params.content,
        attachmentUrl: params.attachmentUrl,
        contextType: params.contextType,
        contextSnapshot: params.contextSnapshot,
        isAutoReply: params.isAutoReply,
        readAt: null,
        createdAt: toIso(inserted.createdAt),
      };
    } catch {
      const sender = await this.resolveTargetUser(params.senderId).catch(() => null);
      const nowIso = new Date().toISOString();
      const msg: ChatMessageDto = {
        messageId: randomUUID(),
        conversationId: params.conversationUuid,
        senderId: String(params.senderId),
        senderName: sender?.fullName ?? 'Người dùng NEXUS',
        messageType: params.messageType,
        content: params.content,
        attachmentUrl: params.attachmentUrl,
        contextType: params.contextType,
        contextSnapshot: params.contextSnapshot,
        isAutoReply: params.isAutoReply,
        readAt: null,
        createdAt: nowIso,
      };
      const existingList = fallbackMessagesByInternalId.get(params.conversationInternalId) ?? [];
      existingList.push(msg);
      fallbackMessagesByInternalId.set(params.conversationInternalId, existingList);

      const rec = fallbackConversationsByUuid.get(params.conversationUuid);
      if (rec) {
        rec.lastMessagePreview = preview;
        rec.lastMessageType = params.messageType;
        rec.lastMessageSenderId = String(params.senderId);
        rec.lastMessageAt = nowIso;
        rec.updatedAt = nowIso;
        if (params.senderIsBuyer) {
          rec.sellerUnreadCount += 1;
        } else {
          rec.buyerUnreadCount += 1;
        }
        if (params.updateAutoReplyTimestamp) {
          rec.lastAutoReplyAt = nowIso;
        }
      }
      return msg;
    }
  }

  async markConversationRead(
    userId: string,
    conversationUuid: string,
  ): Promise<{
    updatedCount: number;
    readAt: string;
    conversation: ChatConversationSummary;
  } | null> {
    const existing = await this.getConversationByUuid(userId, conversationUuid);
    if (!existing) return null;

    const isBuyer = existing.viewerRole === 'BUYER';
    let updatedCount = 0;
    let readAtIso = new Date().toISOString();

    try {
      const nowRes = await this.db.query<{ readAt: Date | string }>(
        `UPDATE public.chat_messages
         SET read_at = COALESCE(read_at, CURRENT_TIMESTAMP)
         WHERE conversation_id = $1::bigint
           AND sender_id <> $2::bigint
           AND read_at IS NULL
         RETURNING read_at AS "readAt"`,
        [existing.internalId, userId],
      );

      await this.db.query(
        `UPDATE public.chat_conversations
         SET
           buyer_unread_count = CASE WHEN $2::boolean THEN 0 ELSE buyer_unread_count END,
           seller_unread_count = CASE WHEN $2::boolean THEN seller_unread_count ELSE 0 END,
           buyer_last_read_at = CASE WHEN $2::boolean THEN CURRENT_TIMESTAMP ELSE buyer_last_read_at END,
           seller_last_read_at = CASE WHEN $2::boolean THEN seller_last_read_at ELSE CURRENT_TIMESTAMP END
         WHERE conversation_id = $1::bigint`,
        [existing.internalId, isBuyer],
      );
      updatedCount = nowRes.rowCount ?? 0;
      readAtIso = toIso(nowRes.rows[0]?.readAt);
    } catch {
      const list = fallbackMessagesByInternalId.get(existing.internalId) ?? [];
      for (const m of list) {
        if (String(m.senderId) !== String(userId) && !m.readAt) {
          m.readAt = readAtIso;
          updatedCount += 1;
        }
      }
      const rec = fallbackConversationsByUuid.get(conversationUuid);
      if (rec) {
        if (isBuyer) {
          rec.buyerUnreadCount = 0;
          rec.buyerLastReadAt = readAtIso;
        } else {
          rec.sellerUnreadCount = 0;
          rec.sellerLastReadAt = readAtIso;
        }
      }
    }

    try {
      await this.db.query(
        `UPDATE public.notifications
         SET read_at = COALESCE(read_at, CURRENT_TIMESTAMP)
         WHERE user_id = $1::bigint
           AND notification_type = 'ChatMessageReceived'
           AND related_entity_id = $2::bigint
           AND read_at IS NULL`,
        [userId, existing.internalId],
      );
    } catch {
      // Ignore notification table sync issues
    }

    const updated = (await this.getConversationByUuid(userId, conversationUuid)) ?? existing;
    return {
      updatedCount,
      readAt: readAtIso,
      conversation: updated,
    };
  }

  async getUnreadSummary(userId: string): Promise<UnreadCountSummary> {
    await this.ensureSchema();
    try {
      const { rows } = await this.db.query<{
        buyerUnread: number;
        sellerUnread: number;
        unreadConversations: number;
      }>(
        `SELECT
           COALESCE(SUM(CASE WHEN buyer_id = $1::bigint THEN buyer_unread_count ELSE 0 END), 0)::int AS "buyerUnread",
           COALESCE(SUM(CASE WHEN seller_id = $1::bigint THEN seller_unread_count ELSE 0 END), 0)::int AS "sellerUnread",
           COUNT(*) FILTER (
             WHERE (buyer_id = $1::bigint AND buyer_unread_count > 0)
                OR (seller_id = $1::bigint AND seller_unread_count > 0)
           )::int AS "unreadConversations"
         FROM public.chat_conversations
         WHERE status = 'ACTIVE'
           AND (buyer_id = $1::bigint OR seller_id = $1::bigint)`,
        [userId],
      );

      const buyerUnread = Number(rows[0]?.buyerUnread ?? 0);
      const sellerUnread = Number(rows[0]?.sellerUnread ?? 0);
      return {
        totalUnread: buyerUnread + sellerUnread,
        buyerUnread,
        sellerUnread,
        unreadConversations: Number(rows[0]?.unreadConversations ?? 0),
      };
    } catch {
      let buyerUnread = 0;
      let sellerUnread = 0;
      let unreadConversations = 0;
      for (const rec of fallbackConversationsByUuid.values()) {
        if (rec.status !== 'ACTIVE') continue;
        if (String(rec.buyerId) === String(userId)) {
          buyerUnread += rec.buyerUnreadCount;
          if (rec.buyerUnreadCount > 0) unreadConversations += 1;
        } else if (String(rec.sellerId) === String(userId)) {
          sellerUnread += rec.sellerUnreadCount;
          if (rec.sellerUnreadCount > 0) unreadConversations += 1;
        }
      }
      return {
        totalUnread: buyerUnread + sellerUnread,
        buyerUnread,
        sellerUnread,
        unreadConversations,
      };
    }
  }

  async getSellerSettings(sellerId: string): Promise<SellerChatSettingsDto> {
    await this.ensureSchema();
    try {
      const { rows } = await this.db.query<{
        sellerId: string;
        autoReplyEnabled: boolean;
        autoReplyMode: AutoReplyMode;
        workStartTime: string;
        workEndTime: string;
        selectedTemplateCode: AutoReplyTemplateCode;
        autoReplyMessage: string;
        cooldownMinutes: number;
        quickFaqs: unknown;
        updatedAt: Date | string;
      }>(
        `SELECT
           seller_id::text AS "sellerId",
           auto_reply_enabled AS "autoReplyEnabled",
           auto_reply_mode AS "autoReplyMode",
           work_start_time AS "workStartTime",
           work_end_time AS "workEndTime",
           selected_template_code AS "selectedTemplateCode",
           auto_reply_message AS "autoReplyMessage",
           cooldown_minutes AS "cooldownMinutes",
           quick_faqs AS "quickFaqs",
           updated_at AS "updatedAt"
         FROM public.seller_chat_settings
         WHERE seller_id = $1::bigint
         LIMIT 1`,
        [sellerId],
      );

      if (rows[0]) {
        const r = rows[0];
        return {
          sellerId: String(r.sellerId),
          autoReplyEnabled: Boolean(r.autoReplyEnabled),
          autoReplyMode: r.autoReplyMode,
          workStartTime: r.workStartTime,
          workEndTime: r.workEndTime,
          selectedTemplateCode: r.selectedTemplateCode,
          autoReplyMessage: resolveTemplateMessage(r.selectedTemplateCode, r.autoReplyMessage),
          cooldownMinutes: Number(r.cooldownMinutes ?? 60),
          quickFaqs: parseQuickFaqs(r.quickFaqs),
          updatedAt: toIso(r.updatedAt),
          templates: AUTO_REPLY_TEMPLATES,
        };
      }
    } catch {
      const cached = fallbackSellerSettingsBySellerId.get(String(sellerId));
      if (cached) return cached;
    }

    return (
      fallbackSellerSettingsBySellerId.get(String(sellerId)) ?? {
        sellerId: String(sellerId),
        autoReplyEnabled: false,
        autoReplyMode: 'OFFLINE_ONLY',
        workStartTime: '08:00',
        workEndTime: '22:00',
        selectedTemplateCode: 'AWAY_DEFAULT',
        autoReplyMessage: resolveTemplateMessage('AWAY_DEFAULT'),
        cooldownMinutes: 60,
        quickFaqs: DEFAULT_QUICK_FAQS,
        updatedAt: new Date().toISOString(),
        templates: AUTO_REPLY_TEMPLATES,
      }
    );
  }

  async saveSellerSettings(
    sellerId: string,
    input: UpdateSellerChatSettingsInput,
  ): Promise<SellerChatSettingsDto> {
    await this.ensureSchema();
    const resolvedMessage = resolveTemplateMessage(
      input.selectedTemplateCode,
      input.autoReplyMessage,
    );

    const nextSettings: SellerChatSettingsDto = {
      sellerId: String(sellerId),
      autoReplyEnabled: input.autoReplyEnabled,
      autoReplyMode: input.autoReplyMode,
      workStartTime: input.workStartTime,
      workEndTime: input.workEndTime,
      selectedTemplateCode: input.selectedTemplateCode,
      autoReplyMessage: resolvedMessage,
      cooldownMinutes: input.cooldownMinutes,
      quickFaqs: parseQuickFaqs(input.quickFaqs),
      updatedAt: new Date().toISOString(),
      templates: AUTO_REPLY_TEMPLATES,
    };
    fallbackSellerSettingsBySellerId.set(String(sellerId), nextSettings);

    try {
      await this.db.query(
        `INSERT INTO public.seller_chat_settings (
           seller_id,
           auto_reply_enabled,
           auto_reply_mode,
           work_start_time,
           work_end_time,
           selected_template_code,
           auto_reply_message,
           cooldown_minutes,
           quick_faqs,
           updated_at
         )
         VALUES ($1::bigint, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, CURRENT_TIMESTAMP)
         ON CONFLICT (seller_id)
         DO UPDATE SET
           auto_reply_enabled = EXCLUDED.auto_reply_enabled,
           auto_reply_mode = EXCLUDED.auto_reply_mode,
           work_start_time = EXCLUDED.work_start_time,
           work_end_time = EXCLUDED.work_end_time,
           selected_template_code = EXCLUDED.selected_template_code,
           auto_reply_message = EXCLUDED.auto_reply_message,
           cooldown_minutes = EXCLUDED.cooldown_minutes,
           quick_faqs = EXCLUDED.quick_faqs,
           updated_at = CURRENT_TIMESTAMP`,
        [
          sellerId,
          input.autoReplyEnabled,
          input.autoReplyMode,
          input.workStartTime,
          input.workEndTime,
          input.selectedTemplateCode,
          resolvedMessage,
          input.cooldownMinutes,
          JSON.stringify(input.quickFaqs),
        ],
      );
      return await this.getSellerSettings(sellerId);
    } catch {
      return nextSettings;
    }
  }

  async getPublicSellerFaqs(sellerUserOrUuid: string): Promise<{
    sellerId: string;
    sellerName: string;
    quickFaqs: QuickFaqItem[];
  } | null> {
    const target = await this.resolveTargetUser(sellerUserOrUuid);
    if (!target) return null;
    const settings = await this.getSellerSettings(target.userId);
    return {
      sellerId: target.userId,
      sellerName: target.fullName,
      quickFaqs: settings.quickFaqs,
    };
  }

  async recordBellNotificationIfNeeded(params: {
    recipientUserId: string;
    senderName: string;
    preview: string;
    conversationInternalId: string;
    cooldownMinutes?: number;
  }): Promise<boolean> {
    try {
      const cooldownMin = Math.max(1, params.cooldownMinutes ?? 10);

      // Check if an unread or recent notification for this conversation was already created within cooldownMin
      const recent = await this.db.query<{ count: number }>(
        `SELECT count(*)::int AS "count"
         FROM public.notifications
         WHERE user_id = $1::bigint
           AND notification_type = 'ChatMessageReceived'
           AND related_entity_id = $2::bigint
           AND created_at >= (CURRENT_TIMESTAMP - ($3::int * INTERVAL '1 minute'))`,
        [params.recipientUserId, params.conversationInternalId, cooldownMin],
      );

      if ((recent.rows[0]?.count ?? 0) > 0) {
        return false;
      }

      await this.db.query(
        `INSERT INTO public.notifications (
           user_id,
           notification_type,
           channel,
           title,
           content,
           status,
           mandatory,
           related_entity_type,
           related_entity_id,
           sent_at
         )
         VALUES (
           $1::bigint,
           'ChatMessageReceived',
           'IN_APP',
           $2,
           $3,
           'SENT',
           false,
           'CHAT_CONVERSATION',
           $4::bigint,
           CURRENT_TIMESTAMP
         )`,
        [
          params.recipientUserId,
          `Bạn có tin nhắn mới từ ${params.senderName}`,
          params.preview.slice(0, 220),
          params.conversationInternalId,
        ],
      );

      return true;
    } catch {
      return false;
    }
  }
}
