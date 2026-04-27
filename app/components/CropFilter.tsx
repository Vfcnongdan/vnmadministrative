"use client";

import { useState, useRef, useEffect } from "react";
import { ChevronIcon } from "@/app/components/icons/chevron";
import { FilterIcon } from "@/app/components/icons/filter";
import { CheckIcon } from "@/app/components/icons/check";

interface CropFilterProps {
    availableCrops: string[];
    selectedCrop: string | null;
    onCropToggle: (crop: string) => void;
    onClearAll: () => void;
}

export default function CropFilter({
    availableCrops,
    selectedCrop,
    onCropToggle,
    onClearAll,
}: CropFilterProps) {
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    // Close dropdown when clicking outside
    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    return (
        <div className="relative" ref={dropdownRef}>
            <button
                onClick={() => setIsOpen(!isOpen)}
                className="w-full flex items-center justify-between px-4 py-2.5 bg-white border border-gray-200 rounded-lg shadow-sm hover:border-blue-400 transition-all text-sm group"
            >
                <div className="flex items-center gap-2 overflow-hidden">
                    <span className="text-gray-500 shrink-0">
                        {selectedCrop ? (
                            <span className="bg-blue-600 text-white min-w-[20px] h-5 px-1.5 rounded-full flex items-center justify-center text-[10px] font-bold">
                                1
                            </span>
                        ) : (
                            <FilterIcon className="w-4 h-4" />
                        )}
                    </span>
                    <span className={`truncate font-medium ${selectedCrop ? "text-blue-600" : "text-gray-700"}`}>
                        {selectedCrop ? (() => {
                            const clean = selectedCrop.replace(/^[\d\s\.]+/, "").trim();
                            return clean.charAt(0).toUpperCase() + clean.slice(1);
                        })() : "Tất cả cây trồng"}
                    </span>
                </div>
                <ChevronIcon className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${isOpen ? "rotate-90" : "rotate-0"}`} />
            </button>

            {isOpen && (
                <div className="absolute left-0 right-0 mt-2 bg-white border border-gray-100 rounded-xl shadow-xl z-[60] py-2 animate-in fade-in zoom-in-95 duration-200">
                    <div className="px-3 pb-2 border-b border-gray-50 flex items-center justify-between">
                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Danh sách cây trồng</span>
                        {selectedCrop && (
                            <button
                                onClick={(e) => { e.stopPropagation(); onClearAll(); }}
                                className="text-[10px] font-bold text-red-500 hover:text-red-600"
                            >
                                Xóa hết
                            </button>
                        )}
                    </div>
                    <div className="max-h-60 overflow-y-auto py-1">
                        <div
                            onClick={() => { onClearAll(); setIsOpen(false); }}
                            className={`flex items-center px-4 py-2.5 hover:bg-gray-50 cursor-pointer transition-colors ${!selectedCrop ? "bg-blue-50/50 text-blue-600 font-bold" : "text-gray-600"}`}
                        >
                            <span className="text-sm">Tất cả cây trồng</span>
                        </div>
                        {availableCrops.map((crop) => {
                            const cleanName = crop.replace(/^[\d\s\.]+/, "").trim();
                            const displayName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
                            return (
                                <div
                                    key={crop}
                                    onClick={() => { onCropToggle(crop); setIsOpen(false); }}
                                    className={`flex-shrink-0 flex items-center justify-between px-4 py-2.5 hover:bg-blue-50 cursor-pointer transition-colors ${selectedCrop === crop ? "bg-blue-50 text-blue-700 font-bold" : "text-gray-600"}`}
                                >
                                    <span className="text-sm">
                                        {displayName}
                                    </span>
                                    {selectedCrop === crop && (
                                        <CheckIcon className="w-4 h-4 text-blue-600" />
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}
