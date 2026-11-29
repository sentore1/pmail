import React, { useState, useRef } from 'react'
import { Search, SquarePen, Settings, LogOut, X, SlidersHorizontal, ShieldCheck, Keyboard } from 'lucide-react'

function TopBar({ user, onCompose, onShowSettings, onLogout, searchQuery, onSearchChange }) {
  const [showProfile, setShowProfile] = useState(false)
  const [showFilterPopover, setShowFilterPopover] = useState(false)
  const inputRef = useRef(null)

  return (
    <div className="sticky top-0 z-20 px-3 sm:px-5 pt-3 pb-2" style={{ background: '#f3f4f6' }}>
      <div className="bg-white rounded-2xl border border-[#e5e7eb] shadow-[0_1px_2px_rgba(15,23,42,0.03),0_1px_3px_rgba(15,23,42,0.02)] px-3 sm:px-4 py-2 flex items-center justify-between gap-3">

        {/* Left: logo wordmark */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="bg-[#1d4ed8] text-white font-bold text-xs tracking-tight px-2.5 py-1 rounded-lg">pryro</span>
          <span className="text-[16px] font-semibold tracking-tight text-gray-900">Pmail</span>
        </div>

        {/* Center: search */}
        <div className="relative flex-1 max-w-xl">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              placeholder="Search in mail"
              value={searchQuery}
              onChange={e => onSearchChange(e.target.value)}
              className="w-full bg-[#f3f4f6]/80 hover:bg-[#f3f4f6] focus:bg-white text-[13px] text-gray-900 placeholder-gray-500 pl-9 pr-24 py-2 rounded-full border border-transparent focus:border-[#2563eb] focus:outline-none transition"
            />
            <div className="absolute right-2 flex items-center gap-1">
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="p-1 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 transition cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium text-gray-400 bg-white border border-[#e5e7eb] rounded-md">/</kbd>
              <button
                type="button"
                onClick={() => setShowFilterPopover(v => !v)}
                className="p-1.5 rounded-full text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition cursor-pointer"
                title="Search filters"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Filter popover */}
          {showFilterPopover && (
            <div className="absolute left-0 right-0 mt-1.5 bg-white rounded-2xl border border-[#e5e7eb] shadow-lg p-3.5 z-30">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-semibold text-gray-700">Filter mail</span>
                <button onClick={() => { onSearchChange(''); setShowFilterPopover(false) }} className="text-[11px] font-medium text-[#1d4ed8] hover:underline cursor-pointer">Reset</button>
              </div>
              <p className="text-[11px] text-gray-400">Type in the search bar to filter messages by sender, subject, or content.</p>
            </div>
          )}
        </div>

        {/* Right: compose + avatar */}
        <div className="relative flex items-center gap-2.5 shrink-0">
          <button
            onClick={onCompose}
            className="inline-flex items-center gap-2 bg-[#1d4ed8] hover:bg-[#2563eb] text-white text-[13px] font-semibold px-4 py-2 rounded-full transition cursor-pointer"
          >
            <SquarePen className="w-4 h-4" />
            <span>Compose</span>
          </button>

          <button
            onClick={() => setShowProfile(v => !v)}
            className="w-8 h-8 rounded-full bg-[#1d4ed8] hover:bg-[#2563eb] text-white text-xs font-semibold flex items-center justify-center transition cursor-pointer"
          >
            {user?.name?.charAt(0).toUpperCase() || 'U'}
          </button>

          {showProfile && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowProfile(false)} />
              <div className="absolute right-0 top-11 w-64 bg-white rounded-2xl border border-[#e5e7eb] shadow-lg p-3 z-50">
                <div className="flex items-center gap-3 pb-3 border-b border-[#e5e7eb]">
                  <div className="w-9 h-9 rounded-full bg-[#1d4ed8] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                    {user?.name?.charAt(0).toUpperCase() || 'U'}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-gray-900 truncate">{user?.name || 'User'}</p>
                    <p className="text-[11px] text-gray-500 truncate">{user?.email || ''}</p>
                  </div>
                </div>
                <div className="pt-2 space-y-1 text-xs">
                  <button
                    onClick={() => { setShowProfile(false); onShowSettings() }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-gray-700 hover:bg-gray-100 transition cursor-pointer text-left"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-[#1d4ed8]" />
                    <span>Workspace &amp; Security</span>
                  </button>
                  <button
                    onClick={() => { setShowProfile(false); onShowSettings() }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-gray-700 hover:bg-gray-100 transition cursor-pointer text-left"
                  >
                    <Settings className="w-3.5 h-3.5 text-gray-500" />
                    <span>Settings</span>
                  </button>
                  <div className="border-t border-[#e5e7eb] my-1" />
                  <button
                    onClick={() => { setShowProfile(false); onLogout() }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-red-600 hover:bg-red-50 transition cursor-pointer text-left"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign out</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default TopBar
