import { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button, Card, Input, ScrollReveal, Select, Textarea } from '../components/ui';
import { MOCK_TEST_ACCOUNTS, useAuth } from '../hooks/useAuth';
import { useNotifications } from '../hooks/useNotifications';
import { useToast } from '../hooks/useToast';
import { getTranslations } from '../localization';
import {
  validateOfficialRequestInput,
  type OfficialRequestValidationError,
} from '../services/authService';
import { OFFICIAL_DEPARTMENT_CATEGORIES, SOHAG_CENTERS } from '../services/previewData';
import { validateSupportingDocument } from '../services/storageService';
import type { AppShellRoute, IssueCategoryId, Language } from '../types';

interface OfficialRequestPageProps {
  language: Language;
  onNavigate: (route: AppShellRoute) => void;
}

export function OfficialRequestPage({ language, onNavigate }: OfficialRequestPageProps) {
  const t = getTranslations(language);
  const {
    firebaseUser,
    profile,
    testAccountMode,
    mockOfficialRequest,
    setMockOfficialRequest,
    isBusy,
    requestOfficialAccount,
  } = useAuth();
  const { showToast } = useToast();
  const { notifyAction } = useNotifications();
  const BackIcon = language === 'ar' ? ArrowRight : ArrowLeft;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isMockOfficial = testAccountMode === 'official_applicant';

  const [fullName, setFullName] = useState(
    isMockOfficial
      ? mockOfficialRequest?.fullName || MOCK_TEST_ACCOUNTS.officialApplicant.displayName
      : profile?.displayName || firebaseUser?.displayName || ''
  );
  const [departmentId, setDepartmentId] = useState<IssueCategoryId>(
    isMockOfficial ? mockOfficialRequest?.departmentId || 'roads' : 'roads'
  );
  const [centerId, setCenterId] = useState(
    isMockOfficial ? mockOfficialRequest?.centerId || 'tahta' : 'sohag'
  );
  const [jobTitle, setJobTitle] = useState(
    isMockOfficial
      ? mockOfficialRequest?.jobTitle || 'Roads Maintenance Engineer'
      : ''
  );
  const [workPhone, setWorkPhone] = useState(
    isMockOfficial ? mockOfficialRequest?.workPhone || '01012345678' : ''
  );
  const [justification, setJustification] = useState(
    isMockOfficial
      ? mockOfficialRequest?.justification ||
          'Sample official verification request for Tahta Roads Directorate to test the applicant and Super Admin approval flow.'
      : ''
  );
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [documentError, setDocumentError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [errors, setErrors] = useState<OfficialRequestValidationError>({});

  const isAr = language === 'ar';

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setDocumentError(null);
    const file = event.target.files?.[0];
    if (!file) return;
    const err = validateSupportingDocument(file);
    if (err === 'type') {
      setDocumentError(
        isAr
          ? 'الملف غير مدعوم. اختر PDF أو JPG أو PNG أو WebP.'
          : 'Unsupported file type. Choose PDF, JPG, PNG, or WebP.'
      );
      return;
    }
    if (err === 'size') {
      setDocumentError(
        isAr ? 'حجم الملف يتجاوز 300 ميجابايت.' : 'File size must not exceed 300 MB.'
      );
      return;
    }
    setDocumentFile(file);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const input = {
      fullName,
      departmentId,
      centerId,
      jobTitle,
      workPhone,
      justification,
      documentFile,
    };
    const nextErrors = validateOfficialRequestInput(input);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    if (isMockOfficial) {
      setMockOfficialRequest({
        uid: MOCK_TEST_ACCOUNTS.officialApplicant.uid,
        email: MOCK_TEST_ACCOUNTS.officialApplicant.email,
        fullName: fullName.trim(),
        departmentId,
        centerId,
        jobTitle: jobTitle.trim(),
        workPhone: workPhone.trim(),
        justification: justification.trim(),
        documentName: documentFile?.name,
        status: 'pending',
        createdAt: mockOfficialRequest?.createdAt ?? new Date(),
        updatedAt: new Date(),
      });
      showToast({
        variant: 'info',
        title: t.auth.officialRequestSubmittedTitle,
        description: isAr
          ? 'تم إرسال الطلب التجريبي في الذاكرة فقط — يمكنك مراجعته من لوحة الإدارة العليا.'
          : 'Demo request saved in sandbox memory — you can review and approve/deny it from the Super Admin Console.',
      });
      onNavigate('pending-approval');
      return;
    }

    try {
      setUploadProgress(documentFile ? 5 : null);
      const destination = await requestOfficialAccount(input, language, (pct) => {
        setUploadProgress(pct);
      });
      setUploadProgress(null);
      notifyAction({
        type: 'system',
        variant: 'info',
        titleEn: 'Official account request submitted',
        titleAr: 'تم إرسال طلب الحساب الحكومي',
        bodyEn: 'Your verification request is pending Super Admin review.',
        bodyAr: 'طلبك الآن قيد المراجعة من الإدارة العليا.',
        targetRoute: 'pending-approval',
      });
      onNavigate(destination);
    } catch (err) {
      setUploadProgress(null);
      const raw = err instanceof Error ? err.message : '';
      const friendly =
        raw.includes('650 KB') || raw.toLowerCase().includes('too large')
          ? isAr
            ? 'ملف PDF يتجاوز 650 كيلوبايت. يرجى ضغط الملف أو رفع صورة واضحة (JPG أو PNG أو WebP).'
            : 'PDF exceeds 650 KB. Please compress the PDF or upload a clear photo (JPG, PNG, or WebP).'
          : raw.toLowerCase().includes('unsupported')
            ? isAr
              ? 'نوع الملف غير مدعوم. اختر PDF أو JPG أو PNG أو WebP.'
              : 'Unsupported file type. Choose PDF, JPG, PNG, or WebP.'
            : raw.includes('storage/') || raw.toLowerCase().includes('upload')
              ? isAr
                ? 'تعذر رفع مستند التحقق. تأكد من حجم ونوع الملف وحاول مجدداً.'
                : 'Could not upload the verification document. Check the file type/size and try again.'
              : raw.includes('permission') || raw.includes('PERMISSION_DENIED')
                ? isAr
                  ? 'تعذر إرسال الطلب بسبب صلاحيات الحساب. تأكد من أن بريدك الإلكتروني موثق وحاول مجدداً.'
                  : 'Could not submit your request due to account permissions. Please verify your session and try again.'
                : isAr
                  ? 'تعذر إرسال طلب التحقق حالياً. يرجى المحاولة مرة أخرى.'
                  : 'Unable to submit your official request right now. Please try again.';
      showToast({
        variant: 'error',
        title: friendly,
      });
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 sm:px-6 py-12 sm:py-16 space-y-6">
      <button
        type="button"
        onClick={() => onNavigate(isMockOfficial ? 'onboarding' : profile ? 'citizen' : 'onboarding')}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4A2C1D] dark:text-[#D6C5AA] hover:underline cursor-pointer"
      >
        <BackIcon className="h-3.5 w-3.5" aria-hidden="true" />
        <span>
          {isMockOfficial
            ? t.auth.officialForm.backToChoice
            : profile
              ? t.shells.backHome
              : t.auth.officialForm.backToChoice}
        </span>
      </button>

      <ScrollReveal variant="scale">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#7A4E2D] dark:text-[#D6C5AA]">
            {t.auth.officialForm.kicker}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
            {t.auth.officialForm.title}
          </h1>
          <p className="text-sm text-[#4F3629] dark:text-[#EDE5D6] leading-relaxed">
            {t.auth.officialForm.subtitle}
          </p>
        </div>
      </ScrollReveal>

      <ScrollReveal variant="scale" delayMs={45}>
        <div className="flex items-start gap-3 rounded-lg border border-[#D6C5AA] dark:border-[#6B482F] bg-[#FAF7F2] dark:bg-[#2C1C14] px-4 py-3 text-xs text-[#633D21] dark:text-[#E4D7C3]">
          <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            {isMockOfficial
              ? isAr
                ? 'وضع الحساب التجريبي: إرسال هذا النموذج يحفظ الطلب مؤقتاً في الذاكرة لاختبار رحلة المتقدم الرسمي دون تعديل حساب الإدارة العليا الحقيقي في Firestore.'
                : 'Sandbox test mode: submitting this form stores the request in memory only so you can test the applicant flow without altering your real Super Admin Firestore profile.'
              : t.auth.officialForm.notice}
          </p>
        </div>
      </ScrollReveal>

      <ScrollReveal variant="tilt" delayMs={90}>
        <Card padding="lg">
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
          {/* Verified Google Email (Read-Only) */}
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-[#2B1910] dark:text-[#F5F0E6]">
              {isMockOfficial
                ? isAr
                  ? 'البريد التجريبي للمتقدم الرسمي'
                  : 'Mock official applicant email'
                : isAr
                  ? 'البريد الإلكتروني الموثق (Google)'
                  : 'Verified Google email'}
            </span>
            <div className="flex h-10 items-center justify-between gap-2 rounded-md border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#1A100B] px-3.5 text-sm text-[#2B1910] dark:text-[#EDE5D6]">
              <span className="truncate">
                {isMockOfficial
                  ? MOCK_TEST_ACCOUNTS.officialApplicant.email
                  : firebaseUser?.email ?? '—'}
              </span>
              {(isMockOfficial || firebaseUser?.emailVerified) && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#156B3E] dark:text-[#6AD199] shrink-0">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {isMockOfficial
                      ? isAr
                        ? 'تجريبي'
                        : 'Sandbox'
                      : isAr
                        ? 'موثق'
                        : 'Verified'}
                  </span>
                </span>
              )}
            </div>
          </div>

          <Input
            label={t.auth.officialForm.fullNameLabel}
            placeholder={t.auth.officialForm.fullNamePlaceholder}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            maxLength={120}
            error={
              errors.fullName === 'required'
                ? t.auth.officialForm.validation.fullNameRequired
                : errors.fullName === 'length'
                  ? t.auth.officialForm.validation.fullNameLength
                  : undefined
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label={t.auth.officialForm.departmentLabel}
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value as IssueCategoryId)}
              options={OFFICIAL_DEPARTMENT_CATEGORIES.map((cat) => ({
                value: cat.id,
                label: `${cat.name[language]} — ${cat.department[language]}`,
              }))}
            />
            <Select
              label={t.auth.officialForm.centerLabel}
              value={centerId}
              onChange={(e) => setCenterId(e.target.value)}
              options={[
                { value: 'all_governorate', label: t.auth.officialForm.allGovernorate },
                ...SOHAG_CENTERS.map((center) => ({
                  value: center.id,
                  label: center.name[language],
                })),
              ]}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label={t.auth.officialForm.jobTitleLabel}
              placeholder={t.auth.officialForm.jobTitlePlaceholder}
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              maxLength={120}
              error={
                errors.jobTitle === 'required'
                  ? t.auth.officialForm.validation.jobTitleRequired
                  : errors.jobTitle === 'length'
                    ? t.auth.officialForm.validation.jobTitleLength
                    : undefined
              }
            />
            <Input
              label={t.auth.officialForm.workPhoneLabel}
              placeholder={t.auth.officialForm.workPhonePlaceholder}
              hint={t.auth.officialForm.workPhoneHint}
              value={workPhone}
              onChange={(e) => setWorkPhone(e.target.value.replace(/[^\d]/g, '').slice(0, 11))}
              inputMode="tel"
              error={
                errors.workPhone === 'invalid'
                  ? t.auth.officialForm.validation.workPhoneInvalid
                  : undefined
              }
            />
          </div>

          <Textarea
            label={t.auth.officialForm.justificationLabel}
            placeholder={t.auth.officialForm.justificationPlaceholder}
            value={justification}
            onChange={(e) => setJustification(e.target.value)}
            rows={4}
            maxLength={1000}
            error={
              errors.justification === 'minLength'
                ? t.auth.officialForm.validation.justificationMin
                : errors.justification === 'maxLength'
                  ? t.auth.officialForm.validation.justificationMax
                  : undefined
            }
          />

          {/* Optional Supporting Document Upload */}
          <div className="space-y-2 pt-1">
            <label className="block text-xs font-semibold text-[#2B1910] dark:text-[#F5F0E6]">
              {isAr
                ? 'مستند إثبات اختياري (PDF أو صورة — حد أقصى 300 ميجابايت)'
                : 'Optional supporting document (PDF or image — max 300 MB)'}
            </label>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />

            {documentFile ? (
              <div className="flex items-center justify-between gap-3 rounded-md border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#1A100B] px-3.5 py-2.5 text-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="h-4 w-4 text-[#4A2C1D] dark:text-[#D6C5AA] shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-[#2B1910] dark:text-[#FFFFFF]">
                      {documentFile.name}
                    </p>
                    <p className="text-[11px] text-[#6E5242] dark:text-[#D9CBB5]">
                      {(documentFile.size / 1024).toFixed(0)} KB
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDocumentFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  aria-label={isAr ? 'إزالة الملف' : 'Remove file'}
                  className="rounded p-1.5 text-[#9A251B] hover:bg-[#FDEEEC] dark:hover:bg-[#2A1514] cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-[#C9B89D] dark:border-[#4F3629] bg-[#FFFFFF] dark:bg-[#1A100B] px-4 py-4 text-xs font-medium text-[#2B1910] dark:text-[#EDE5D6] hover:border-[#4A2C1D] dark:hover:border-[#D6C5AA] transition-colors cursor-pointer"
              >
                <Upload className="h-4 w-4 text-[#4A2C1D] dark:text-[#D6C5AA]" aria-hidden="true" />
                <span>
                  {isAr ? 'رفع خطاب تكليف أو بطاقة عمل' : 'Upload assignment letter or work ID'}
                </span>
              </button>
            )}

            {documentError && (
              <p className="text-xs text-[#B42318] dark:text-[#FDA29B]">{documentError}</p>
            )}

            {uploadProgress !== null && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-[#6E5242] dark:text-[#D9CBB5]">
                  <span>{isAr ? 'جارٍ رفع المستند...' : 'Uploading document...'}</span>
                  <span className="tabular-nums">{uploadProgress}%</span>
                </div>
                <div className="h-1.5 w-full rounded bg-[#E8DFCF] dark:bg-[#2C1C14] overflow-hidden">
                  <div
                    className="h-full bg-[#D6C5AA] transition-all duration-150"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-end gap-2.5">
            <Button
              variant="outline"
              onClick={() =>
                onNavigate(isMockOfficial ? 'onboarding' : profile ? 'citizen' : 'onboarding')
              }
              disabled={isBusy}
            >
              {t.modals.reportCancel}
            </Button>
            <Button type="submit" variant="primary" disabled={isBusy}>
              {t.auth.officialForm.submitCta}
            </Button>
          </div>
        </form>
        </Card>
      </ScrollReveal>
    </div>
  );
}
