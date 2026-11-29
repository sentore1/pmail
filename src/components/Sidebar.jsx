import React, { useState } from 'react'
import { Pencil, Inbox, Send, Star, Trash2, MoreHorizontal, Bell, Settings, Users, Shield, Wallet, FileText, LogOut, ChevronDown, Mail, Archive, AlertOctagon, Contact } from 'lucide-react'

function Sidebar({
  onCompose,
  onShowKnoccRequests,
  onShowInbox,
  onShowSettings,
  currentView,
  onShowWallet,
  onNavigate,
  unreadCount = 0,
  knoccRequestCount = 0,
  draftCount = 0,
  user,
  onLogout,
}) {
  const [showMore, setShowMore] = useState(false)
  const [showProfileMenu, setShowProfileMenu] = useState(false)

  const navBtn = (view, Icon, label, badge, onClick) => {
    const active = currentView === view
    return (
      <button
        onClick={onClick || (() => onNavigate(view))}
        className={`w-full flex items-center justify-between px-3.5 py-2 rounded-full text-[13px] transition cursor-pointer ${
          active
            ? 'bg-[#eff6ff] text-[#1d4ed8] font-semibold'
            : 'text-gray-700 font-medium hover:bg-gray-100/80'
        }`}
      >
        <span className="flex items-center gap-3">
          <Icon className={`w-4 h-4 ${active ? 'text-[#1d4ed8]' : 'text-gray-500'}`} />
          <span>{label}</span>
        </span>
        {badge > 0 && (
          <span className={`tabular-nums text-[11px] font-medium px-2 py-0.5 rounded-full ${
            active ? 'text-[#1d4ed8] font-semibold' : 'text-gray-500 bg-gray-100'
          }`}>
            {badge}
          </span>
        )}
      </button>
    )
  }

  const subNavBtn = (view, Icon, label, onClick) => {
    const active = currentView === view
    return (
      <button
        onClick={onClick || (() => onNavigate(view))}
        className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
          active ? 'bg-[#eff6ff] text-[#1d4ed8]' : 'text-gray-600 hover:bg-gray-100/80'
        }`}
      >
        <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#1d4ed8]' : 'text-gray-400'}`} />
        <span>{label}</span>
      </button>
    )
  }

  return (
    <div className="w-[240px] shrink-0 bg-white rounded-2xl border border-[#e5e7eb] shadow-[0_1px_2px_rgba(15,23,42,0.03),0_1px_3px_rgba(15,23,42,0.02)] flex flex-col justify-between self-stretch">
      <div className="p-3.5 space-y-3 overflow-y-auto flex-1">
        {/* Logo */}
        <div className="flex items-center gap-2 px-1 pb-1">
          <img src="/pryro logo.png" alt="pryro" className="h-5 w-auto object-contain" onError={e => e.target.style.display='none'} />
          <span className="bg-[#1d4ed8] text-white font-bold text-xs tracking-tight px-2.5 py-1 rounded-lg">pryro</span>
          <span className="text-[15px] font-semibold tracking-tight text-gray-900">Pmail</span>
        </div>

        {/* Write button */}
        <button
          onClick={onCompose}
          className="w-full flex items-center gap-2.5 px-4 py-2.5 rounded-full border border-[#e5e7eb] bg-white hover:bg-[#eff6ff] hover:border-[#bfdbfe] text-[#1d4ed8] text-[13px] font-semibold transition cursor-pointer"
        >
          <Pencil className="w-4 h-4" />
          <span>Write</span>
        </button>

        {/* Primary nav */}
        <nav className="space-y-1">
          {navBtn('inbox', Inbox, 'Inbox', unreadCount, onShowInbox)}
          {navBtn('knocc-requests', Bell, 'Knocc Requests', knoccRequestCount, onShowKnoccRequests)}

          {/* More toggle */}
          <button
            onClick={() => setShowMore(!showMore)}
            className="w-full flex items-center justify-between px-3.5 py-2 rounded-full text-[13px] font-medium text-gray-700 hover:bg-gray-100/80 transition cursor-pointer"
          >
            <span className="flex items-center gap-3">
              <MoreHorizontal className="w-4 h-4 text-gray-500" />
              <span>More</span>
            </span>
            <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform duration-150 ${showMore ? 'rotate-180' : ''}`} />
          </button>

          {showMore && (
            <div className="mt-1 pl-2 space-y-0.5">
              {subNavBtn('starred', Star, 'Starred')}
              {subNavBtn('sent', Send, 'Sent')}
              {subNavBtn('drafts', FileText, `Drafts${draftCount > 0 ? ` (${draftCount})` : ''}`)}
              {subNavBtn('bin', Trash2, 'Bin')}
              {subNavBtn('contacts', Users, 'Approved Contacts')}
              {subNavBtn('blocked', Shield, 'Blocked Users')}
              <button
                onClick={onShowWallet}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-full text-xs font-medium text-gray-600 hover:bg-gray-100/80 transition cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5 text-gray-400" />
                <span>Wallet</span>
              </button>
              <button
                onClick={onShowSettings}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-full text-xs font-medium text-gray-600 hover:bg-gray-100/80 transition cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-gray-400" />
                <span>Knocc Settings</span>
              </button>
            </div>
          )}
        </nav>
      </div>

      {/* Footer */}
      <div className="border-t border-[#e5e7eb] bg-gray-50/50 rounded-b-2xl">
        {/* Storage bar */}
        <div className="px-3.5 pt-2.5 pb-2">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="font-medium text-gray-500">Storage</span>
            <span className="tabular-nums font-medium text-gray-700">4.2 GB of 15 GB</span>
          </div>
          <div className="w-full h-1.5 bg-gray-200 rounded-full overflow-hidden">
            <div className="h-full w-[28%] bg-[#1d4ed8] rounded-full" />
          </div>
        </div>

        {/* Icon row */}
        <div className="px-2.5 py-2 border-t border-[#e5e7eb]/70 flex items-center justify-between gap-1 relative">
          <button onClick={onShowInbox} title="Mail" className="p-1.5 rounded-lg text-[#1d4ed8] bg-[#eff6ff] transition cursor-pointer">
            <Mail className="w-4 h-4" />
          </button>
          <button onClick={() => onNavigate('contacts')} title="Contacts" className="p-1.5 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition cursor-pointer">
            <Users className="w-4 h-4" />
          </button>
          <button onClick={onShowKnoccRequests} title="Knocc Requests" className="p-1.5 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition cursor-pointer">
            <Bell className="w-4 h-4" />
          </button>
          <button onClick={onShowSettings} title="Settings" className="p-1.5 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition cursor-pointer">
            <Settings className="w-4 h-4" />
          </button>

          {/* Profile button + popup */}
          <div className="relative">
            <button
              onClick={() => setShowProfileMenu(v => !v)}
              title={user?.name || 'Profile'}
              className="w-7 h-7 bg-[#1d4ed8] hover:bg-[#2563eb] rounded-full flex items-center justify-center text-white text-xs font-bold transition cursor-pointer"
            >
              {user?.name?.charAt(0).toUpperCase() || 'U'}
            </button>

            {showProfileMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowProfileMenu(false)} />
                <div className="absolute bottom-full right-0 mb-2 w-56 bg-white rounded-2xl border border-[#e5e7eb] shadow-lg py-1 z-50">
                  <div className="px-3 py-2.5 border-b border-[#e5e7eb]">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 bg-[#1d4ed8] rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                        {user?.name?.charAt(0).toUpperCase() || 'U'}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-gray-900 truncate">{user?.name || 'User'}</p>
                        <p className="text-[11px] text-gray-500 truncate">{user?.email || ''}</p>
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => { setShowProfileMenu(false); onShowSettings() }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 transition rounded-lg"
                  >
                    <Settings className="w-3.5 h-3.5 text-gray-500" />
                    Settings
                  </button>
                  <div className="border-t border-[#e5e7eb] my-0.5" />
                  <button
                    onClick={() => { setShowProfileMenu(false); onLogout() }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-red-600 hover:bg-red-50 transition rounded-lg"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Logout
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default Sidebar
