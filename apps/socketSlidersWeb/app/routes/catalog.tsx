import { useState, useMemo, useRef, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import type { Route } from "./+types/catalog";
import { Input } from "~/components/ui/input";
import { ChevronDown, FolderOpen, Info, Search, SlidersHorizontal } from "lucide-react";
import { CatalogCard, CatalogPreviewCanvas } from "~/components/CatalogCard";
import { SidebarOptionGroup, type SidebarOption } from "~/components/SidebarOptionGroup";
import {
  railItems,
  sliderItems,
  filterRails,
  filterSliders,
  sortRails,
  sortSliders,
  measurementSystemOf,
  railWidthOf,
  SLIDER_SORTS,
  RAIL_SORTS,
  DEFAULT_SLIDER_SORT,
  DEFAULT_RAIL_SORT,
  type CatalogItem,
  type MeasurementSystem,
  type RailWidth,
  type SliderSort,
  type RailSort,
  type SortOption,
} from "~/lib/catalog-data";
import { cn } from "~/lib/utils";

type CatalogView = "sliders" | "rails";
type SystemFilter = MeasurementSystem | "all";
type WidthFilter = RailWidth | "all";
type ParamChanges = Record<string, string | null>;

const VIEWS: SidebarOption<CatalogView>[] = [
  { value: "sliders", label: "Sliders", count: sliderItems.length },
  { value: "rails", label: "Rails", count: railItems.length },
];

const SYSTEM_OPTIONS: SidebarOption<SystemFilter>[] = [
  { value: "all", label: "All", count: sliderItems.length },
  {
    value: "metric",
    label: "Metric",
    count: sliderItems.filter((item) => measurementSystemOf(item) === "metric").length,
  },
  {
    value: "imperial",
    label: "Imperial",
    count: sliderItems.filter((item) => measurementSystemOf(item) === "imperial").length,
  },
];

const WIDTH_OPTIONS: SidebarOption<WidthFilter>[] = [
  { value: "all", label: "All", count: railItems.length },
  {
    value: "single",
    label: "Single (1x)",
    count: railItems.filter((item) => railWidthOf(item) === "single").length,
  },
  {
    value: "double",
    label: "Double (2x)",
    count: railItems.filter((item) => railWidthOf(item) === "double").length,
  },
];

const parseView = (value: string | null): CatalogView =>
  value === "rails" ? "rails" : "sliders";

const parseSystem = (value: string | null): SystemFilter =>
  value === "metric" || value === "imperial" ? value : "all";

const parseWidth = (value: string | null): WidthFilter =>
  value === "single" || value === "double" ? value : "all";

const parseSort = <T extends string>(
  value: string | null,
  options: SortOption<T>[],
  fallback: T
): T => options.find((option) => option.value === value)?.value ?? fallback;

export function meta({}: Route.MetaArgs) {
  return [
    { title: "STL Catalog - SocketSliders" },
    {
      name: "description",
      content: "Browse and download ready-to-print STL files for Gridfinity socket organizers",
    },
  ];
}

export default function Catalog() {
  // View, filters and sort live in the URL so a filtered view can be linked to
  const [searchParams, setSearchParams] = useSearchParams();
  const view = parseView(searchParams.get("view"));
  // Mobile only: whether the sticky filter panel is expanded. Lives here so it
  // survives switching views.
  const [filtersOpen, setFiltersOpen] = useState(false);

  const updateParams = (changes: ParamChanges) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value === null) next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true, preventScrollReset: true }
    );
  };

  const viewSelector = (
    <SidebarOptionGroup
      title="Catalog"
      options={VIEWS}
      value={view}
      // Sort options differ per view, so reset sort when switching
      onChange={(next) => updateParams({ view: next === "sliders" ? null : next, sort: null })}
    />
  );

  const viewProps: ViewProps = {
    searchParams,
    updateParams,
    layout: {
      viewSelector,
      viewLabel: VIEWS.find((v) => v.value === view)!.label,
      filtersOpen,
      onFiltersOpenChange: setFiltersOpen,
    },
  };
  return view === "sliders" ? <SlidersView {...viewProps} /> : <RailsView {...viewProps} />;
}

