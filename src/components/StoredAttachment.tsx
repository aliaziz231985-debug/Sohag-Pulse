import React, { useCallback, useEffect, useState } from 'react';
import { ImageOff, RefreshCw } from 'lucide-react';
import { resolveStoredFileUrlWithStatus } from '../services/storageService';
import { isSafeFileUrl } from '../utilities/url';
import { cn } from '../utilities/cn';
import { Skeleton } from './ui/Skeleton';

export function useResolvedFileUrl(rawUrl: string | undefined | null): {
  resolvedUrl: string | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
} {
  const [attempt, setAttempt] = useState(0);
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(() => {
    if (!rawUrl) return null;
    if (rawUrl.startsWith('https://') || rawUrl.startsWith('http://')) return rawUrl;
    return null;
  });
  const [loading, setLoading] = useState<boolean>(() => {
    if (!rawUrl || !isSafeFileUrl(rawUrl)) return false;
    return !rawUrl.startsWith('https://') && !rawUrl.startsWith('http://');
  });
  const [error, setError] = useState<string | null>(null);

  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!rawUrl || !isSafeFileUrl(rawUrl)) {
      setResolvedUrl(null);
      setError(rawUrl ? 'invalid' : null);
      setLoading(false);
      return;
    }
    if (rawUrl.startsWith('https://') || rawUrl.startsWith('http://')) {
      setResolvedUrl(rawUrl);
      setError(null);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    resolveStoredFileUrlWithStatus(rawUrl)
      .then((res) => {
        if (!active) return;
        setResolvedUrl(res.url);
        setError(res.error);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [rawUrl, attempt]);

  return { resolvedUrl, loading, error, retry };
}

interface StoredImageProps {
  url: string;
  alt: string;
  className?: string;
  eager?: boolean;
  compactFallback?: boolean;
}

export function StoredImage({
  url,
  alt,
  className,
  eager = false,
  compactFallback = false,
}: StoredImageProps) {
  const { resolvedUrl, loading, error, retry } = useResolvedFileUrl(url);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedUrl]);

  if (loading) {
    return <Skeleton className={cn('w-full h-full rounded-none', className)} />;
  }

  if (!resolvedUrl || imgFailed) {
    const label =
      error === 'permission-denied'
        ? 'No access'
        : error === 'not-found'
          ? 'Missing file'
          : 'Image unavailable';
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center gap-1 bg-[#F2ECE0] dark:bg-[#241710] text-[10px] text-[#6E5242] dark:text-[#C0B099] p-1.5 text-center',
          className
        )}
      >
        <ImageOff className="h-3.5 w-3.5 opacity-75 shrink-0" aria-hidden="true" />
        {!compactFallback && <span className="leading-tight">{label}</span>}
        {!compactFallback && !imgFailed && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              retry();
            }}
            className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#4A2C1D] dark:text-[#D6C5AA] hover:underline cursor-pointer"
          >
            <RefreshCw className="h-2.5 w-2.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <img
      src={resolvedUrl}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={className}
    />
  );
}

interface StoredFileLinkProps {
  url: string;
  fileName?: string;
  className?: string;
  children: React.ReactNode;
}

export function StoredFileLink({ url, fileName, className, children }: StoredFileLinkProps) {
  const { resolvedUrl, loading } = useResolvedFileUrl(url);

  if (loading || !resolvedUrl) {
    return (
      <span
        className={cn(
          'inline-flex items-center justify-center',
          loading && 'opacity-70',
          className
        )}
      >
        {children}
      </span>
    );
  }

  return (
    <a
      href={resolvedUrl}
      target="_blank"
      rel="noopener noreferrer"
      download={resolvedUrl.startsWith('blob:') ? fileName || 'attachment' : undefined}
      className={className}
    >
      {children}
    </a>
  );
}
