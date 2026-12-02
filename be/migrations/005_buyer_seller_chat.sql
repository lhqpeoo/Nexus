-- =============================================================================
-- Migration 005: Buyer <-> Seller Real-time Chat & Auto-Reply System
-- =============================================================================

-- 1. Bảng hội thoại 1-1 giữa Buyer và Seller
CREATE TABLE IF NOT EXISTS public.chat_conversations (
  conversation_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  uuid uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  buyer_id bigint NOT NULL,
  seller_id bigint NOT NULL,
  last_message_id bigint,
  last_message_preview character varying(255),
  last_message_type character varying(30) DEFAULT 'TEXT'::character varying,
  last_message_sender_id bigint,
  last_message_at timestamp without time zone,
  buyer_unread_count integer NOT NULL DEFAULT 0,
  seller_unread_count integer NOT NULL DEFAULT 0,
  buyer_last_read_at timestamp without time zone,
  seller_last_read_at timestamp without time zone,
  last_auto_reply_at timestamp without time zone,
  status character varying(30) NOT NULL DEFAULT 'ACTIVE'::character varying,
  created_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chat_conversations_pkey PRIMARY KEY (conversation_id),
  CONSTRAINT uq_chat_conversations_buyer_seller UNIQUE (buyer_id, seller_id),
  CONSTRAINT chk_chat_conversations_different_users CHECK (buyer_id <> seller_id),
  CONSTRAINT fk_chat_conversations_buyer_id FOREIGN KEY (buyer_id) REFERENCES public.users(user_id),
  CONSTRAINT fk_chat_conversations_seller_id FOREIGN KEY (seller_id) REFERENCES public.users(user_id)
);

-- 2. Bảng tin nhắn trong hội thoại
CREATE TABLE IF NOT EXISTS public.chat_messages (
  message_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  uuid uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  conversation_id bigint NOT NULL,
  sender_id bigint NOT NULL,
  message_type character varying(30) NOT NULL DEFAULT 'TEXT'::character varying,
  content text,
  attachment_url text,
  context_type character varying(30),
  context_entity_id bigint,
  context_snapshot jsonb,
  is_auto_reply boolean NOT NULL DEFAULT false,
  read_at timestamp without time zone,
  deleted_at timestamp without time zone,
  created_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chat_messages_pkey PRIMARY KEY (message_id),
  CONSTRAINT fk_chat_messages_conversation_id FOREIGN KEY (conversation_id) REFERENCES public.chat_conversations(conversation_id) ON DELETE CASCADE,
  CONSTRAINT fk_chat_messages_sender_id FOREIGN KEY (sender_id) REFERENCES public.users(user_id)
);

-- 3. Bảng cấu hình Tin nhắn tự động & FAQ nhanh của Seller
CREATE TABLE IF NOT EXISTS public.seller_chat_settings (
  seller_id bigint NOT NULL,
  auto_reply_enabled boolean NOT NULL DEFAULT false,
  auto_reply_mode character varying(30) NOT NULL DEFAULT 'OFFLINE_ONLY'::character varying,
  work_start_time character varying(5) NOT NULL DEFAULT '08:00'::character varying,
  work_end_time character varying(5) NOT NULL DEFAULT '22:00'::character varying,
  selected_template_code character varying(50) NOT NULL DEFAULT 'AWAY_DEFAULT'::character varying,
  auto_reply_message text NOT NULL DEFAULT 'Chào bạn! Cảm ơn bạn đã nhắn tin cho Shop. Hiện tại mình đang bận hoặc tạm thời ngoại tuyến, mình sẽ phản hồi bạn trong thời gian sớm nhất nhé!'::text,
  cooldown_minutes integer NOT NULL DEFAULT 60,
  quick_faqs jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT seller_chat_settings_pkey PRIMARY KEY (seller_id),
  CONSTRAINT fk_seller_chat_settings_seller_id FOREIGN KEY (seller_id) REFERENCES public.users(user_id) ON DELETE CASCADE
);

-- 4. Indexes tối ưu tốc độ truy vấn
CREATE INDEX IF NOT EXISTS idx_chat_conversations_buyer_updated
  ON public.chat_conversations (buyer_id, last_message_at DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_chat_conversations_seller_updated
  ON public.chat_conversations (seller_id, last_message_at DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_chat_messages_conversation_created
  ON public.chat_messages (conversation_id, created_at DESC, message_id DESC);

-- 5. Bật Row Level Security (RLS) chuẩn bảo mật Supabase
ALTER TABLE public.chat_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_chat_settings ENABLE ROW LEVEL SECURITY;
