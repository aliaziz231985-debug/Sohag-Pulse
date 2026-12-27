import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Droplets,
  Flame,
  HeartPulse,
  MessageSquareWarning,
  Phone,
  PhoneCall,
  ShieldAlert,
  TrafficCone,
  X,
  Zap,
} from 'lucide-react';
import type { Language } from '../types';
import { cn } from '../utilities/cn';

interface EmergencyHotlinesMenuProps {
  language: Language;
  variant?: 'header' | 'liquid-orb';
  className?: string;
}

interface HotlineItem {
  id: string;
  number: string;
  group: 'emergency' | 'civic';
  nameEn: string;
  nameAr: string;
  descEn: string;
  descAr: string;
  Icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
}

const HOTLINES: HotlineItem[] = [
  {
    id: 'police',
    number: '122',
    group: 'emergency',
    nameEn: 'Emergency Police',
    nameAr: 'شرطة النجدة',
    descEn: 'Immediate safety & security response',
    descAr: 'بلاغات الأمان والطوارئ الفورية',
    Icon: ShieldAlert,
    accentClass: 'text-[#F87171]',
  },
  {
    id: 'ambulance',
    number: '123',
    group: 'emergency',
    nameEn: 'Ambulance',
    nameAr: 'الإسعاف',
    descEn: 'Medical emergencies 24/7',
    descAr: 'الطوارئ الطبية على مدار الساعة',
    Icon: HeartPulse,
    accentClass: 'text-[#FB7185]',
  },
  {
    id: 'fire',
    number: '180',
    group: 'emergency',
    nameEn: 'Fire & Civil Defense',
    nameAr: 'الإطفاء والحماية المدنية',
    descEn: 'Fire & rescue dispatch',
    descAr: 'بلاغات الحريق والإنقاذ',
    Icon: Flame,
    accentClass: 'text-[#FBBF24]',
  },
  {
    id: 'traffic',
    number: '128',
    group: 'emergency',
    nameEn: 'Traffic Police',
    nameAr: 'شرطة المرور',
    descEn: 'Road accidents & highway help',
    descAr: 'حوادث الطرق والمرور',
    Icon: TrafficCone,
    accentClass: 'text-[#FDBA74]',
  },
  {
    id: 'electricity',
    number: '121',
    group: 'civic',
    nameEn: 'Electricity Faults',
    nameAr: 'طوارئ الكهرباء',
    descEn: 'Power outages & downed lines',
    descAr: 'انقطاع التيار وأعطال الشبكة',
    Icon: Zap,
    accentClass: 'text-[#FCD34D]',
  },
  {
    id: 'water',
    number: '125',
    group: 'civic',
    nameEn: 'Water & Sanitation',
    nameAr: 'مياه الشرب والصرف الصحي',
    descEn: 'Main breaks & supply outages',
    descAr: 'كسور المواسير وانقطاع المياه',
    Icon: Droplets,
    accentClass: 'text-[#38BDF8]',
  },
  {
    id: 'gas',
    number: '129',
    group: 'civic',
    nameEn: 'Natural Gas Emergency',
    nameAr: 'طوارئ الغاز الطبيعي',
    descEn: 'Gas leak reporting',
    descAr: 'بلاغات تسرب الغاز',
    Icon: Flame,
    accentClass: 'text-[#FB923C]',
  },
  {
    id: 'cabinet',
    number: '16528',
    group: 'civic',
    nameEn: 'Gov. Complaints Portal',
    nameAr: 'شكاوى مجلس الوزراء',
    descEn: 'Unified national citizen hotline',
    descAr: 'المنظومة الموحدة للشكاوى الحكومية',
    Icon: MessageSquareWarning,
    accentClass: 'text-[#D6C5AA]',
  },
];

