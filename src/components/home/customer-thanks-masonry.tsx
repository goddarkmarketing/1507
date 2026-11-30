"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn, assetPath } from "@/lib/utils";

const THANKS_COUNT = 20;
const GAP_PX = 10;
const RADIUS_PX = 6;

const THANKS_SRCS = Array.from(
  { length: THANKS_COUNT },
  (_, i) => assetPath(`/thanks/thanks-${i + 1}.jpg`)
);

type ThanksItem = {
  src: string;
  index: number;
  /** width / height — falls back until natural size is known */
  ratio: number;
  loaded: boolean;
};

/** Responsive dynamic masonry columns */
function columnCountForWidth(width: number) {
  if (width >= 1920) return 6;
  if (width >= 1440) return 5;
  if (width >= 1024) return 4;
  if (width >= 768) return 3;
  return 2;
}

function MasonryImage({
  item,
  onOpen,
  onRatio,
}: {
  item: ThanksItem;
  onOpen: (index: number) => void;
  onRatio: (index: number, ratio: number) => void;
}) {
  const imgRef = useRef<HTMLImageElement>(null);

  const reportSize = useCallback(
    (img: HTMLImageElement) => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        onRatio(item.index, img.naturalWidth / img.naturalHeight);
      }
    },
    [item.index, onRatio]
  );

  // Cached images often skip onLoad — pick up natural size from complete.
  useEffect(() => {
    const img = imgRef.current;
    if (img?.complete) reportSize(img);
  }, [item.src, reportSize]);

  return (
    <button
      type="button"
      className={cn(
        "group block w-full overflow-hidden bg-zinc-100 text-left",
        "shadow-sm transition duration-200 ease-out",
        "hover:-translate-y-0.5 hover:shadow-md",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      )}
      style={{
        borderRadius: RADIUS_PX,
        marginBottom: GAP_PX,
      }}
      onClick={() => onOpen(item.index)}
      aria-label={`View customer message ${item.index + 1}`}
    >
      <span
        className="block w-full bg-zinc-100"
        style={{
          borderRadius: RADIUS_PX,
          // Reserve space before decode to limit layout jump
          aspectRatio: item.loaded ? undefined : String(item.ratio || 0.75),
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imgRef}
          src={item.src}
          alt={`Customer thank-you message ${item.index + 1}`}
          loading="lazy"
          decoding="async"
          className="block h-auto w-full object-contain transition duration-200 ease-out group-hover:scale-[1.02]"
          style={{ borderRadius: RADIUS_PX }}
          onLoad={(e) => reportSize(e.currentTarget)}
        />
      </span>
    </button>
  );
}

export function CustomerThanksMasonry() {
  const t = useTranslations("Home");
  const [cols, setCols] = useState(2);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [items, setItems] = useState<ThanksItem[]>(() =>
    THANKS_SRCS.map((src, index) => ({
      src,
      index,
      ratio: 0.75,
      loaded: false,
    }))
  );

  useEffect(() => {
    const update = () => setCols(columnCountForWidth(window.innerWidth));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  useEffect(() => {
    if (lightbox == null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightbox(null);
      if (e.key === "ArrowLeft") {
        setLightbox((i) =>
          i == null ? i : (i - 1 + THANKS_COUNT) % THANKS_COUNT
        );
      }
      if (e.key === "ArrowRight") {
        setLightbox((i) => (i == null ? i : (i + 1) % THANKS_COUNT));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox]);

  const setRatio = useCallback((index: number, ratio: number) => {
    setItems((prev) =>
      prev.map((item) =>
        item.index === index ? { ...item, ratio, loaded: true } : item
      )
    );
  }, []);

  const columns = useMemo(() => {
    const buckets: ThanksItem[][] = Array.from({ length: cols }, () => []);
    const allLoaded = items.every((item) => item.loaded);

    // Stable round-robin until sizes known — avoids cards jumping between columns.
    if (!allLoaded) {
      items.forEach((item, i) => {
        buckets[i % cols].push(item);
      });
      return buckets;
    }

    const heights = Array.from({ length: cols }, () => 0);
    for (const item of items) {
      let shortest = 0;
      for (let c = 1; c < cols; c += 1) {
        if (heights[c] < heights[shortest]) shortest = c;
      }
      buckets[shortest].push(item);
      // Relative height at equal column width ≈ 1 / aspectRatio
      heights[shortest] += 1 / Math.max(item.ratio, 0.2);
    }

    return buckets;
  }, [items, cols]);

  const open = (index: number) => setLightbox(index);
  const go = (dir: -1 | 1) => {
    setLightbox((i) =>
      i == null ? i : (i + dir + THANKS_COUNT) % THANKS_COUNT
    );
  };

  return (
    <section className="border-b bg-muted/20 py-10 sm:py-14">
      <div className="mx-auto w-full max-w-[100rem] px-3 sm:px-5 lg:px-6">
        <div className="mb-5 text-center sm:mb-6">
          <h2 className="text-2xl font-bold tracking-tight text-zinc-950 sm:text-3xl">
            {t("thanksTitle")}
          </h2>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">
            {t("thanksSubtitle")}
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground sm:text-sm">
            {t("thanksHint")}
          </p>
        </div>

        <div className="flex w-full items-start" style={{ gap: GAP_PX }}>
          {columns.map((column, colIndex) => (
            <div key={colIndex} className="min-w-0 flex-1">
              {column.map((item) => (
                <MasonryImage
                  key={item.src}
                  item={item}
                  onOpen={open}
                  onRatio={setRatio}
                />
              ))}
            </div>
          ))}
        </div>
      </div>

      {lightbox != null ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px] animate-in fade-in-0 duration-150"
          role="dialog"
          aria-modal="true"
          aria-label="Customer message preview"
          onClick={() => setLightbox(null)}
        >
          <button
            type="button"
            className="absolute top-1/2 left-3 z-10 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white transition hover:bg-black/70 sm:left-6"
            onClick={(e) => {
              e.stopPropagation();
              go(-1);
            }}
            aria-label="Previous image"
          >
            <ChevronLeft className="size-5" />
          </button>
          <button
            type="button"
            className="absolute top-1/2 right-3 z-10 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white transition hover:bg-black/70 sm:right-6"
            onClick={(e) => {
              e.stopPropagation();
              go(1);
            }}
            aria-label="Next image"
          >
            <ChevronRight className="size-5" />
          </button>

          <div
            className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="absolute top-2 right-2 z-10 rounded-full bg-black/50 p-1.5 text-white transition-colors hover:bg-black/70"
              onClick={() => setLightbox(null)}
              aria-label="Close preview"
            >
              <XIcon className="size-4" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={THANKS_SRCS[lightbox]}
              alt={`Customer thank-you message ${lightbox + 1}`}
              className="max-h-[90vh] w-full object-contain"
            />
            <p className="border-t px-3 py-2 text-center text-xs tabular-nums text-muted-foreground">
              {lightbox + 1} / {THANKS_COUNT}
            </p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
