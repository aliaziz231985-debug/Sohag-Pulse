import { useState } from 'react';
import {
  Building2,
  Bus,
  Droplets,
  HelpCircle,
  Leaf,
  Lightbulb,
  MapPin,
  Route,
  Trash2,
} from 'lucide-react';
import { MEDIA_ASSETS } from '../assets';
import { SohagMapPreview } from '../components/SohagMapPreview';
import {
  Button,
  DataTable,
  EmptyState,
  ScrollReveal,
  StatusBadge,
  type TableColumn,
} from '../components/ui';
import { getTranslations } from '../localization';
import { SAMPLE_CATEGORIES, SAMPLE_ISSUES, SOHAG_CENTERS } from '../services/previewData';
import type {
  AppShellRoute,
  IssueCategoryId,
  IssueStatus,
  Language,
  SampleIssuePreview,
} from '../types';
import { cn } from '../utilities/cn';
import { formatNumber, formatPercent } from '../utilities/format';

interface LandingPageProps {
  language: Language;
  onReportClick: (centerId?: string, category?: IssueCategoryId) => void;
  onNavigate: (route: AppShellRoute) => void;
}

const categoryIcons: Record<IssueCategoryId, React.ComponentType<{ className?: string }>> = {
  roads: Route,
  lighting: Lightbulb,
  water: Droplets,
  waste: Trash2,
  facilities: Building2,
  environment: Leaf,
  transport: Bus,
  other: HelpCircle,
};

