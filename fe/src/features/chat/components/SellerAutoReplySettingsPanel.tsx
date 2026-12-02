import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { chatService } from '../services/chat-service';
import type {
  AutoReplyMode,
  AutoReplyTemplate,
  AutoReplyTemplateCode,
  QuickFaqItem,
  UpdateSellerChatSettingsPayload,
} from '../types/chat-types';

const FALLBACK_TEMPLATES: AutoReplyTemplate[] = [
  {
    code: 'AWAY_DEFAULT',
    label: 'Tạm vắng mặt (Mặc định)',
    description: 'Phù hợp khi Shop tạm thời không trực máy hoặc đang ngoài giờ.',
    defaultMessage:
      'Chào bạn! Cảm ơn bạn đã nhắn tin cho Shop. Hiện tại mình đang bận hoặc tạm thời ngoại tuyến, mình sẽ phản hồi bạn trong thời gian sớm nhất nhé!',
  },
  {
    code: 'BUSY_PACKING',
    label: 'Đang đóng gói đơn hàng',
    description: 'Báo khách Shop đang bận soạn hàng tại kho và hướng dẫn để lại thông tin.',
    defaultMessage:
      'Xin chào! Hiện Shop đang tập trung đóng gói đơn hàng để kịp giao cho đơn vị vận chuyển. Bạn vui lòng để lại mã sản phẩm hoặc câu hỏi, Shop sẽ kiểm tra và trả lời bạn ngay nhé!',
  },
  {
    code: 'AFTER_HOURS',
    label: 'Ngoài giờ làm việc',
    description: 'Tự động thông báo khung giờ hoạt động của Shop cho khách.',
    defaultMessage:
      'Cảm ơn bạn đã liên hệ! Hiện tại đã ngoài khung giờ trực chat của Shop. Bạn cứ để lại lời nhắn, đội ngũ CSKH sẽ ưu tiên hỗ trợ bạn ngay đầu ca làm việc tiếp theo ạ!',
  },
  {
    code: 'QUALITY_GUARANTEE',
    label: 'Cam kết chính hãng & Bảo hành',
    description: 'Tạo sự yên tâm ngay lập tức cho khách hỏi mua hoặc đấu giá.',
    defaultMessage:
      'Chào bạn! Tất cả sản phẩm và vật phẩm đấu giá tại Shop đều cam kết chuẩn mô tả 100%, hỗ trợ đồng kiểm khi nhận hàng. Bạn cần tư vấn chi tiết mẫu nào cứ nhắn mình nhé!',
  },
  {
    code: 'CUSTOM',
    label: 'Tùy chỉnh lời chào riêng',
    description: 'Tự soạn nội dung tin nhắn tự động theo phong cách riêng của Shop.',
    defaultMessage:
      'Chào bạn! Cảm ơn bạn đã quan tâm đến sản phẩm của Shop. Mình sẽ phản hồi bạn ngay trong ít phút nữa nhé!',
  },
];

