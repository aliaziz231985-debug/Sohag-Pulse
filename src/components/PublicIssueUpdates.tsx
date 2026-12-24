import { useEffect, useRef, useState } from 'react';
import { Camera, Megaphone, Trash2 } from 'lucide-react';
import { useNotifications } from '../hooks/useNotifications';
import { useToast } from '../hooks/useToast';
import {
  postPublicIssueUpdate,
  subscribePublicIssueUpdates,
} from '../services/chatService';
import { toMillis } from '../services/reportService';
import { validateImageFile } from '../services/storageService';
import type {
  IssueCategoryId,
  Language,
  PublicIssueUpdate,
  ReportStatus,
} from '../types';
import { isSafeFileUrl } from '../utilities/url';
import { StoredFileLink, StoredImage } from './StoredAttachment';
import { Button, Select, SkeletonFeedList, Textarea } from './ui';

interface PublicIssueUpdatesProps {
  language: Language;
  issueId: string;
  issueCode: string;
  departmentId: IssueCategoryId;
  canPost: boolean;
  authorUid?: string;
  authorRoleLabel?: string;
  defaultStatus?: ReportStatus;
  linkedReporterUids?: string[];
}

function formatDate(value: unknown, language: Language): string {
  const ms = toMillis(value);
  if (!ms) return language === 'ar' ? 'الآن' : 'Just now';
  return new Date(ms).toLocaleString(language === 'ar' ? 'ar-EG' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function PublicIssueUpdates({
  language,
  issueId,
  issueCode,
  departmentId,
  canPost,
  authorUid = '',
  authorRoleLabel = 'Department Official',
  defaultStatus = 'in_progress',
  linkedReporterUids = [],
}: PublicIssueUpdatesProps) {
  const isAr = language === 'ar';
  const { showToast } = useToast();
  const { notifyAction } = useNotifications();
  const [updates, setUpdates] = useState<PublicIssueUpdate[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<ReportStatus>(defaultStatus);
  const [message, setMessage] = useState('');
  const [proofFiles, setProofFiles] = useState<File[]>([]);
  const [posting, setPosting] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setStatus(defaultStatus);
  }, [defaultStatus]);

  useEffect(() => {
    setProofFiles([]);
    setMessage('');
  }, [issueId]);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribePublicIssueUpdates(
      issueId,
      (items) => {
        setUpdates(items);
        setLoading(false);
      },
      () => setLoading(false)
    );
    return unsub;
  }, [issueId]);

  const handleAddFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const incoming = Array.from(e.target.files ?? []);
    const valid = incoming.filter((f) => validateImageFile(f) === null);
    if (valid.length < incoming.length) {
      showToast({
        variant: 'warning',
        title: isAr
          ? 'تم تجاهل بعض الملفات (يُسمح فقط بصور JPG أو PNG أو WebP حتى 300 ميجابايت).'
          : 'Some files were skipped (only JPG, PNG, or WebP images up to 300 MB are allowed).',
      });
    }
    setProofFiles((prev) => [...prev, ...valid].slice(0, 5));
    e.target.value = '';
  };

  const handlePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canPost || !authorUid || message.trim().length < 3) return;
    setPosting(true);
    try {
      await postPublicIssueUpdate({
        issueId,
        issueCode,
        departmentId,
        authorUid,
        authorRoleLabel,
        status,
        message,
        proofFiles,
        linkedReporterUids,
      });
      setMessage('');
      setProofFiles([]);
      notifyAction({
        type: 'department_update',
        variant: 'success',
        titleEn: `Public update posted · ${issueCode}`,
        titleAr: `تم نشر تحديث عام · ${issueCode}`,
        bodyEn: `${linkedReporterUids.length} linked reporter(s) notified.`,
        bodyAr: `تم إشعار المبلغين المرتبطين (${linkedReporterUids.length}).`,
        targetIssueId: issueId,
      });
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      const title =
        raw.toLowerCase().includes('too large') || raw.includes('650 KB')
          ? isAr
            ? 'حجم الصورة كبير جداً بعد الضغط. جرّب صورة أصغر.'
            : raw
          : isAr
            ? 'تعذر نشر التحديث.'
            : 'Failed to post update.';
      showToast({
        variant: 'error',
        title,
      });
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="rounded-lg border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#21150F] overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#4A2C1D] dark:bg-[#2E1A10] px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#FFFFFF]">
          <Megaphone className="h-3.5 w-3.5 text-[#D6C5AA]" />
          <span>{isAr ? 'تحديثات القضية العامة' : 'Public Issue Updates'}</span>
        </div>
        <span className="text-[11px] text-[#F5F0E6]">
          {isAr
            ? 'منشورات رسمية بدون بيانات شخصية'
            : 'Official progress posts · No personal contact info'}
        </span>
      </div>

      <div className="p-3.5 space-y-4">
        {canPost && (
          <form onSubmit={(e) => void handlePost(e)} className="space-y-3 border-b border-[#E0D5C1] dark:border-[#3F2A1E] pb-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Select
                label={isAr ? 'الحالة المرفقة' : 'Update status'}
                value={status}
                onChange={(e) => setStatus(e.target.value as ReportStatus)}
                options={[
                  { value: 'under_review', label: isAr ? 'قيد المراجعة' : 'Under Review' },
                  { value: 'assigned', label: isAr ? 'مُسند' : 'Assigned' },
                  { value: 'in_progress', label: isAr ? 'جارٍ التنفيذ' : 'In Progress' },
                  { value: 'resolved', label: isAr ? 'تم الحل' : 'Resolved' },
                  { value: 'reopened', label: isAr ? 'معاد فتحه' : 'Reopened' },
                ]}
              />
              <div className="sm:col-span-2">
                <Textarea
                  label={isAr ? 'تحديث رسمي للمبلغين المرتبطين' : 'Official progress message (visible to linked reporters)'}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={2}
                  maxLength={1000}
                  placeholder={
                    isAr
                      ? 'مثال: تحركت فرقة الصيانة للموقع وسيتم الانتهاء خلال 24 ساعة.'
                      : 'e.g., Maintenance crew dispatched; expected repair within 24 hours.'
                  }
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleAddFiles}
                  className="hidden"
                />
                <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                  <Camera className="h-3.5 w-3.5 text-[#4A2C1D] dark:text-[#D6C5AA]" />
                  <span>{isAr ? 'إرفاق صور تقدم' : 'Attach photos'}</span>
                </Button>
                {proofFiles.map((f, idx) => (
                  <span key={`${f.name}-${idx}`} className="inline-flex items-center gap-1 rounded border border-[#E0D5C1] bg-[#FFFFFF] dark:bg-[#1A100B] px-2 py-0.5 text-[11px]">
                    <span className="truncate max-w-[100px]">{f.name}</span>
                    <button
                      type="button"
                      onClick={() => setProofFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-[#B42318] cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
              <Button type="submit" variant="accent" size="sm" disabled={posting || message.trim().length < 3}>
                {posting ? (isAr ? 'جارٍ النشر...' : 'Posting...') : isAr ? 'نشر تحديث عام' : 'Publish Update'}
              </Button>
            </div>
          </form>
        )}

        {loading ? (
          <SkeletonFeedList rows={2} />
        ) : updates.length === 0 ? (
          <p className="text-xs text-[#6E5242] dark:text-[#C0B099]">
            {isAr
              ? 'لا توجد تحديثات رسمية منشورة على هذه القضية بعد.'
              : 'No official public progress updates posted for this issue yet.'}
          </p>
        ) : (
          <div className="space-y-3">
            {updates.map((upd) => (
              <div
                key={upd.id}
                className="rounded-md border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#FFFFFF] dark:bg-[#150D09] p-3 text-xs space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                    {upd.authorRoleLabel} · <span className="text-[#4A2C1D] dark:text-[#D6C5AA]">{upd.status}</span>
                  </span>
                  <span className="text-[11px] text-[#6E5242] dark:text-[#C0B099]">
                    {formatDate(upd.createdAt, language)}
                  </span>
                </div>
                <p className="text-[#4F3629] dark:text-[#EDE5D6] leading-relaxed whitespace-pre-wrap">
                  {upd.message}
                </p>
                {upd.proofPhotoUrls && upd.proofPhotoUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {upd.proofPhotoUrls.filter(isSafeFileUrl).map((url, idx) => (
                      <StoredFileLink
                        key={url}
                        url={url}
                        fileName={`update-photo-${idx + 1}.webp`}
                        className="overflow-hidden rounded border border-[#E0D5C1] w-16 h-16"
                      >
                        <StoredImage
                          url={url}
                          alt={`Update photo ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                      </StoredFileLink>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