function ImageWithFallback({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={cn(
          'flex items-center justify-center bg-gradient-to-br from-[#4A2C1D] to-[#26160E] text-[#FFFFFF]/80',
          className
        )}
        role="img"
        aria-label={alt}
      >
        <Building2 className="h-10 w-10" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function LandingPage({ language, onReportClick, onNavigate }: LandingPageProps) {
  const t = getTranslations(language);
  const [selectedCenterId, setSelectedCenterId] = useState<string | null>('sohag');
  const [activeCategory, setActiveCategory] = useState<IssueCategoryId | 'all'>('all');
  const [tableStatusFilter, setTableStatusFilter] = useState<IssueStatus | 'all'>('all');

  const filteredIssues =
    tableStatusFilter === 'all'
      ? SAMPLE_ISSUES
      : SAMPLE_ISSUES.filter((row) => row.status === tableStatusFilter);

  const columns: TableColumn<SampleIssuePreview>[] = [
    {
      key: 'code',
      header: t.stats.columns.code,
      render: (row) => (
        <span className="font-mono text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA] tabular-nums">
          {row.code}
        </span>
      ),
    },
    {
      key: 'issue',
      header: t.stats.columns.issue,
      render: (row) => (
        <div>
          <p className="font-medium text-[#2B1910] dark:text-[#FFFFFF]">{row.title[language]}</p>
          <p className="text-xs text-[#4F3629] dark:text-[#D9CBB5]">
            {row.locationNote[language]}
          </p>
        </div>
      ),
    },
    {
      key: 'center',
      header: t.stats.columns.center,
      render: (row) => {
        const center = SOHAG_CENTERS.find((c) => c.id === row.centerId);
        return <span>{center ? center.name[language] : row.centerId}</span>;
      },
    },
    {
      key: 'category',
      header: t.stats.columns.category,
      render: (row) => {
        const cat = SAMPLE_CATEGORIES.find((c) => c.id === row.category);
        return (
          <span className="text-[#4F3629] dark:text-[#EDE5D6]">
            {cat ? cat.name[language] : row.category}
          </span>
        );
      },
    },
    {
      key: 'status',
      header: t.stats.columns.status,
      render: (row) => <StatusBadge status={row.status} label={t.status[row.status]} />,
    },
    {
      key: 'date',
      header: t.stats.columns.date,
      align: 'end',
      render: (row) => (
        <span className="text-xs text-[#4F3629] dark:text-[#D9CBB5] whitespace-nowrap">
          {row.dateLabel[language]}
        </span>
      ),
    },
  ];

  const handleHighlightCategoryOnMap = (categoryId: IssueCategoryId) => {
    setActiveCategory(categoryId);
    const target = document.getElementById('map');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div id="top">
      {/* 1. Interactive Sohag Map Centerpiece */}
      <section
        id="map"
        className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16 sm:pb-24 scroll-mt-20"
      >
        <div className="mb-8 sm:mb-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[#E5DAC8] dark:border-[#3A271C]">
          <div className="max-w-2xl space-y-3">
            <h1 className="text-[clamp(1.75rem,3.4vw,2.85rem)] font-bold leading-[1.22] text-[#23150E] dark:text-[#FAF7F2]">
              {t.map.title}
            </h1>
            <p className="text-sm sm:text-base text-[#543A2C] dark:text-[#DECFC0] leading-relaxed max-w-[62ch]">
              {t.map.description}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 shrink-0 w-full lg:w-auto">
            <Button variant="primary" size="md" onClick={() => onReportClick()} className="w-full sm:w-auto">
              <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.hero.primaryCta}</span>
            </Button>
            <Button variant="outline" size="md" onClick={() => onNavigate('analytics-map')} className="w-full sm:w-auto">
              <span>
                {language === 'ar'
                  ? 'الخريطة والتحليلات'
                  : 'Full Map & Analytics'}
              </span>
            </Button>
          </div>
        </div>

        <ScrollReveal variant="fade">
          <SohagMapPreview
            language={language}
            selectedCenterId={selectedCenterId}
            onSelectCenter={setSelectedCenterId}
            activeCategory={activeCategory}
            onSelectCategory={setActiveCategory}
            onReportClick={onReportClick}
          />
        </ScrollReveal>
      </section>

      {/* 2. How It Works (true 3-step sequence) */}
      <section
        id="how-it-works"
        className="border-y border-[#E5DAC8] dark:border-[#3A271C] bg-[#F7F2EA] dark:bg-[#1E130D] scroll-mt-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-between gap-8">
              <div className="space-y-3">
                <h2 className="text-2xl sm:text-3xl font-bold text-[#23150E] dark:text-[#FAF7F2]">
                  {t.howItWorks.title}
                </h2>
                <p className="text-sm sm:text-base text-[#543A2C] dark:text-[#DECFC0] leading-relaxed max-w-[52ch]">
                  {t.howItWorks.description}
                </p>
              </div>

              <div className="overflow-hidden rounded-sm border border-[#C2AE8E] dark:border-[#3A271C] aspect-[4/3] lg:aspect-auto lg:flex-1 lg:min-h-[260px]">
                <ImageWithFallback
                  src={MEDIA_ASSETS.sohagCommunity}
                  alt={t.howItWorks.imageAlt}
                  className="h-full w-full object-cover"
                />
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col justify-center">
              <ol className="divide-y divide-[#DFD2BE] dark:divide-[#3A271C] border-y border-[#DFD2BE] dark:border-[#3A271C]">
                {t.howItWorks.steps.map((step) => (
                  <li key={step.number} className="grid grid-cols-12 gap-4 py-7 items-start">
                    <span className="col-span-2 sm:col-span-1 text-base font-semibold tabular-nums font-mono text-[#7A4E2D] dark:text-[#D6C5AA] pt-0.5">
                      {step.number}.
                    </span>
                    <div className="col-span-10 sm:col-span-11 space-y-1.5">
                      <h3 className="text-base sm:text-lg font-semibold text-[#23150E] dark:text-[#FAF7F2]">
                        {step.title}
                      </h3>
                      <p className="text-sm text-[#543A2C] dark:text-[#DECFC0] leading-relaxed max-w-[60ch]">
                        {step.description}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Service Sectors — open hairline ledger instead of repeated rounded card boxes */}
      <section
        id="categories"
        className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 sm:py-24 scroll-mt-20"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end mb-12">
          <div className="lg:col-span-7 space-y-3">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#23150E] dark:text-[#FAF7F2]">
              {t.categories.title}
            </h2>
            <p className="text-sm sm:text-base text-[#543A2C] dark:text-[#DECFC0] leading-relaxed max-w-[62ch]">
              {t.categories.description}
            </p>
          </div>
          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-sm border border-[#C2AE8E] dark:border-[#3A271C] h-36 sm:h-44">
              <ImageWithFallback
                src={MEDIA_ASSETS.sohagInfrastructure}
                alt={t.categories.imageAlt}
                className="h-full w-full object-cover object-center"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-0 border-b border-[#E5DAC8] dark:border-[#3A271C]">
          {SAMPLE_CATEGORIES.map((category) => {
            const Icon = categoryIcons[category.id];
            const isHighlighted = activeCategory === category.id;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => handleHighlightCategoryOnMap(category.id)}
                className={cn(
                  'group flex flex-col justify-between text-start border-t py-5 sm:py-6 px-3 rounded-none transition-colors duration-100 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#3A2115]',
                  isHighlighted
                    ? 'border-[#3A2115] dark:border-[#D6C5AA] bg-[#F7F2EA] dark:bg-[#1E130D]'
                    : 'border-[#E5DAC8] dark:border-[#3A271C] hover:bg-[#FAF7F2] dark:hover:bg-[#1A100B]'
                )}
              >
                <div>
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <Icon
                      className={cn(
                        'h-5 w-5 transition-colors',
                        isHighlighted
                          ? 'text-[#3A2115] dark:text-[#D6C5AA]'
                          : 'text-[#7A4E2D] dark:text-[#C2AE8E] group-hover:text-[#3A2115] dark:group-hover:text-[#D6C5AA]'
                      )}
                      aria-hidden="true"
                    />
                    <span className="text-xs font-medium tabular-nums text-[#6A4C3C] dark:text-[#C9B7A2]">
                      {formatNumber(category.sampleCount, language)} {t.categories.reportsLabel}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-[#23150E] dark:text-[#FAF7F2]">
                    {category.name[language]}
                  </h3>
                  <p className="mt-1.5 text-sm text-[#543A2C] dark:text-[#DECFC0] leading-relaxed">
                    {category.description[language]}
                  </p>
                </div>

                <p className="mt-5 text-xs font-medium text-[#7A4E2D] dark:text-[#D6C5AA]">
                  {category.department[language]}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Sample Statistics & Civic Register */}
      <section
        id="statistics"
        className="border-t border-[#E5DAC8] dark:border-[#3A271C] bg-[#F7F2EA] dark:bg-[#1E130D] scroll-mt-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 sm:py-24 space-y-12 sm:space-y-14">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
            <div className="max-w-2xl space-y-2.5">
              <h2 className="text-2xl sm:text-3xl font-bold text-[#23150E] dark:text-[#FAF7F2]">
                {t.stats.title}
              </h2>
            </div>
            <p className="max-w-md text-xs sm:text-sm text-[#633D21] dark:text-[#DFCFBA] leading-relaxed">
              {t.stats.disclosure}
            </p>
          </div>

          {/* Open architectural stat strip divided by quiet hairlines */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-[#DFD2BE] dark:border-[#3A271C]">
            {t.stats.items.map((item, idx) => (
              <div
                key={item.label}
                className={cn(
                  'py-6 px-3 sm:px-6 space-y-1.5 border-[#DFD2BE] dark:border-[#3A271C]',
                  idx % 2 === 0 && 'border-e',
                  idx < 2 && 'border-b lg:border-b-0',
                  idx > 0 && 'lg:border-s'
                )}
              >
                <p className="font-display text-2xl sm:text-4xl font-bold tabular-nums leading-snug text-[#3A2115] dark:text-[#D6C5AA]">
                  {'isPercent' in item && item.isPercent
                    ? formatPercent(item.value, language)
                    : formatNumber(item.value, language)}
                </p>
                <p className="text-sm font-semibold text-[#23150E] dark:text-[#FAF7F2]">
                  {item.label}
                </p>
                <p className="text-xs text-[#6A4C3C] dark:text-[#C9B7A2]">{item.meta}</p>
              </div>
            ))}
          </div>

          {/* Sample Report Register Table */}
          <ScrollReveal variant="fade">
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-lg font-semibold text-[#23150E] dark:text-[#FAF7F2]">
                    {t.stats.sampleTableTitle}
                  </h3>
                  <p className="text-xs sm:text-sm text-[#543A2C] dark:text-[#DECFC0]">
                    {t.stats.sampleTableSubtitle}
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label={t.stats.sampleTableTitle}
                  className="flex flex-nowrap sm:flex-wrap items-center gap-1 overflow-x-auto max-w-full rounded-sm bg-[#FFFFFF] dark:bg-[#140C08] p-1 border border-[#C2AE8E] dark:border-[#3A271C]"
                >
                  {(['all', 'submitted', 'review', 'in_progress', 'resolved'] as const).map(
                    (status) => (
                      <button
                        key={status}
                        type="button"
                        role="tab"
                        aria-selected={tableStatusFilter === status}
                        onClick={() => setTableStatusFilter(status)}
                        className={cn(
                          'rounded-sm px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                          tableStatusFilter === status
                            ? 'bg-[#3A2115] text-[#FFFFFF] dark:bg-[#D6C5AA] dark:text-[#23150E]'
                            : 'text-[#543A2C] dark:text-[#C9B7A2] hover:text-[#23150E] dark:hover:text-[#FAF7F2]'
                        )}
                      >
                        {status === 'all' ? t.stats.filterAll : t.status[status]}
                      </button>
                    )
                  )}
                </div>
              </div>

              <DataTable
                columns={columns}
                rows={filteredIssues}
                rowKey={(row) => row.id}
                emptyState={
                  <EmptyState
                    title={t.stats.emptySearch}
                    description={t.stats.sampleTableSubtitle}
                    action={
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setTableStatusFilter('all')}
                      >
                        {t.stats.resetFilter}
                      </Button>
                    }
                  />
                }
              />
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* 5. Closing Action Band */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
        <div className="rounded-sm border border-[#23150E] bg-[#23150E] dark:border-[#4D3426] dark:bg-[#1E130D] px-6 py-9 sm:px-9 sm:py-10 text-[#FFFFFF] flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-xl space-y-2">
            <h2 className="text-xl sm:text-2xl font-semibold text-[#FFFFFF]">
              {t.ctaBand.title}
            </h2>
            <p className="text-sm text-[#E5DAC8] leading-relaxed">
              {t.ctaBand.description}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Button variant="accent" size="lg" onClick={() => onReportClick()}>
              {t.ctaBand.primaryAction}
            </Button>
            <Button
              variant="outline"
              size="lg"
              onClick={() => onNavigate('analytics-map')}
              className="border-[#D6C5AA]/60 text-[#FFFFFF] hover:bg-white/10 hover:text-[#FFFFFF]"
            >
              {t.ctaBand.secondaryAction}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
