"use client";

import { ReactNode } from "react";

interface BottomSheetProps {
  isInfoOpened: boolean;
  onToggle: (isOpen: boolean) => void;
  children: ReactNode;
}

export default function BottomSheet({ isInfoOpened, onToggle, children }: BottomSheetProps) {
  return (
    <>
      {/* Backdrop — strictly above all Leaflet panes (max 2000) */}
      {isInfoOpened && (
        <div
          className="fixed inset-0 bg-black/50 z-[2500] md:hidden"
          onClick={() => onToggle(false)}
        />
      )}

      {/* Bottom Sheet */}
      <div
        className={`fixed bottom-0 left-0 right-0 bg-white rounded-t-2xl shadow-2xl z-[2600] md:hidden transition-transform duration-200 flex flex-col ${
          isInfoOpened
            ? "translate-y-0 pointer-events-auto"
            : "translate-y-full pointer-events-none"
        }`}
        style={{ height: "82vh", maxHeight: "82vh" }}
        aria-hidden={!isInfoOpened}
      >
        {/* Handle Bar */}
        <button
          type="button"
          className="w-full py-3 px-4 border-b border-gray-100 flex flex-col items-center shrink-0 cursor-pointer bg-white rounded-t-2xl"
          onClick={() => onToggle(false)}
        >
          <div className="w-10 h-1 bg-gray-300 rounded-full mb-1.5" />
          <span className="text-xs font-bold text-gray-600">Chạm để đóng</span>
        </button>

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain bg-white">
          {children}
        </div>
      </div>
    </>
  );
}
