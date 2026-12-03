"use client";

import dynamic from "next/dynamic";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Province, SelectedLocation } from "./types/administrative";
import {
  DbAgentPoint,
  HeatmapMetric,
  MapFiltersResponse,
  MapSummaryResponse,
  ProvinceDetailResponse,
  WardDetailResponse,
} from "./types/map-data";
import LocationList from "./components/LocationList";
import BottomSheet from "./components/BottomSheet";
import InfoPanel from "./components/InfoPanel";
import CropFilter from "./components/CropFilter";
import HamburgerMenu from "./components/HamburgerMenu";
import { CloseIcon } from "@/app/components/icons/close";
import { ChevronIcon } from "@/app/components/icons/chevron";
import { User } from "./types/user";
import { formatCurrencyLarge, formatNumber } from "./utils/format";

const VietnamMap = dynamic(() => import("./components/VietnamMap"), {
  ssr: false,
  loading: () => <div className="text-white p-4">Đang tải bản đồ...</div>,
});

// Stable references so the map does not restyle on every parent re-render
const EMPTY_PROVINCES: MapSummaryResponse["provinces"] = [];
const EMPTY_WARDS: ProvinceDetailResponse["wards"] = [];
const EMPTY_AGENTS: DbAgentPoint[] = [];
const EMPTY_USERS: User[] = [];

