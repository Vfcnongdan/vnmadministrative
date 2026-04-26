"use client";

import dynamic from "next/dynamic";
import { useState, useEffect, useRef } from "react";
import { Province, SelectedLocation } from "./types/administrative";
import LocationList from "./components/LocationList";
import BottomSheet from "./components/BottomSheet";
import InfoPanel from "./components/InfoPanel";
import CropFilter from "./components/CropFilter";
import { SheetResult } from "./types/sheet-data";
import { CloseIcon } from "@/app/components/icons/close";
import { normalizeLocationName } from "./utils/location";
import { parseGoogleSheetResponse } from "./utils/sheet-parser";
import HamburgerMenu from "./components/HamburgerMenu";
import { User } from "./types/user";

const VietnamMap = dynamic(() => import("./components/VietnamMap"), {
  ssr: false,
  loading: () => <div className="text-white">Loading Map...</div>,
});

export default function Home() {
  const [provinces, setProvinces] = useState<Province[]>([]);
  const [selectedLocation, setSelectedLocation] =
    useState<SelectedLocation | null>(null);
  const [sheetData, setSheetData] = useState<SheetResult>({
    locations: [],
    productCatalog: {},
  });
  const [isMobileInfoOpen, setIsMobileInfoOpen] = useState(false);
  const [isBottomSheetOpen, setIsBottomSheetOpen] = useState(false);
  const [isOpenInfoPanel, setIsOpenInfoPanel] = useState(false);
  const [selectedCrop, setSelectedCrop] = useState<string | null>(null);
  const [hoveredAgentId, setHoveredAgentId] = useState<string | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [trackingUsernames, setTrackingUsernames] = useState<string[]>([]);
  const [currentUserLocation, setCurrentUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [currentSession, setCurrentSession] = useState<{ authenticated: boolean; user?: any } | null>(null);
  const [focusedUser, setFocusedUser] = useState<User | null>(null);

  // Fetch Sheet Data
  useEffect(() => {
    const SHEET_ID = process.env.NEXT_PUBLIC_SHEET_ID;
    const API_KEY = process.env.NEXT_PUBLIC_GOOGLE_API_KEY;
    const RANGE_AREA = "Area!A1:EU6000";
    const RANGE_VOLUMN = "Volumn!A1:VV6000";
    const RANGE_VALUE = "Value Market!A1:VV6000";
    const RANGE_PRODUCTS = "Products!A1:E200";
    const RANGE_AGENTS = "Agents!A1:Z6000";

    fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values:batchGet?ranges=${RANGE_AREA}&ranges=${RANGE_VOLUMN}&ranges=${RANGE_VALUE}&ranges=${RANGE_PRODUCTS}&ranges=${RANGE_AGENTS}&key=${API_KEY}`,
    )
      .then((res) => {
        if (!res.ok) throw new Error("Auth/Network error");
        return res.json();
      })
      .then((data) => {
        if (data.valueRanges && data.valueRanges.length >= 5) {
          const areaValues = data.valueRanges[0].values || [];
          const volumnValues = data.valueRanges[1].values || [];
          const valueValues = data.valueRanges[2].values || [];
          const productValues = data.valueRanges[3].values || [];
          const agentValues = data.valueRanges[4].values || [];

          const processed = parseGoogleSheetResponse(
            areaValues,
            volumnValues,
            valueValues,
            productValues,
            agentValues,
          );
          setSheetData(processed);
        }
      })
      .catch((err) => { });

    // Register Service Worker for PWA
    if ("serviceWorker" in navigator) {
      const registerSW = () => {
        navigator.serviceWorker
          .register("/sw.js")
          .then((reg) => { })
          .catch((err) => { });
      };

      if (document.readyState === "complete") {
        registerSW();
      } else {
        window.addEventListener("load", registerSW);
      }
    }
  }, []);

  // Request Geolocation Permission on Load
  useEffect(() => {
    if ("geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setCurrentUserLocation({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          });
        },
        (error) => { },
        {
          enableHighAccuracy: false,
          timeout: 10000,
          maximumAge: 60000,
        }
      );
    }
  }, []);

  // Fetch Session
  useEffect(() => {
    fetch("/api/auth/session")
      .then(res => {
        if (res.status === 401) {
          window.location.href = "/login";
          return;
        }
        return res.json();
      })
      .then(data => { if (data) setCurrentSession(data) })
      .catch(err => { });
  }, []);

  // Check Session on Interaction (Throttled)
  const lastSessionCheck = useRef(Date.now());
  useEffect(() => {
    const handleInteraction = () => {
      const now = Date.now();
      // Check at most once every 30 seconds
      if (now - lastSessionCheck.current > 30000) {
        lastSessionCheck.current = now;
        fetch("/api/auth/session")
          .then(res => {
            if (res.status === 401) {
              window.location.href = "/login";
            }
          })
          .catch(() => {});
      }
    };

    window.addEventListener('click', handleInteraction, { passive: true });
    window.addEventListener('touchstart', handleInteraction, { passive: true });

    return () => {
      window.removeEventListener('click', handleInteraction);
      window.removeEventListener('touchstart', handleInteraction);
    };
  }, []);

  // Fetch Users and Tracking List
  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const res = await fetch("/api/admin/users");
        if (res.ok) {
          const data = await res.json();
          if (data.success) {
            setUsers(data.users);
          }
        }
      } catch (err) { }
    };

    fetchUsers();

    const saved = localStorage.getItem("gps_tracking_users");
    if (saved) {
      try {
        setTrackingUsernames(JSON.parse(saved));
      } catch (e) { }
    }
  }, []);

  // Fetch Latest Positions for Tracked Users
  useEffect(() => {
    if ((currentSession?.user?.role !== 'admin' && currentSession?.user?.role !== 'bgd') || trackingUsernames.length === 0) return;

    const fetchPositions = async () => {
      try {
        const res = await fetch(`/api/tracking?usernames=${trackingUsernames.join(",")}`);
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.users) {
            // Merge positions into users state
            setUsers(prevUsers => prevUsers.map(user => {
              // Find position in the array returned by GAS
              const pos = Array.isArray(data.users)
                ? data.users.find((u: any) => u.username === user.username)
                : data.users[user.username]; // Fallback if it's an object

              if (pos) {
                return {
                  ...user,
                  lat: pos.lat,
                  lng: pos.lon || pos.lng,
                  lastActive: pos.time
                };
              }
              return user;
            }));
          }
        }
      } catch (err) { }
    };

    fetchPositions();
    const intervalId = setInterval(fetchPositions, 2 * 60 * 1000); // Every 2 minutes
    return () => clearInterval(intervalId);
  }, [currentSession, trackingUsernames]);

  // Location Tracking Interval (30 minutes)
  useEffect(() => {
    if (!currentSession?.user) return;
    const role = currentSession.user.role;
    if (role === 'admin' || role === 'bgd') return;

    const reportLocation = async () => {
      if ("geolocation" in navigator) {
        navigator.geolocation.getCurrentPosition(
          async (position) => {
            try {
              await fetch("/api/tracking", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  lat: position.coords.latitude,
                  lng: position.coords.longitude,
                  timestamp: new Date().toISOString(),
                }),
              });
            } catch (err) { }
          },
          (error) => { },
          { enableHighAccuracy: false, timeout: 10000 }
        );
      }
    };

    // Initial report
    reportLocation();

    // Set interval for every 30 minutes
    const intervalId = setInterval(reportLocation, 30 * 60 * 1000);

    return () => clearInterval(intervalId);
  }, [currentSession]);

  useEffect(() => {
    // Load administrative data
    fetch("/data/vietnam-administrative.json")
      .then((res) => res.json())
      .then((data) => {
        const transformedProvinces: Province[] = data
          .map((province: any) => ({
            name: province.name,
            code: String(province.code),
            danSo: province.danSo,
            dienTich: province.dienTich,
            wards: (province.wards || [])
              .map((ward: any) => ({
                name: ward.name,
                code: String(ward.code),
                provinceCode: String(ward.provinceCode),
                danSo: ward.danSo,
                dienTich: ward.dienTich,
              }))
              .sort((a: any, b: any) => a.name.localeCompare(b.name, "vi")),
          }))
          .sort((a: Province, b: Province) =>
            a.name.localeCompare(b.name, "vi"),
          );
        setProvinces(transformedProvinces);
      })
      .catch((err) => {
        console.error("Failed to load administrative data:", err);
      });
  }, []);

  const handleLocationClick = (location: SelectedLocation) => {
    setSelectedLocation(location);
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setIsMobileInfoOpen(true);
      setIsBottomSheetOpen(true);
    }
  };

  const handleFeatureClick = (location: SelectedLocation) => {
    setSelectedLocation(location);
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setIsMobileInfoOpen(true);
      setIsBottomSheetOpen(true);
    }
  };

  useEffect(() => {
    setIsOpenInfoPanel(!!selectedLocation);
  }, [selectedLocation]);

  // Handle body scroll lock on mobile
  useEffect(() => {
    const isMobile = window.innerWidth < 768;
    if (isMobile && (isBottomSheetOpen || isMobileInfoOpen)) {
      document.body.classList.add("no-scroll");
    } else {
      document.body.classList.remove("no-scroll");
    }

    return () => {
      document.body.classList.remove("no-scroll");
    };
  }, [isBottomSheetOpen, isMobileInfoOpen]);

  // Extract unique crops
  const availableCrops = Array.from(
    new Set(
      sheetData.locations
        .flatMap((item) => item.crops.map((c) => c.name))
        .filter(Boolean),
    ),
  ).sort();

  // Filter agents based on selectedLocation using province and ward (return all if none selected)
  const filteredAgents = (sheetData.agents || []).filter((agent) => {
    if (!selectedLocation) return true;

    const normSelectedName = normalizeLocationName(selectedLocation.name);
    const agentProv = normalizeLocationName(agent.province);
    const agentWard = normalizeLocationName(agent.ward);

    // Get parent province normalization for ward filtering
    let normParentProv = "";
    if (selectedLocation.type === "ward" && selectedLocation.provinceCode) {
      const parent = provinces.find(
        (p) => p.code === selectedLocation.provinceCode,
      );
      if (parent) normParentProv = normalizeLocationName(parent.name);
    }

    if (selectedLocation.type === "province") {
      return agentProv === normSelectedName;
    } else {
      const isProvMatch = !normParentProv || agentProv === normParentProv;
      const isWardMatch = agentWard === normSelectedName;
      return isProvMatch && isWardMatch;
    }
  });

  // Get province codes that grow selected crops
  const highlightedProvinceCodes = selectedCrop
    ? Array.from(
      new Set(
        sheetData.locations
          .filter((item) => item.crops.some((c) => c.name === selectedCrop))
          .map((item) => {
            const rowProv = normalizeLocationName(item.province || "");
            const matchingProv = provinces.find(
              (p) => normalizeLocationName(p.name) === rowProv,
            );
            return matchingProv?.code;
          })
          .filter(Boolean) as string[],
      ),
    )
    : [];

  // Get ward codes in the selected province that grow the selected crop
  const highlightedWardCodes =
    selectedCrop && selectedLocation
      ? (() => {
        const provinceCode = selectedLocation.provinceCode;
        const province = provinces.find((p) => p.code === provinceCode);
        if (!province) return [];

        const provinceNormalized = normalizeLocationName(province.name);

        return sheetData.locations
          .filter(
            (item) =>
              normalizeLocationName(item.province) === provinceNormalized &&
              item.crops.some((c) => c.name === selectedCrop),
          )
          .map((item) => {
            const wardNormalized = normalizeLocationName(item.ward || "");
            const matchingWard = province.wards.find(
              (w) => normalizeLocationName(w.name) === wardNormalized,
            );
            return matchingWard?.code;
          })
          .filter(Boolean) as string[];
      })()
      : [];

  const handleCropToggle = (crop: string) => {
    setSelectedCrop((prev) => (prev === crop ? null : crop));
  };

  const handleMapClick = () => {
    setSelectedLocation(null);
    setSelectedCrop(null);
    setHoveredAgentId(null);
    setIsMobileInfoOpen(false);
    setIsBottomSheetOpen(false);
    setIsOpenInfoPanel(false);
  };

  return (
    <main className="flex items-center justify-center min-h-screen bg-black overflow-hidden font-sans">
      <div className="relative w-full h-screen flex">
        {/* LEFT: Desktop Sidebar - Location List */}
        <div className="hidden md:flex md:flex-col w-80 h-full border-r border-gray-100 bg-white z-20  shrink-0">
          <div className="p-4 border-b bg-white">
            <h3 className="text-sm font-bold text-gray-700 mb-3 uppercase tracking-wider">
              Lọc theo cây trồng
            </h3>
            <CropFilter
              availableCrops={availableCrops}
              selectedCrop={selectedCrop}
              onCropToggle={handleCropToggle}
              onClearAll={() => setSelectedCrop(null)}
            />
            {selectedCrop && (
              <p className="text-[10px] text-blue-500 font-bold mt-3 italic bg-blue-50/50 p-2 rounded-lg border border-blue-100/50">
                Đang hiển thị {highlightedProvinceCodes.length} tỉnh có trồng
                cây này
              </p>
            )}
          </div>
          <div className="flex-1 flex flex-col overflow-hidden">
            <LocationList
              provinces={provinces}
              selectedLocation={selectedLocation}
              onLocationClick={handleLocationClick}
              highlightedProvinceCodes={highlightedProvinceCodes}
              highlightedWardCodes={highlightedWardCodes}
            />
          </div>
        </div>

        {/* CENTER: Map Container */}
        <div className="flex-1 relative z-10">
          <HamburgerMenu 
            trackedUsers={users.filter(u => trackingUsernames.includes(u.username))}
            onUserClick={(user) => setFocusedUser(user)}
          />
          <VietnamMap
            selectedLocation={selectedLocation}
            onFeatureClick={handleFeatureClick}
            onMapClick={handleMapClick}
            highlightedProvinceCodes={highlightedProvinceCodes}
            highlightedWardCodes={highlightedWardCodes}
            agents={sheetData.agents || []}
            provinces={provinces}
            hoveredAgentId={hoveredAgentId}
            onAgentHover={setHoveredAgentId}
            users={(currentSession?.user?.role === 'admin' || currentSession?.user?.role === 'bgd') ? users.filter(u => trackingUsernames.includes(u.username)) : []}
            currentUserLocation={(currentSession?.user?.role === 'admin' || currentSession?.user?.role === 'bgd') ? currentUserLocation : null}
            focusedUser={focusedUser}
          />
        </div>

        {/* RIGHT: Desktop Info Panel Sidebar */}
        {isOpenInfoPanel && (
          <div className="hidden md:flex md:flex-col w-[400px] h-full overflow-hidden border-l border-gray-100 bg-white z-20 shadow-[-10px_0_30px_rgba(0,0,0,0.05)] animate-in slide-in-from-right duration-300 shrink-0">
            <div className="flex items-center justify-between px-6 py-4 border-b bg-white sticky top-0 z-10">
              {selectedLocation && (
                <div>
                  <h3 className="font-bold text-gray-900 leading-tight">
                    {selectedLocation.name}
                  </h3>
                  <p className="text-xs text-gray-500 uppercase tracking-wider mt-0.5">
                    {selectedLocation.type === "ward"
                      ? "Xã / Phường"
                      : "Tỉnh / Thành phố"}
                  </p>
                </div>
              )}
              <button
                onClick={() => setIsOpenInfoPanel(false)}
                className="p-2.5 bg-gray-50 hover:bg-gray-100 text-gray-500 rounded-full transition-colors"
              >
                <CloseIcon />
              </button>
            </div>
            <InfoPanel
              selectedLocation={selectedLocation}
              sheetData={sheetData.locations}
              provinces={provinces}
              productCatalog={sheetData.productCatalog}
              selectedCrop={selectedCrop}
              agents={filteredAgents}
              hoveredAgentId={hoveredAgentId}
              onAgentHover={setHoveredAgentId}
            />
          </div>
        )}

        {/* MOBILE: Bottom Sheet List */}
        <div className="md:hidden">
          <BottomSheet
            isInfoOpened={isBottomSheetOpen}
            onToggle={setIsBottomSheetOpen}
          >
            <div className="px-4 py-4 border-b bg-gray-50/50">
              <h3 className="text-xs font-bold text-gray-500 mb-3 uppercase tracking-widest">
                Lọc cây trồng
              </h3>
              <CropFilter
                availableCrops={availableCrops}
                selectedCrop={selectedCrop}
                onCropToggle={handleCropToggle}
                onClearAll={() => setSelectedCrop(null)}
              />
            </div>
            <LocationList
              provinces={provinces}
              selectedLocation={selectedLocation}
              onLocationClick={handleLocationClick}
              highlightedProvinceCodes={highlightedProvinceCodes}
              highlightedWardCodes={highlightedWardCodes}
            />
          </BottomSheet>

          {/* MOBILE: Info Modal/Popup */}
          {isMobileInfoOpen && selectedLocation && (
            <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0">
              <div
                className="absolute inset-0 bg-black/50 touch-none"
                onClick={() => setIsMobileInfoOpen(false)}
              />

              <div className="relative bg-white w-full max-w-lg rounded-t-2xl sm:rounded-2xl shadow-2xl h-[85vh] overflow-hidden flex flex-col animate-in slide-in-from-bottom duration-300">
                <div className="flex items-center justify-between px-6 py-4 border-b bg-white sticky top-0 z-10">
                  <div>
                    <h3 className="font-bold text-gray-900 leading-tight">
                      {selectedLocation.name}
                    </h3>
                    <p className="text-xs text-gray-500 uppercase tracking-wider mt-0.5">
                      {selectedLocation.type === "ward"
                        ? "Xã / Phường"
                        : "Tỉnh / Thành phố"}
                    </p>
                  </div>
                  <button
                    onClick={() => setIsMobileInfoOpen(false)}
                    className="p-2.5 bg-gray-50 hover:bg-gray-100 text-gray-500 rounded-full transition-colors"
                  >
                    <CloseIcon />
                  </button>
                </div>
                <div className="flex-1 flex flex-col overflow-hidden">
                  <InfoPanel
                    selectedLocation={selectedLocation}
                    sheetData={sheetData.locations}
                    provinces={provinces}
                    productCatalog={sheetData.productCatalog}
                    selectedCrop={selectedCrop}
                    agents={filteredAgents}
                    hoveredAgentId={hoveredAgentId}
                    onAgentHover={setHoveredAgentId}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