export function EmergencyHotlinesMenu({
  language,
  variant = 'header',
  className,
}: EmergencyHotlinesMenuProps) {
  const isAr = language === 'ar';
  const [open, setOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [open]);

  const handleCopy = async (id: string, num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1500);
    } catch {
      // Clipboard may be restricted in some embedded contexts
    }
  };

  const emergencyItems = HOTLINES.filter((h) => h.group === 'emergency');
  const civicItems = HOTLINES.filter((h) => h.group === 'civic');

  const isOrb = variant === 'liquid-orb';

  return (
    <div ref={rootRef} className={cn('relative shrink-0', className)}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={isAr ? 'أرقام الطوارئ والخطوط الساخنة' : 'Emergency civic hotlines'}
        title={isAr ? 'أرقام الطوارئ' : 'Emergency Hotlines'}
        className={cn(
          'inline-flex items-center justify-center cursor-pointer transition-all duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6C5AA]',
          isOrb
            ? 'ios-liquid-rail h-[50px] w-[50px] rounded-full text-[#FAF7F2] hover:text-[#FCA5A5]'
            : 'h-9 px-2.5 gap-1.5 rounded-sm border border-[#F87171]/40 bg-[#9A251B]/80 text-xs font-semibold text-[#FFFFFF] hover:bg-[#9A251B]'
        )}
      >
        {open && isOrb ? (
          <X className="h-[18px] w-[18px] text-[#FAF7F2]" aria-hidden="true" />
        ) : (
          <PhoneCall
            className={cn(
              isOrb ? 'h-[18px] w-[18px] text-[#FCA5A5]' : 'h-3.5 w-3.5 shrink-0 text-[#FEE2E2]'
            )}
            aria-hidden="true"
          />
        )}
        {!isOrb && (
          <span className="hidden xl:inline whitespace-nowrap">
            {isAr ? 'طوارئ' : 'Hotlines'}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={isAr ? 'أرقام الطوارئ والخطوط الساخنة' : 'Emergency Civic Hotlines'}
          className={cn(
            'ios-liquid-rail fixed sm:absolute z-50 w-[min(92vw,340px)] max-h-[72vh] overflow-y-auto rounded-2xl p-3 text-[#FAF7F2] animate-dropdown-in',
            isOrb
              ? 'bottom-[68px] inset-x-3 sm:inset-x-auto sm:end-0 mx-auto sm:mx-0'
              : 'top-16 sm:top-full sm:mt-2 end-3 sm:end-0'
          )}
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-white/15">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#9A251B]/80 border border-[#FCA5A5]/40 shrink-0">
                <PhoneCall className="h-3.5 w-3.5 text-[#FFFFFF]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold leading-tight text-[#FFFFFF] truncate">
                  {isAr ? 'خطوط الطوارئ السريعة' : 'Emergency Civic Hotlines'}
                </p>
                <p className="text-[10px] text-[#E5DAC8]/80 truncate">
                  {isAr ? 'محافظة سوهاج · مصر' : 'Sohag Governorate · Egypt'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#E5DAC8] hover:bg-white/15 hover:text-white cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-3">
            <div>
              <p className="px-1.5 mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#FCA5A5]">
                {isAr ? 'السلامة والطوارئ' : 'Life Safety'}
              </p>
              <ul className="space-y-1">
                {emergencyItems.map((item) => (
                  <HotlineRow
                    key={item.id}
                    item={item}
                    isAr={isAr}
                    copied={copiedId === item.id}
                    onCopy={() => void handleCopy(item.id, item.number)}
                  />
                ))}
              </ul>
            </div>

            <div className="pt-2 border-t border-white/12">
              <p className="px-1.5 mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#D6C5AA]">
                {isAr ? 'المرافق والشكاوى' : 'Civic Utilities'}
              </p>
              <ul className="space-y-1">
                {civicItems.map((item) => (
                  <HotlineRow
                    key={item.id}
                    item={item}
                    isAr={isAr}
                    copied={copiedId === item.id}
                    onCopy={() => void handleCopy(item.id, item.number)}
                  />
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function HotlineRow({
  item,
  isAr,
  copied,
  onCopy,
}: {
  item: HotlineItem;
  isAr: boolean;
  copied: boolean;
  onCopy: () => void;
}) {
  const { Icon } = item;
  return (
    <li className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-2.5 py-2 hover:bg-white/[0.12] transition-colors">
      <Icon className={cn('h-4 w-4 shrink-0', item.accentClass)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-[#FFFFFF] truncate">
          {isAr ? item.nameAr : item.nameEn}
        </p>
        <p className="text-[10px] text-[#E5DAC8]/75 truncate">
          {isAr ? item.descAr : item.descEn}
        </p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <a
          href={`tel:${item.number}`}
          dir="ltr"
          className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 font-mono text-[11px] font-bold text-[#FFFFFF] hover:bg-white/20 transition-colors"
        >
          <Phone className="h-3 w-3 text-[#38BDF8]" aria-hidden="true" />
          <span>{item.number}</span>
        </a>
        <button
          type="button"
          onClick={onCopy}
          aria-label={isAr ? `نسخ رقم ${item.number}` : `Copy ${item.number}`}
          title={isAr ? 'نسخ الرقم' : 'Copy number'}
          className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#E5DAC8] hover:bg-white/15 hover:text-white cursor-pointer"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>
    </li>
  );
}