export default function Home() {
  const [provinces, setProvinces] = useState<Province[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<SelectedLocation | null>(null);

  // Filter states
  const [filtersMeta, setFiltersMeta] = useState<MapFiltersResponse | null>(null);
  const [selectedCropId, setSelectedCropId] = useState("");
  const [selectedProductGroup, setSelectedProductGroup] = useState("");
  const [selectedProductId, setSelectedProductId] = useState("");
  const [selectedMonth, setSelectedMonth] = useState(0); // 0 = all year, 1..12 = month
  const [heatmapMetric, setHeatmapMetric] = useState<HeatmapMetric>("val");
  const [selectedRegion, setSelectedRegion] = useState("");
  const [selectedSalesPerson, setSelectedSalesPerson] = useState("");

  // Map data from PostgreSQL APIs
  const [summary, setSummary] = useState<MapSummaryResponse | null>(null);
  const [provinceDetail, setProvinceDetail] = useState<ProvinceDetailResponse | null>(null);
  const [wardDetail, setWardDetail] = useState<WardDetailResponse | null>(null);
  const [loadedDetailKey, setLoadedDetailKey] = useState("");
  const [agents, setAgents] = useState<DbAgentPoint[]>([]);
  const [allAgents, setAllAgents] = useState<DbAgentPoint[] | null>(null);
  const provinceDetailCacheRef = useRef(new Map<string, ProvinceDetailResponse>());
  const wardDetailCacheRef = useRef(new Map<string, WardDetailResponse>());

  // UI state
  const [isMobileInfoOpen, setIsMobileInfoOpen] = useState(false);
  const [isBottomSheetOpen, setIsBottomSheetOpen] = useState(false);
  const [isOpenInfoPanel, setIsOpenInfoPanel] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isLocationOpen, setIsLocationOpen] = useState(true);
  const [hoveredAgentId, setHoveredAgentId] = useState<string | null>(null);

  // Auth & GPS tracking
  const [users, setUsers] = useState<User[]>([]);
  const [currentUserLocation, setCurrentUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [currentSession, setCurrentSession] = useState<{
    authenticated: boolean;
    user?: { id: string; username: string; fullName: string; role: string };
  } | null>(null);
  const [focusedUser, setFocusedUser] = useState<User | null>(null);

  // 1. Load static administrative hierarchy + filter metadata + register SW
  useEffect(() => {
    fetch("/data/vietnam-administrative.json")
      .then((res) => res.json())
      .then((data) => setProvinces(data))
      .catch(() => {});

    fetch("/api/map/filters")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setFiltersMeta(data);
      })
      .catch(() => {});

    // Preload all agents once in the background so region selection shows points in 0ms
    fetch("/api/map/agents")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.agents) setAllAgents(data.agents);
      })
      .catch(() => {});

    if ("serviceWorker" in navigator) {
      const registerSW = () => {
        navigator.serviceWorker.register("/sw.js").catch(() => {});
      };
      if (document.readyState === "complete") registerSW();
      else window.addEventListener("load", registerSW);
    }
  }, []);

  // 2. Fetch 34-province summary whenever filters change
  useEffect(() => {
    const qs = new URLSearchParams();
    if (selectedCropId) qs.set("cropId", selectedCropId);
    if (selectedProductGroup) qs.set("productGroup", selectedProductGroup);
    if (selectedProductId) qs.set("productId", selectedProductId);
    if (selectedMonth > 0) qs.set("month", String(selectedMonth));

    fetch(`/api/map/summary?${qs.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setSummary(data);
      })
      .catch(() => {});
  }, [selectedCropId, selectedProductGroup, selectedProductId, selectedMonth]);

  const datasetVer = `${filtersMeta?.dataset?.id ?? "1"}:${filtersMeta?.dataset?.updatedAt ?? ""}`;
  const detailKey = selectedLocation
    ? `${datasetVer}:${selectedLocation.provinceCode}:${selectedLocation.wardCode ?? ""}:${selectedMonth}:${selectedCropId}`
    : "";
  const isDetailLoading = Boolean(detailKey && loadedDetailKey !== detailKey);

  // 3. Lazy-load Province or Ward detail with client-side cache (decoupled from map points)
  useEffect(() => {
    if (!selectedLocation) return;

    let cancelled = false;
    const currentKey = `${datasetVer}:${selectedLocation.provinceCode}:${selectedLocation.wardCode ?? ""}:${selectedMonth}:${selectedCropId}`;
    const provCacheKey = `${datasetVer}:${selectedLocation.provinceCode}:${selectedMonth}:${selectedCropId}`;
    const wardCacheKey =
      selectedLocation.type === "ward" && selectedLocation.wardCode
        ? `${datasetVer}:${selectedLocation.wardCode}:${selectedMonth}`
        : "";

    const cachedProv = provinceDetailCacheRef.current.get(provCacheKey) ?? null;
    const cachedWard = wardCacheKey ? (wardDetailCacheRef.current.get(wardCacheKey) ?? null) : null;

    if (cachedProv && (!wardCacheKey || cachedWard)) {
      queueMicrotask(() => {
        if (cancelled) return;
        setProvinceDetail(cachedProv);
        setWardDetail(cachedWard);
        setLoadedDetailKey(currentKey);
      });
      return () => {
        cancelled = true;
      };
    }

    const pQs = new URLSearchParams();
    if (selectedMonth > 0) pQs.set("month", String(selectedMonth));
    if (selectedCropId) pQs.set("cropId", selectedCropId);

    const fetchProv = cachedProv
      ? Promise.resolve(cachedProv)
      : fetch(`/api/map/provinces/${selectedLocation.provinceCode}?${pQs.toString()}`).then(
          (r) => (r.ok ? (r.json() as Promise<ProvinceDetailResponse>) : null)
        );

    const fetchWard =
      wardCacheKey
        ? cachedWard
          ? Promise.resolve(cachedWard)
          : fetch(`/api/map/wards/${selectedLocation.wardCode}?month=${selectedMonth}`).then(
              (r) => (r.ok ? (r.json() as Promise<WardDetailResponse>) : null)
            )
        : Promise.resolve(null);

    Promise.all([fetchProv, fetchWard])
      .then(([pData, wData]) => {
        if (pData) provinceDetailCacheRef.current.set(provCacheKey, pData);
        if (wardCacheKey && wData) wardDetailCacheRef.current.set(wardCacheKey, wData);
        if (cancelled) return;
        setProvinceDetail(pData);
        setWardDetail(wData);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadedDetailKey(currentKey);
      });

    return () => {
      cancelled = true;
    };
  }, [datasetVer, selectedLocation, selectedMonth, selectedCropId]);

  const hasAgentScope = Boolean(selectedLocation || selectedRegion || selectedSalesPerson);
  const visibleProvinceDetail = selectedLocation ? provinceDetail : null;
  const visibleWardDetail = selectedLocation ? wardDetail : null;

  // Instant 0ms client-side filtering when allAgents cache is ready; fallback to scoped fetch before preload finishes
  const visibleAgents = useMemo(() => {
    if (!hasAgentScope) return EMPTY_AGENTS;
    if (allAgents) {
      return allAgents.filter((a) => {
        if (selectedLocation?.provinceCode && a.provinceCode !== selectedLocation.provinceCode) {
          return false;
        }
        if (
          selectedLocation?.type === "ward" &&
          selectedLocation.wardCode &&
          a.wardCode !== selectedLocation.wardCode
        ) {
          return false;
        }
        if (selectedRegion && a.region !== selectedRegion) return false;
        if (selectedSalesPerson && a.salesPerson !== selectedSalesPerson) return false;
        return true;
      });
    }
    return agents;
  }, [hasAgentScope, allAgents, agents, selectedLocation, selectedRegion, selectedSalesPerson]);

  // 4. Fallback scoped fetch ONLY while background preload hasn't finished yet
  useEffect(() => {
    if (!hasAgentScope || allAgents !== null) return;
    const qs = new URLSearchParams();
    if (selectedLocation?.provinceCode) qs.set("provinceCode", selectedLocation.provinceCode);
    if (selectedLocation?.type === "ward" && selectedLocation.wardCode) {
      qs.set("wardCode", selectedLocation.wardCode);
    }
    if (selectedRegion) qs.set("region", selectedRegion);
    if (selectedSalesPerson) qs.set("salesPerson", selectedSalesPerson);

    fetch(`/api/map/agents?${qs.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.agents) setAgents(data.agents);
      })
      .catch(() => {});
  }, [hasAgentScope, allAgents, selectedLocation, selectedRegion, selectedSalesPerson]);

  // 5. Geolocation permission
  useEffect(() => {
    if ("geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          setCurrentUserLocation({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          }),
        () => {},
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
      );
    }
  }, []);

  // 6. Auth session check
  useEffect(() => {
    fetch("/api/auth/session")
      .then((res) => {
        if (res.status === 401) {
          window.location.href = "/login";
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (data) setCurrentSession(data);
      })
      .catch(() => {});
  }, []);

  // Throttled session check on interaction
  const lastSessionCheck = useRef(0);
  useEffect(() => {
    lastSessionCheck.current = Date.now();
    const handleInteraction = () => {
      const now = Date.now();
      if (now - lastSessionCheck.current > 30000) {
        lastSessionCheck.current = now;
        fetch("/api/auth/session")
          .then((res) => {
            if (res.status === 401) window.location.href = "/login";
          })
          .catch(() => {});
      }
    };
    window.addEventListener("click", handleInteraction, { passive: true });
    window.addEventListener("touchstart", handleInteraction, { passive: true });
    return () => {
      window.removeEventListener("click", handleInteraction);
      window.removeEventListener("touchstart", handleInteraction);
    };
  }, []);

  const isManager =
    currentSession?.user?.role === "ADMIN" || currentSession?.user?.role === "BGD";

  // 7. Fetch tracked users & positions for ADMIN/BGD (from DB watchlist)
  useEffect(() => {
    if (!isManager) return;

    const fetchWatched = async () => {
      try {
        const res = await fetch("/api/admin/users");
        if (!res.ok) return;
        const data = await res.json();
        if (data.success && Array.isArray(data.users)) {
          setUsers(
            data.users
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              .filter((u: any) => u.isWatched)
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              .map((u: any) => ({
                username: u.username,
                name: u.fullName || u.username,
                role: u.role,
                lat: u.lat,
                lng: u.lng,
                lastActive: u.lastUpdate,
              }))
          );
        }
      } catch {}
    };

    fetchWatched();
    const id = setInterval(fetchWatched, 2 * 60 * 1000);
    return () => clearInterval(id);
  }, [isManager]);

  // 8. Report GPS every 30 minutes for field staff (non-ADMIN/BGD)
  useEffect(() => {
    if (!currentSession?.authenticated || !currentSession.user || isManager) return;

    const reportLocation = () => {
      if (!("geolocation" in navigator)) return;
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            await fetch("/api/tracking", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
                accuracy: pos.coords.accuracy,
                timestamp: new Date().toISOString(),
              }),
            });
          } catch {}
        },
        () => {},
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
      );
    };

    reportLocation();
    const id = setInterval(reportLocation, 30 * 60 * 1000);
    return () => clearInterval(id);
  }, [currentSession, isManager]);

  const handleSelectLocation = useCallback((loc: SelectedLocation) => {
    setSelectedLocation(loc);
    setIsOpenInfoPanel(true);
    setIsMobileInfoOpen(true);
    setIsBottomSheetOpen(false);
  }, []);

  const handleResetFilters = useCallback(() => {
    setSelectedCropId("");
    setSelectedProductGroup("");
    setSelectedProductId("");
    setSelectedMonth(0);
    setSelectedRegion("");
    setSelectedSalesPerson("");
    setHeatmapMetric("val");
  }, []);

  // Click outside Vietnam on the map -> clear selected location + reset all filters
  const handleMapClickOutside = useCallback(() => {
    setSelectedLocation(null);
    setProvinceDetail(null);
    setWardDetail(null);
    setIsOpenInfoPanel(false);
    setIsMobileInfoOpen(false);
    handleResetFilters();
  }, [handleResetFilters]);

  const activeFilterCount =
    (selectedCropId ? 1 : 0) +
    (selectedProductGroup ? 1 : 0) +
    (selectedProductId ? 1 : 0) +
    (selectedMonth > 0 ? 1 : 0) +
    (selectedRegion ? 1 : 0) +
    (selectedSalesPerson ? 1 : 0) +
    (heatmapMetric !== "val" ? 1 : 0);

  return (
    <div className="flex flex-col md:flex-row h-screen w-screen overflow-hidden bg-gray-100">
      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex w-80 bg-white border-r border-gray-200 flex-col h-full shrink-0 shadow-sm z-20">
        <div className="p-3.5 border-b border-gray-100 bg-gradient-to-r from-emerald-700 to-blue-700 text-white">
          <div className="flex items-center justify-between">
            <h1 className="text-base font-black tracking-tight">VFC Crops Map</h1>
            <span className="text-[9px] font-bold bg-white/20 px-2 py-0.5 rounded-full">
              PostgreSQL
            </span>
          </div>
          {summary && (
            <div className="grid grid-cols-2 gap-2 mt-2 text-[10px]">
              <div className="bg-white/10 rounded px-2 py-1">
                <span className="opacity-75 block text-[8px] uppercase">Tổng DT</span>
                <span className="font-black">
                  {formatNumber(Math.round(summary.totals.cropAreaHa))} ha
                </span>
              </div>
              <div className="bg-white/10 rounded px-2 py-1">
                <span className="opacity-75 block text-[8px] uppercase">
                  Tổng Val {selectedMonth > 0 ? `(T${selectedMonth})` : "(Năm)"}
                </span>
                <span className="font-black">
                  {formatCurrencyLarge(summary.totals.val)}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Filter Panel (Collapsible, collapsed by default) */}
        <div
          className={`border-b border-gray-100 bg-gray-50/70 flex flex-col min-h-0 ${
            isFilterOpen
              ? isLocationOpen
                ? "max-h-[52%] shrink-0"
                : "flex-1"
              : "shrink-0"
          }`}
        >
          <button
            type="button"
            onClick={() => setIsFilterOpen((v) => !v)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white hover:bg-gray-50 border-b border-gray-100 text-left shrink-0 cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-bold text-gray-800">Bộ lọc</span>
              {activeFilterCount > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700">
                  {activeFilterCount}
                </span>
              )}
            </div>
            <ChevronIcon
              className={`w-4 h-4 text-gray-400 shrink-0 transition-transform ${
                isFilterOpen ? "rotate-90" : ""
              }`}
            />
          </button>
          {isFilterOpen && (
            <div className="p-3 overflow-y-auto flex-1 min-h-0">
              <CropFilter
                crops={filtersMeta?.crops || []}
                productGroups={filtersMeta?.productGroups || []}
                products={filtersMeta?.products || []}
                regions={filtersMeta?.regions || []}
                salesPersons={filtersMeta?.salesPersons || []}
                selectedCropId={selectedCropId}
                selectedProductGroup={selectedProductGroup}
                selectedProductId={selectedProductId}
                selectedMonth={selectedMonth}
                heatmapMetric={heatmapMetric}
                selectedRegion={selectedRegion}
                selectedSalesPerson={selectedSalesPerson}
                onCropChange={setSelectedCropId}
                onProductGroupChange={setSelectedProductGroup}
                onProductChange={setSelectedProductId}
                onMonthChange={setSelectedMonth}
                onHeatmapMetricChange={setHeatmapMetric}
                onRegionChange={setSelectedRegion}
                onSalesPersonChange={setSelectedSalesPerson}
                onResetAll={handleResetFilters}
              />
            </div>
          )}
        </div>

        {/* Location List (Collapsible, expanded by default) */}
        <div className={isLocationOpen ? "flex-1 min-h-0 flex flex-col" : "shrink-0 flex flex-col"}>
          <LocationList
            provinces={provinces}
            selectedLocation={selectedLocation}
            onLocationClick={handleSelectLocation}
            isCollapsed={!isLocationOpen}
            onToggleCollapse={() => setIsLocationOpen((v) => !v)}
          />
        </div>
      </aside>

      {/* Main Map Area */}
      <main className="flex-1 relative h-full min-w-0">
        <HamburgerMenu
          trackedUsers={users}
          onUserClick={(u) => setFocusedUser(u)}
        />

        <VietnamMap
          selectedLocation={selectedLocation}
          onFeatureClick={handleSelectLocation}
          onMapClick={handleMapClickOutside}
          provinceSummaries={summary?.provinces ?? EMPTY_PROVINCES}
          wardSummaries={visibleProvinceDetail?.wards ?? EMPTY_WARDS}
          heatmapMetric={heatmapMetric}
          agents={visibleAgents}
          provinces={provinces}
          hoveredAgentId={hoveredAgentId}
          onAgentHover={setHoveredAgentId}
          users={isManager ? users : EMPTY_USERS}
          focusedUser={focusedUser}
          currentUserLocation={isManager ? currentUserLocation : null}
        />

        {/* Mobile Floating Filter / List Button */}
        <button
          type="button"
          onClick={() => setIsBottomSheetOpen(true)}
          className="md:hidden fixed bottom-5 left-4 z-[2400] bg-blue-600 text-white px-4 py-2.5 rounded-full shadow-xl text-xs font-bold flex items-center gap-2 cursor-pointer"
        >
          <span>🗺️</span>
          <span>Bộ lọc &amp; Địa điểm</span>
        </button>
      </main>

      {/* Desktop Right Info Panel */}
      {isOpenInfoPanel && selectedLocation && (
        <aside className="hidden md:flex w-96 bg-white border-l border-gray-200 flex-col h-full shrink-0 shadow-lg z-20">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-white">
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                {selectedLocation.type === "province" ? "Tỉnh / Thành phố" : "Xã / Phường"}
              </p>
              <h2 className="text-base font-black text-gray-900 truncate">
                {selectedLocation.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setIsOpenInfoPanel(false)}
              className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-700"
            >
              <CloseIcon />
            </button>
          </div>
          <InfoPanel
            selectedLocation={selectedLocation}
            provinceDetail={visibleProvinceDetail}
            wardDetail={visibleWardDetail}
            isLoading={isDetailLoading}
            selectedCropId={selectedCropId}
            selectedMonth={selectedMonth}
            onSelectMonth={setSelectedMonth}
            agents={visibleAgents}
            hoveredAgentId={hoveredAgentId}
            onAgentHover={setHoveredAgentId}
          />
        </aside>
      )}

      {/* Mobile Bottom Sheet for Filters & Location List */}
      <BottomSheet
        isInfoOpened={isBottomSheetOpen}
        onToggle={setIsBottomSheetOpen}
      >
        <div className="divide-y divide-gray-100">
          <div>
            <button
              type="button"
              onClick={() => setIsFilterOpen((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 bg-white text-left cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-gray-800">Bộ lọc</span>
                {activeFilterCount > 0 && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700">
                    {activeFilterCount}
                  </span>
                )}
              </div>
              <ChevronIcon
                className={`w-4 h-4 text-gray-400 transition-transform ${
                  isFilterOpen ? "rotate-90" : ""
                }`}
              />
            </button>
            {isFilterOpen && (
              <div className="px-3 pb-3 bg-gray-50/70">
                <CropFilter
                  crops={filtersMeta?.crops || []}
                  productGroups={filtersMeta?.productGroups || []}
                  products={filtersMeta?.products || []}
                  regions={filtersMeta?.regions || []}
                  salesPersons={filtersMeta?.salesPersons || []}
                  selectedCropId={selectedCropId}
                  selectedProductGroup={selectedProductGroup}
                  selectedProductId={selectedProductId}
                  selectedMonth={selectedMonth}
                  heatmapMetric={heatmapMetric}
                  selectedRegion={selectedRegion}
                  selectedSalesPerson={selectedSalesPerson}
                  onCropChange={setSelectedCropId}
                  onProductGroupChange={setSelectedProductGroup}
                  onProductChange={setSelectedProductId}
                  onMonthChange={setSelectedMonth}
                  onHeatmapMetricChange={setHeatmapMetric}
                  onRegionChange={setSelectedRegion}
                  onSalesPersonChange={setSelectedSalesPerson}
                  onResetAll={handleResetFilters}
                />
              </div>
            )}
          </div>
          <div>
            <LocationList
              provinces={provinces}
              selectedLocation={selectedLocation}
              onLocationClick={handleSelectLocation}
              isCollapsed={!isLocationOpen}
              onToggleCollapse={() => setIsLocationOpen((v) => !v)}
            />
          </div>
        </div>
      </BottomSheet>

      {/* Mobile Info Sheet */}
      {isMobileInfoOpen && selectedLocation && (
        <div className="md:hidden fixed inset-0 z-[2700] bg-white flex flex-col">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
            <h2 className="text-base font-black text-gray-900 truncate">
              {selectedLocation.name}
            </h2>
            <button
              type="button"
              onClick={() => setIsMobileInfoOpen(false)}
              className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500"
            >
              <CloseIcon />
            </button>
          </div>
          <InfoPanel
            selectedLocation={selectedLocation}
            provinceDetail={visibleProvinceDetail}
            wardDetail={visibleWardDetail}
            isLoading={isDetailLoading}
            selectedCropId={selectedCropId}
            selectedMonth={selectedMonth}
            onSelectMonth={setSelectedMonth}
            agents={visibleAgents}
            hoveredAgentId={hoveredAgentId}
            onAgentHover={setHoveredAgentId}
          />
        </div>
      )}
    </div>
  );
}
