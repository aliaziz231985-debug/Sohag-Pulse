import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  FileText,
  Lock,
  Paperclip,
  Send,
  X,
} from 'lucide-react';
import { useToast } from '../hooks/useToast';
import {
  markChatMessageRead,
  sendPrivateChatMessage,
  subscribeReportChat,
} from '../services/chatService';
import { toMillis } from '../services/reportService';
import { validateSupportingDocument } from '../services/storageService';
import type { IssueCategoryId, Language, ReportChatMessage, UserRole } from '../types';
import { cn } from '../utilities/cn';
import { isSafeFileUrl } from '../utilities/url';
import { StoredFileLink, StoredImage } from './StoredAttachment';
import { Button, Modal, SkeletonChatList } from './ui';

interface PrivateReportChatProps {
  language: Language;
  reportId: string;
  reportReference: string;
  reportOwnerId: string;
  reportDepartmentId?: IssueCategoryId | 'unassigned';
  currentUid: string;
  currentName: string;
  currentRole: UserRole;
}

function formatTime(value: unknown, language: Language): string {
  const ms = toMillis(value);
  if (!ms) return language === 'ar' ? 'الآن' : 'Now';
  return new Date(ms).toLocaleTimeString(language === 'ar' ? 'ar-EG' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function PrivateReportChat({
  language,
  reportId,
  reportReference,
  reportOwnerId,
  reportDepartmentId,
  currentUid,
  currentName,
  currentRole,
}: PrivateReportChatProps) {
  const isAr = language === 'ar';
  const { showToast } = useToast();
  const [messages, setMessages] = useState<ReportChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [sending, setSending] = useState(false);
  const [previewImage, setPreviewImage] = useState<{ url: string; name: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMessages([]);
    setText('');
    setAttachment(null);
    setUploadProgress(0);
    setLoading(true);
    const unsub = subscribeReportChat(
      reportId,
      (items) => {
        setMessages(items);
        setLoading(false);
        // Mark incoming unread messages as read
        for (const msg of items) {
          if (msg.senderId !== currentUid && !msg.readBy?.includes(currentUid)) {
            void markChatMessageRead(reportId, msg.id, currentUid);
          }
        }
      },
      () => setLoading(false)
    );
    return unsub;
  }, [reportId, currentUid]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const err = validateSupportingDocument(file);
    if (err === 'type') {
      showToast({
        variant: 'warning',
        title: isAr
          ? 'يُسمح فقط بملفات PDF وJPG وPNG وWebP.'
          : 'Only PDF, JPG, PNG, and WebP attachments are allowed.',
      });
      return;
    }
    if (err === 'size') {
      showToast({
        variant: 'warning',
        title: isAr ? 'الحد الأقصى للمرفق 300 ميجابايت.' : 'Attachment must be 300 MB or smaller.',
      });
      return;
    }
    setAttachment(file);
    e.target.value = '';
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() && !attachment) return;
    setSending(true);
    setUploadProgress(0);
    try {
      await sendPrivateChatMessage(
        {
          reportId,
          reportReference,
          reportOwnerId,
          reportDepartmentId,
          senderId: currentUid,
          senderName: currentName,
          senderRole: currentRole,
          text,
          attachmentFile: attachment,
        },
        setUploadProgress
      );
      setText('');
      setAttachment(null);
      setUploadProgress(0);
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      const title =
        raw.includes('650 KB') || raw.toLowerCase().includes('too large')
          ? isAr
            ? 'حجم الملف كبير جداً (الحد الأقصى 650 كيلوبايت لملفات PDF).'
            : raw
          : raw.toLowerCase().includes('unsupported')
            ? isAr
              ? 'نوع الملف غير مدعوم. استخدم JPG أو PNG أو WebP أو PDF.'
              : raw
            : isAr
              ? 'تعذر إرسال الرسالة.'
              : 'Failed to send message.';
      showToast({
        variant: 'error',
        title,
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="rounded-lg border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#21150F] overflow-hidden flex flex-col">
      {/* Channel Privacy Banner */}
      <div className="flex items-center justify-between gap-2 border-b border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#4A2C1D] dark:bg-[#2E1A10] px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#FFFFFF]">
          <Lock className="h-3.5 w-3.5 text-[#D6C5AA]" />
          <span>{isAr ? 'محادثة خاصة بالبلاغ' : 'Private Report Chat'}</span>
        </div>
        <span className="text-[11px] text-[#F5F0E6]">
          {isAr
            ? 'مرئية فقط للمواطن وفريق الجهة المختصة'
            : 'Citizen & assigned department staff only'}
        </span>
      </div>

      {/* Messages List */}
      <div className="max-h-72 min-h-[180px] overflow-y-auto p-3.5 space-y-3 bg-[#FFFFFF] dark:bg-[#150D09]">
        {loading ? (
          <SkeletonChatList count={3} />
        ) : messages.length === 0 ? (
          <p className="text-xs text-center text-[#6E5242] dark:text-[#C0B099] py-8">
            {isAr
              ? 'لا توجد رسائل بعد. ابدأ التواصل المباشر والخاص حول هذا البلاغ.'
              : 'No messages yet. Start a direct private conversation about this report.'}
          </p>
        ) : (
          messages.map((msg) => {
            const mine = msg.senderId === currentUid;
            const readByOther = msg.readBy?.some((uid) => uid !== msg.senderId);
            const isImage = msg.attachmentType?.startsWith('image/');
            return (
              <div
                key={msg.id}
                className={cn('flex flex-col max-w-[85%]', mine ? 'ms-auto items-end' : 'me-auto items-start')}
              >
                <span className="text-[10px] text-[#6E5242] dark:text-[#C0B099] mb-0.5 px-1">
                  {msg.senderRole === 'citizen'
                    ? isAr
                      ? 'المواطن'
                      : 'Citizen'
                    : msg.senderRole === 'super_admin'
                      ? isAr
                        ? 'الإدارة العليا'
                        : 'Super Admin'
                      : isAr
                        ? 'مسؤول القطاع'
                        : 'Department Official'}{' '}
                  · {msg.senderName}
                </span>
                <div
                  className={cn(
                    'rounded-lg px-3 py-2 text-xs leading-relaxed space-y-1.5 border',
                    mine
                      ? 'bg-[#4A2C1D] text-[#FFFFFF] border-[#4A2C1D] dark:bg-[#D6C5AA] dark:text-[#2B1910] dark:border-[#D6C5AA]'
                      : 'bg-[#F5F0E6] text-[#2B1910] border-[#E0D5C1] dark:bg-[#2C1C14] dark:text-[#FFFFFF] dark:border-[#4D3426]'
                  )}
                >
                  {msg.text && <p className="whitespace-pre-wrap break-words">{msg.text}</p>}
                  {isSafeFileUrl(msg.attachmentUrl) && (
                    isImage ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewImage({
                            url: msg.attachmentUrl as string,
                            name: msg.attachmentName || 'attachment.webp',
                          })
                        }
                        className="block overflow-hidden rounded border border-white/20 cursor-pointer"
                      >
                        <StoredImage
                          url={msg.attachmentUrl}
                          alt={msg.attachmentName || 'Attachment'}
                          className="max-h-44 w-auto min-w-[80px] object-cover"
                        />
                      </button>
                    ) : (
                      <StoredFileLink
                        url={msg.attachmentUrl}
                        fileName={msg.attachmentName || 'attachment.pdf'}
                        className="inline-flex items-center gap-1.5 underline font-medium"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate max-w-[180px]">{msg.attachmentName || 'Attachment'}</span>
                      </StoredFileLink>
                    )
                  )}
                </div>
                <div className="flex items-center gap-1 text-[10px] text-[#6E5242] dark:text-[#C0B099] mt-0.5 px-1">
                  <span>{formatTime(msg.createdAt, language)}</span>
                  {mine && (
                    readByOther ? (
                      <CheckCheck className="h-3 w-3 text-[#4A2C1D] dark:text-[#D6C5AA]" aria-label="Read" />
                    ) : (
                      <Check className="h-3 w-3" aria-label="Sent" />
                    )
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => void handleSend(e)}
        className="border-t border-[#E0D5C1] dark:border-[#3F2A1E] p-2.5 space-y-2 bg-[#F5F0E6] dark:bg-[#21150F]"
      >
        {attachment && (
          <div className="flex items-center justify-between gap-2 rounded bg-[#FAF7F2] dark:bg-[#2C1C14] px-2.5 py-1.5 text-[11px] text-[#7A4E2D] dark:text-[#E4D7C3]">
            <span className="truncate">
              {attachment.name}
              {sending && uploadProgress > 0 ? ` (${uploadProgress}%)` : ''}
            </span>
            <button
              type="button"
              onClick={() => setAttachment(null)}
              disabled={sending}
              className="cursor-pointer"
              aria-label="Remove attachment"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={sending}
            aria-label={isAr ? 'إرفاق ملف' : 'Attach file'}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#1A100B] text-[#2B1910] dark:text-[#F5F0E6] hover:border-[#D6C5AA] cursor-pointer"
          >
            <Paperclip className="h-4 w-4" />
          </button>
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={1500}
            placeholder={isAr ? 'اكتب رسالة خاصة...' : 'Write a private message...'}
            className="h-9 flex-1 rounded-md border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#1A100B] px-3 text-xs text-[#2B1910] dark:text-[#FFFFFF] placeholder:text-[#856856] focus:outline-none focus:ring-2 focus:ring-[#D6C5AA]/50"
          />
          <Button type="submit" variant="accent" size="sm" disabled={sending || (!text.trim() && !attachment)}>
            <Send className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{isAr ? 'إرسال' : 'Send'}</span>
          </Button>
        </div>
      </form>

      <Modal
        open={Boolean(previewImage)}
        onClose={() => setPreviewImage(null)}
        title={previewImage?.name || (isAr ? 'معاينة المرفق' : 'Attachment Preview')}
        maxWidth="lg"
        footer={
          previewImage && (
            <StoredFileLink
              url={previewImage.url}
              fileName={previewImage.name}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#21150F] px-3 py-1.5 text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA] hover:border-[#4A2C1D]"
            >
              <span>{isAr ? 'فتح / تحميل' : 'Open / Download'}</span>
            </StoredFileLink>
          )
        }
      >
        {previewImage && (
          <StoredImage
            url={previewImage.url}
            alt={previewImage.name}
            eager
            className="w-full max-h-[70vh] object-contain rounded-md"
          />
        )}
      </Modal>
    </div>
  );
}