/** Page-level pieces each view passes through to CatalogLayout unchanged. */
interface SharedLayoutProps {
  viewSelector: ReactNode;
  viewLabel: string;
  filtersOpen: boolean;
  onFiltersOpenChange: (open: boolean) => void;
}

interface ViewProps {
  searchParams: URLSearchParams;
  updateParams: (changes: ParamChanges) => void;
  layout: SharedLayoutProps;
}

const labelFor = <T extends string>(options: { value: T; label: string }[], value: T) =>
  options.find((option) => option.value === value)?.label ?? value;

function SlidersView({ searchParams, updateParams, layout }: ViewProps) {
  const [query, setQuery] = useState("");
  const system = parseSystem(searchParams.get("system"));
  const sort = parseSort(searchParams.get("sort"), SLIDER_SORTS, DEFAULT_SLIDER_SORT);

  const items = useMemo(
    () => sortSliders(filterSliders(sliderItems, { query, system }), sort),
    [query, system, sort]
  );

  return (
    <CatalogLayout
      {...layout}
      activeFilters={system === "all" ? [] : [labelFor(SYSTEM_OPTIONS, system)]}
      query={query}
      onQueryChange={setQuery}
      searchLabel="Search sliders"
      sidebar={
        <>
          <SidebarOptionGroup
            title="Measurement system"
            options={SYSTEM_OPTIONS}
            value={system}
            onChange={(next) => updateParams({ system: next === "all" ? null : next })}
          />
          <SidebarOptionGroup<SliderSort>
            title="Sort by"
            options={SLIDER_SORTS}
            value={sort}
            onChange={(next) =>
              updateParams({ sort: next === DEFAULT_SLIDER_SORT ? null : next })
            }
          />
        </>
      }
      items={items}
      noun={system === "all" ? "sliders" : `${system} sliders`}
      notice={<SliderFitNotice />}
    />
  );
}

/** Shown once above the slider grid instead of repeating it in every description. */
function SliderFitNotice() {
  return (
    <div
      role="note"
      className="mb-6 flex gap-3 rounded-lg border bg-card/80 p-4 text-sm text-muted-foreground"
    >
      <Info className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
      <p>
        Catalog sliders are sized for typical 3/8&quot;-drive chrome sockets, so the hole size on each
        card is an estimate (small sizes all share about 17mm because of the drive end). Brands vary:
        measure the widest part of your socket, and if it&apos;s larger, make a custom slider with
        the{" "}
        <Link to="/generators" className="font-medium text-primary underline underline-offset-4">
          Generator
        </Link>
        .
      </p>
    </div>
  );
}

/** Which sliders fit which rails, shown once above the rail grid. */
function RailWidthNotice() {
  return (
    <div
      role="note"
      className="mb-6 flex gap-3 rounded-lg border bg-card/80 p-4 text-sm text-muted-foreground"
    >
      <Info className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
      <p>
        Single (1x) rails hold vertical sliders, where sockets stand upright. Double (2x) rails hold
        horizontal sliders, where long or deep sockets lie on their side. Make horizontal sliders in
        the{" "}
        <Link
          to="/generators?orientation=horizontal"
          className="font-medium text-primary underline underline-offset-4"
        >
          Generator
        </Link>
        .
      </p>
    </div>
  );
}

function RailsView({ searchParams, updateParams, layout }: ViewProps) {
  const [query, setQuery] = useState("");
  const width = parseWidth(searchParams.get("width"));
  const sort = parseSort(searchParams.get("sort"), RAIL_SORTS, DEFAULT_RAIL_SORT);

  const items = useMemo(
    () => sortRails(filterRails(railItems, { query, width }), sort),
    [query, width, sort]
  );

  return (
    <CatalogLayout
      {...layout}
      activeFilters={width === "all" ? [] : [labelFor(WIDTH_OPTIONS, width)]}
      query={query}
      onQueryChange={setQuery}
      searchLabel="Search rails"
      sidebar={
        // Rail-specific filters (e.g. magnet-embedded) go above the sort group
        <>
          <SidebarOptionGroup
            title="Rail width"
            options={WIDTH_OPTIONS}
            value={width}
            onChange={(next) => updateParams({ width: next === "all" ? null : next })}
          />
          <SidebarOptionGroup<RailSort>
            title="Sort by"
            options={RAIL_SORTS}
            value={sort}
            onChange={(next) => updateParams({ sort: next === DEFAULT_RAIL_SORT ? null : next })}
          />
        </>
      }
      items={items}
      noun={width === "all" ? "rails" : width === "single" ? "single-wide rails" : "double-wide rails"}
      notice={<RailWidthNotice />}
    />
  );
}