export function SellerAutoReplySettingsPanel({ onBackToChat }: { onBackToChat: () => void }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [templates, setTemplates] = useState<AutoReplyTemplate[]>(FALLBACK_TEMPLATES);
  const [form, setForm] = useState<UpdateSellerChatSettingsPayload>({
    autoReplyEnabled: true,
    autoReplyMode: 'OFFLINE_ONLY',
    workStartTime: '08:00',
    workEndTime: '22:00',
    selectedTemplateCode: 'AWAY_DEFAULT',
    autoReplyMessage: FALLBACK_TEMPLATES[0]!.defaultMessage,
    cooldownMinutes: 60,
    quickFaqs: [],
  });

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void chatService
      .getSellerSettings(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setTemplates(res.templates.length > 0 ? res.templates : FALLBACK_TEMPLATES);
        setForm({
          autoReplyEnabled: res.autoReplyEnabled,
          autoReplyMode: res.autoReplyMode,
          workStartTime: res.workStartTime,
          workEndTime: res.workEndTime,
          selectedTemplateCode: res.selectedTemplateCode,
          autoReplyMessage: res.autoReplyMessage,
          cooldownMinutes: res.cooldownMinutes,
          quickFaqs: res.quickFaqs,
        });
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          toast.error(err instanceof Error ? err.message : 'Không tải được cài đặt tự động trả lời.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const handleSelectTemplate = (code: AutoReplyTemplateCode) => {
    const found = templates.find((t) => t.code === code);
    setForm((prev) => ({
      ...prev,
      selectedTemplateCode: code,
      autoReplyMessage:
        code === 'CUSTOM' ? prev.autoReplyMessage : (found?.defaultMessage ?? prev.autoReplyMessage),
    }));
  };

  const handleAddFaq = () => {
    if (form.quickFaqs.length >= 6) {
      toast.warning('Tối đa 6 câu hỏi thường gặp (FAQ) để hiển thị gọn gàng cho khách.');
      return;
    }
    setForm((prev) => ({
      ...prev,
      quickFaqs: [
        ...prev.quickFaqs,
        {
          id: `faq-${Date.now()}`,
          question: 'Sản phẩm này còn hàng sẵn không Shop?',
          answer: 'Dạ sản phẩm hiện vẫn còn hàng sẵn tại kho, bạn có thể đặt đơn ngay nhé!',
        },
      ],
    }));
  };

  const handleUpdateFaq = (index: number, field: keyof QuickFaqItem, value: string) => {
    setForm((prev) => ({
      ...prev,
      quickFaqs: prev.quickFaqs.map((item, i) => (i === index ? { ...item, [field]: value } : item)),
    }));
  };

  const handleRemoveFaq = (index: number) => {
    setForm((prev) => ({
      ...prev,
      quickFaqs: prev.quickFaqs.filter((_, i) => i !== index),
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await chatService.updateSellerSettings(form);
      setForm({
        autoReplyEnabled: saved.autoReplyEnabled,
        autoReplyMode: saved.autoReplyMode,
        workStartTime: saved.workStartTime,
        workEndTime: saved.workEndTime,
        selectedTemplateCode: saved.selectedTemplateCode,
        autoReplyMessage: saved.autoReplyMessage,
        cooldownMinutes: saved.cooldownMinutes,
        quickFaqs: saved.quickFaqs,
      });
      toast.success('Đã lưu cấu hình Trợ lý Chat tự động & FAQ của Gian hàng!');
      onBackToChat();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lưu cấu hình.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-8 text-xs text-slate-500">
        <span className="mb-3 h-6 w-6 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
        Đang tải cấu hình Trợ lý Chat tự động của Shop...
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-slate-50">
      <div className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            🤖 Trợ lý Phản hồi Tự động &amp; Câu hỏi nhanh (FAQ)
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Tự động trả lời khi khách nhắn tin lúc bạn bận, ngoại tuyến hoặc ngoài giờ làm việc.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToChat}
          className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          ← Quay lại hộp thư
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
        {/* Bật / tắt Auto-Reply */}
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div>
            <div className="font-bold text-slate-800">Kích hoạt Tin nhắn phản hồi tự động</div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Hệ thống tự động gửi lời chào khi khách hàng nhắn tin theo điều kiện bên dưới.
            </p>
          </div>
          <label className="relative inline-flex cursor-pointer items-center">
            <input
              type="checkbox"
              checked={form.autoReplyEnabled}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, autoReplyEnabled: e.target.checked }))
              }
              className="peer sr-only"
            />
            <div className="h-6 w-11 rounded-full bg-slate-200 peer-checked:bg-[#16835d] after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-all peer-checked:after:translate-x-full" />
          </label>
        </div>

        {/* Chế độ kích hoạt & Khung giờ */}
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="font-bold text-slate-800">Điều kiện gửi tin nhắn tự động</div>
          <div className="grid gap-2 sm:grid-cols-3">
            {(
              [
                {
                  mode: 'OFFLINE_ONLY',
                  title: 'Khi tôi ngoại tuyến',
                  desc: 'Chỉ gửi khi Shop không mở cửa sổ kết nối',
                },
                {
                  mode: 'OUTSIDE_HOURS',
                  title: 'Ngoài giờ làm việc',
                  desc: 'Gửi khi ngoài giờ trực hoặc khi ngoại tuyến',
                },
                {
                  mode: 'ALWAYS_FIRST',
                  title: 'Luôn gửi lời chào đầu',
                  desc: 'Gửi ngay ở tin nhắn đầu tiên của khách',
                },
              ] as { mode: AutoReplyMode; title: string; desc: string }[]
            ).map((opt) => (
              <button
                key={opt.mode}
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, autoReplyMode: opt.mode }))}
                className={`cursor-pointer rounded-xl border p-3 text-left transition ${
                  form.autoReplyMode === opt.mode
                    ? 'border-[#16835d] bg-emerald-50/70 ring-1 ring-[#16835d]'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="font-bold text-slate-800">{opt.title}</div>
                <div className="mt-1 text-[10.5px] leading-snug text-slate-500">{opt.desc}</div>
              </button>
            ))}
          </div>

          <div className="grid gap-3 pt-2 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Giờ bắt đầu ca trực
              </label>
              <input
                type="time"
                value={form.workStartTime}
                onChange={(e) => setForm((prev) => ({ ...prev, workStartTime: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-[#16835d] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Giờ kết thúc ca trực
              </label>
              <input
                type="time"
                value={form.workEndTime}
                onChange={(e) => setForm((prev) => ({ ...prev, workEndTime: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-[#16835d] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Giãn cách chống lặp (phút)
              </label>
              <input
                type="number"
                min={1}
                max={1440}
                value={form.cooldownMinutes}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    cooldownMinutes: Math.max(1, Number(e.target.value) || 60),
                  }))
                }
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-[#16835d] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Mẫu tin nhắn tự động có sẵn */}
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="font-bold text-slate-800">Chọn mẫu tin nhắn tự động hoặc tự soạn</div>
          <div className="flex flex-wrap gap-1.5">
            {templates.map((tpl) => (
              <button
                key={tpl.code}
                type="button"
                onClick={() => handleSelectTemplate(tpl.code)}
                className={`cursor-pointer rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                  form.selectedTemplateCode === tpl.code
                    ? 'border-[#16835d] bg-[#16835d] text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-emerald-50 hover:text-[#16835d]'
                }`}
              >
                {tpl.label}
              </button>
            ))}
          </div>
          <textarea
            rows={3}
            value={form.autoReplyMessage}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                selectedTemplateCode: 'CUSTOM',
                autoReplyMessage: e.target.value,
              }))
            }
            placeholder="Nhập nội dung tin nhắn tự động gửi cho khách hàng..."
            className="w-full rounded-xl border border-slate-200 p-3 text-xs leading-relaxed text-slate-800 focus:border-[#16835d] focus:outline-none"
          />
        </div>

        {/* Bộ câu hỏi thường gặp (Quick FAQ Chips) */}
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-bold text-slate-800">
                Thẻ Câu hỏi nhanh (Quick FAQ) hiển thị cho Khách mua
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Khách bấm vào câu hỏi sẽ nhận được câu trả lời tự động ngay lập tức.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddFaq}
              className="cursor-pointer rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-[#16835d] hover:bg-emerald-100"
            >
              + Thêm câu hỏi
            </button>
          </div>

          <div className="space-y-2.5">
            {form.quickFaqs.map((faq, idx) => (
              <div
                key={faq.id}
                className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#16835d]">
                    Câu hỏi nhanh #{idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveFaq(idx)}
                    className="cursor-pointer text-[11px] font-semibold text-rose-600 hover:underline"
                  >
                    Xóa
                  </button>
                </div>
                <input
                  type="text"
                  value={faq.question}
                  onChange={(e) => handleUpdateFaq(idx, 'question', e.target.value)}
                  placeholder="Ví dụ: Sản phẩm này còn hàng không Shop?"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-[#16835d] focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={faq.answer}
                  onChange={(e) => handleUpdateFaq(idx, 'answer', e.target.value)}
                  placeholder="Câu trả lời tự động của Shop..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 focus:border-[#16835d] focus:outline-none"
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-white px-5 py-3">
        <button
          type="button"
          onClick={onBackToChat}
          className="cursor-pointer rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          Hủy
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="cursor-pointer rounded-lg bg-[#16835d] px-5 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#0d5f45] disabled:opacity-50"
        >
          {saving ? 'Đang lưu...' : 'Lưu cài đặt tự động'}
        </button>
      </div>
    </div>
  );
}