function CatalogLayout({
  viewSelector,
  viewLabel,
  filtersOpen,
  onFiltersOpenChange,
  activeFilters,
  query,
  onQueryChange,
  searchLabel,
  sidebar,
  items,
  noun,
  notice,
}: SharedLayoutProps & {
  /** Labels of non-default filters, summarised on the collapsed mobile bar. */
  activeFilters: string[];
  query: string;
  onQueryChange: (query: string) => void;
  searchLabel: string;
  sidebar: ReactNode;
  items: CatalogItem[];
  noun: string;
  /** Optional note shown once above the results. */
  notice?: ReactNode;
}) {
  const summary = [viewLabel, ...activeFilters].join(" · ");
  const resultsRef = useRef<HTMLElement>(null);

  return (
    <div className="min-h-screen lg:flex bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-100 dark:from-gray-950 dark:via-gray-900 dark:to-slate-900">
      {/*
        Sidebar, sticky below the site header (h-14). On large screens it is a
        full-height column pinned to the left edge; on small screens it is a
        bar across the top that expands to show the controls.
      */}
      <aside
        aria-label="Catalog filters and sorting"
        className="sticky top-14 z-40 border-b bg-card/95 backdrop-blur-sm lg:border-b-0 lg:border-r lg:w-72 lg:shrink-0 lg:h-[calc(100dvh-3.5rem)] lg:overflow-y-auto"
      >
        <button
          type="button"
          className="lg:hidden flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
          aria-expanded={filtersOpen}
          aria-controls="catalog-filters"
          onClick={() => onFiltersOpenChange(!filtersOpen)}
        >
          <span className="flex items-center gap-2 font-medium">
            <SlidersHorizontal className="h-4 w-4" />
            Filters &amp; sort
          </span>
          <span className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
            <span className="truncate">{summary}</span>
            <ChevronDown
              className={cn("h-4 w-4 shrink-0 transition-transform", filtersOpen && "rotate-180")}
            />
          </span>
        </button>

        <div
          id="catalog-filters"
          className={cn(
            // Mobile: scrolls inside the remaining viewport below the header and toggle bar
            "border-t p-4 space-y-6 max-h-[calc(100dvh-7rem)] overflow-y-auto",
            "lg:block lg:border-t-0 lg:max-h-none lg:overflow-visible",
            filtersOpen ? "block" : "hidden"
          )}
        >
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              type="search"
              aria-label={searchLabel}
              placeholder={`${searchLabel}...`}
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              className="pl-9"
            />
          </div>
          {viewSelector}
          {sidebar}
        </div>
      </aside>

      <main className="flex-1 min-w-0 py-16 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-10">
            <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-primary/10 mb-6">
              <FolderOpen className="w-10 h-10 text-primary" />
            </div>
            <h1 className="text-5xl font-bold text-foreground mb-3">STL Catalog</h1>
            <p className="text-muted-foreground text-xl">
              Browse and download ready-to-print STL files
            </p>
          </div>

          <section ref={resultsRef} aria-label={`${viewLabel} results`}>
            {notice}

            {/* Results count */}
            <p className="text-muted-foreground text-sm mb-6" aria-live="polite">
              {items.length} {items.length === 1 ? "item" : "items"} found
            </p>

            {/* Grid of cards */}
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-6">
              {items.map((item) => (
                <CatalogCard key={item.id} item={item} />
              ))}
            </div>
            <CatalogPreviewCanvas eventSource={resultsRef} />

            {/* Empty state */}
            {items.length === 0 && (
              <div className="text-center py-12">
                <p className="text-muted-foreground text-lg">
                  {query.trim() ? `No ${noun} found matching "${query}"` : `No ${noun} found`}
                </p>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
