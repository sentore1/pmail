import React, { useState, useMemo, useRef, useEffect } from 'react'
import { RefreshCw, Filter, Clock, Trash2, X, Check } from 'lucide-react'

const threadKey = (subject = '') =>
  subject.replace(/^(re|fwd|fw):\s*/gi, '').trim().toLowerCase()

function EmailList({
  emails,
  selectedEmail,
  onSelectEmail,
  viewType,
  effectiveView,
  onViewChange,
  onDeleteEmails,
  onRefresh,
  searchQuery = '',
}) {
  const isRequestView = viewType === 'knocc-requests'
  const [inboxTab, setInboxTab] = useState('inbox')
  const [readFilter, setReadFilter] = useState('all')
  const [knoccTab, setKnoccTab] = useState('all')
  const [selectedIds, setSelectedIds] = useState(new Set())

  const handleTabChange = (tab) => {
    setInboxTab(tab)
    setSelectedIds(new Set())
    if (onViewChange) onViewChange(tab)
  }
  const handleKnoccTabChange = (tab) => {
    setKnoccTab(tab)
    setSelectedIds(new Set())
  }

  const unreadCount = useMemo(
    () => (!isRequestView ? emails.filter((e) => e.isRead === false).length : 0),
    [emails, isRequestView]
  )

  const filteredEmails = useMemo(() => {
    let list = emails
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      list = list.filter(
        (e) =>
          (e.subject || '').toLowerCase().includes(q) ||
          (e.sender?.name || e.sender || '').toLowerCase().includes(q) ||
          (e.sender?.email || e.email || '').toLowerCase().includes(q) ||
          (e.reason || '').toLowerCase().includes(q)
      )
    }
    if (isRequestView && knoccTab !== 'all') {
      list = list.filter((e) =>
        knoccTab === 'paid'
          ? e.paymentType?.toLowerCase() === 'paid'
          : e.paymentType?.toLowerCase() === 'pryro'
      )
    }
    return list
  }, [emails, searchQuery, isRequestView, knoccTab])

  const isEmailView = viewType !== 'contacts' && viewType !== 'blocked' && !isRequestView

  const threads = useMemo(() => {
    if (!isEmailView) return filteredEmails
    const map = new Map()
    filteredEmails.forEach((email) => {
      const key = threadKey(email.subject)
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(email)
    })
    return Array.from(map.values())
      .map((group) => {
        const sorted = [...group].sort((a, b) => new Date(a.sentAt) - new Date(b.sentAt))
        const latest = sorted[sorted.length - 1]
        return {
          ...latest,
          _thread: sorted,
          _threadCount: sorted.length,
          _hasUnread: sorted.some((e) => e.isRead === false),
        }
      })
      .sort((a, b) => new Date(b.sentAt) - new Date(a.sentAt))
  }, [filteredEmails, isEmailView])

  const visibleThreads = useMemo(() => {
    if (!isEmailView || readFilter === 'all') return threads
    if (readFilter === 'unread') return threads.filter((t) => t._hasUnread)
    return threads.filter((t) => !t._hasUnread)
  }, [threads, readFilter, isEmailView])

  const allSelected = visibleThreads.length > 0 && visibleThreads.every((e) => selectedIds.has(e.id))
  const someSelected = selectedIds.size > 0

  const toggleSelectAll = () => {
    if (allSelected) setSelectedIds(new Set())
    else setSelectedIds(new Set(visibleThreads.map((e) => e.id)))
  }
  const toggleSelect = (e, id) => {
    e.stopPropagation()
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  const handleDeleteSelected = () => {
    if (onDeleteEmails && selectedIds.size > 0) {
      const allIds = visibleThreads
        .filter((t) => selectedIds.has(t.id))
        .flatMap((t) => t._thread?.map((e) => e.id) || [t.id])
      onDeleteEmails(allIds)
      setSelectedIds(new Set())
    }
  }
  const clearSelection = () => setSelectedIds(new Set())

  const [showFilterMenu, setShowFilterMenu] = useState(false)
  const filterBtnRef = useRef(null)
  const filterMenuRef = useRef(null)

  useEffect(() => {
    const handler = (e) => {
      if (!filterBtnRef.current?.contains(e.target) && !filterMenuRef.current?.contains(e.target))
        setShowFilterMenu(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const filterOptions = [
    { value: 'all',    label: 'All',    desc: 'Show all emails' },
    { value: 'unread', label: 'Unread', desc: 'Only unread emails' },
    { value: 'read',   label: 'Read',   desc: 'Only read emails' },
  ]

  const getInitials = (name) => {
    if (!name || name === 'Unknown') return '?'
    const parts = name.trim().split(' ')
    return parts.length >= 2
      ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
      : name[0].toUpperCase()
  }
  const avatarPalette = [
    'bg-blue-500', 'bg-purple-500', 'bg-green-500', 'bg-orange-500',
    'bg-pink-500', 'bg-teal-500', 'bg-indigo-500', 'bg-rose-500',
  ]
  const getAvatarColor = (name) => {
    if (!name) return avatarPalette[0]
    let h = 0
    for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h)
    return avatarPalette[Math.abs(h) % avatarPalette.length]
  }
  const isActive = (item) => {
    if (!selectedEmail) return false
    if (item._thread) return item._thread.some((e) => e.id === selectedEmail.id || selectedEmail.id === item.id)
    return selectedEmail.id === item.id
  }

  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startOfWeek = new Date(startOfToday)
  startOfWeek.setDate(startOfToday.getDate() - startOfToday.getDay())
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  const getGroupLabel = (sentAt) => {
    if (!sentAt) return 'OLDER'
    const d = new Date(sentAt)
    if (d >= startOfToday) return 'TODAY'
    if (d >= startOfWeek) return 'THIS WEEK'
    if (d >= startOfMonth) return 'THIS MONTH'
    return d.toLocaleString('default', { month: 'long', year: 'numeric' }).toUpperCase()
  }

  return (
    <div className="w-[360px] shrink-0 bg-white rounded-2xl border border-[#e5e7eb] shadow-[0_1px_2px_rgba(15,23,42,0.03),0_1px_3px_rgba(15,23,42,0.02)] flex flex-col overflow-hidden self-stretch">

      {/* Tabs header */}
      <div className="px-4 pt-3 border-b border-[#e5e7eb] flex items-center justify-between">
        {!isRequestView ? (
          <>
            <div className="flex items-center gap-6">
              {[
                { id: 'inbox', label: 'Inbox', badge: unreadCount },
                { id: 'sent',  label: 'Sent' },
              ].map(({ id, label, badge }) => {
                const active = inboxTab === id
                return (
                  <button
                    key={id}
                    onClick={() => handleTabChange(id)}
                    className={`relative pb-2.5 text-[13px] transition cursor-pointer ${
                      active ? 'font-semibold text-[#1d4ed8]' : 'font-medium text-gray-500 hover:text-gray-900'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      {label}
                      {badge > 0 && (
                        <span className={`text-xs font-bold ${active ? 'text-[#1d4ed8]' : 'text-gray-400'}`}>{badge}</span>
                      )}
                    </span>
                    {active && <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#1d4ed8] rounded-full" />}
                  </button>
                )
              })}
            </div>
            <div className="flex items-center gap-1 pb-2 relative">
              <button onClick={onRefresh} className="p-1.5 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition cursor-pointer" title="Refresh">
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button
                ref={filterBtnRef}
                onClick={() => setShowFilterMenu(v => !v)}
                className={`p-1.5 rounded-lg transition cursor-pointer ${readFilter !== 'all' ? 'bg-[#eff6ff] text-[#1d4ed8]' : 'text-gray-500 hover:text-gray-900 hover:bg-gray-100'}`}
                title="Filter"
              >
                <Filter className="w-3.5 h-3.5" />
              </button>
              {showFilterMenu && (
                <div
                  ref={filterMenuRef}
                  className="absolute right-0 top-full mt-1 w-44 bg-white rounded-xl shadow-lg border border-[#e5e7eb] z-50 py-1 overflow-hidden"
                >
                  <p className="px-3 py-1.5 text-[10px] font-semibold text-gray-400 uppercase tracking-wider">Filter by</p>
                  {filterOptions.map(opt => (
                    <button
                      key={opt.value}
                      onClick={() => { setReadFilter(opt.value); setShowFilterMenu(false) }}
                      className={`w-full flex items-center justify-between px-3 py-2 text-sm transition hover:bg-gray-50 ${
                        readFilter === opt.value ? 'text-[#1d4ed8] font-semibold' : 'text-gray-700'
                      }`}
                    >
                      <div>
                        <p className="leading-tight">{opt.label}</p>
                        <p className="text-[10px] text-gray-400 font-normal">{opt.desc}</p>
                      </div>
                      {readFilter === opt.value && <Check className="w-3.5 h-3.5 text-[#1d4ed8] shrink-0" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="flex items-center justify-between w-full pb-2.5">
            <h2 className="text-[13px] font-semibold text-gray-900">Knocc Requests</h2>
            <div className="flex items-center gap-1">
              {[['all', ''], ['paid', 'bg-green-500'], ['pryro', 'bg-purple-500']].map(([tab, dot]) => (
                <button
                  key={tab}
                  onClick={() => handleKnoccTabChange(tab)}
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold transition cursor-pointer flex items-center gap-1 ${
                    knoccTab === tab ? 'bg-[#1d4ed8] text-white' : 'text-gray-500 hover:bg-gray-100'
                  }`}
                >
                  {dot && <div className={`w-2 h-2 ${dot} rounded-full`} />}
                  {tab.charAt(0).toUpperCase() + tab.slice(1)}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bulk select + pill filters */}
      {isEmailView && (
        <div className="px-4 py-2.5 border-b border-[#e5e7eb] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={toggleSelectAll}
              className="w-3.5 h-3.5 rounded border-gray-300 accent-[#1d4ed8] cursor-pointer"
            />
            {someSelected ? (
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-gray-500">{selectedIds.size} selected</span>
                <button
                  onClick={handleDeleteSelected}
                  className="flex items-center gap-1 px-2 py-0.5 bg-red-500 hover:bg-red-600 text-white text-[11px] font-semibold rounded-full transition cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" /> Delete
                </button>
                <button onClick={clearSelection} className="p-0.5 hover:bg-gray-100 rounded-full cursor-pointer">
                  <X className="w-3 h-3 text-gray-400" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                {['all', 'read', 'unread'].map((f) => (
                  <button
                    key={f}
                    onClick={() => setReadFilter(f)}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
                      readFilter === f
                        ? 'bg-[#1d4ed8] text-white font-semibold'
                        : 'text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    {f.charAt(0).toUpperCase() + f.slice(1)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* List */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-3">

        {/* Contacts / Blocked */}
        {(viewType === 'contacts' || viewType === 'blocked') && (
          filteredEmails.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-10">
              {searchQuery ? 'No results found' : viewType === 'contacts' ? 'No approved contacts' : 'No blocked users'}
            </p>
          ) : filteredEmails.map((person) => (
            <div
              key={person.id}
              onClick={() => onSelectEmail(person)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition border border-transparent mt-1 ${
                selectedEmail?.id === person.id ? 'bg-[#eff6ff]/80 border-[#dbeafe]' : 'hover:bg-gray-50'
              }`}
            >
              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-white text-xs font-bold ${getAvatarColor(person.name || person.email)}`}>
                {getInitials(person.name || person.email || '?')}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-semibold text-gray-900 truncate">{person.name || 'Unknown'}</p>
                <p className="text-xs text-gray-500 truncate">{person.email}</p>
              </div>
              {viewType === 'blocked' && <span className="text-xs text-red-500">Blocked</span>}
              {viewType === 'contacts' && person.verified && <span className="text-xs text-[#1d4ed8]">✓</span>}
            </div>
          ))
        )}

        {/* Knocc requests */}
        {isRequestView && (
          filteredEmails.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-10">
              {searchQuery ? 'No results found' : 'No requests'}
            </p>
          ) : filteredEmails.map((email) => {
            const senderName =
              email.sender?.name ||
              (typeof email.sender === 'string' ? email.sender : null) ||
              'Unknown'
            const active = selectedEmail?.id === email.id
            return (
              <div
                key={email.id}
                onClick={() => onSelectEmail(email)}
                className={`relative flex items-start gap-2.5 px-3 py-2.5 rounded-xl cursor-pointer transition border mt-1 ${
                  active ? 'bg-[#eff6ff]/80 border-[#dbeafe]' : 'border-transparent hover:bg-gray-50'
                }`}
              >
                {active && <span className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full bg-[#1d4ed8]" />}
                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 text-xs font-bold text-white ${getAvatarColor(senderName)}`}>
                  {getInitials(senderName)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="text-[13px] font-bold text-gray-900 truncate">{senderName}</span>
                    <span className="text-[11px] text-gray-400 shrink-0 ml-2">
                      {email.sentAt
                        ? new Date(email.sentAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
                        : email.timestamp}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 truncate">Reason: {email.reason || ''}</p>
                  {email.status?.toLowerCase() === 'pending' && (
                    <span className="inline-flex items-center gap-1 text-xs text-amber-600 font-semibold mt-0.5">
                      <Clock className="w-3 h-3" /> Pending
                    </span>
                  )}
                </div>
              </div>
            )
          })
        )}

        {/* Email threads */}
        {isEmailView && (
          visibleThreads.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-10">
              {searchQuery ? 'No results found' : 'No emails'}
            </p>
          ) : (() => {
            const groupOrder = []
            const groupMap = {}
            visibleThreads.forEach((thread) => {
              const label = getGroupLabel(thread.sentAt)
              if (!groupMap[label]) { groupMap[label] = []; groupOrder.push(label) }
              groupMap[label].push(thread)
            })

            return groupOrder.map((label) => (
              <div key={label}>
                <div className="px-1 pt-3 pb-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-semibold tracking-wider text-gray-400 uppercase">{label}</span>
                  <span className="tabular-nums text-[11px] text-gray-400">{groupMap[label].length}</span>
                </div>

                {groupMap[label].map((thread) => {
                  const active = isActive(thread)
                  const isSent = effectiveView === 'sent'
                  const firstRecipient = thread.recipients?.find((r) => r.type === 'TO')?.recipient
                  const externalEmail = thread.externalRecipients?.[0]
                  const displayName = isSent
                    ? firstRecipient?.name || firstRecipient?.email || externalEmail || 'Unknown'
                    : thread.sender?.name ||
                      (typeof thread.sender === 'string' ? thread.sender : null) ||
                      'Unknown'
                  const subjectText = thread.subject || '(No subject)'
                  const isUnread = thread._hasUnread
                  const previewText = thread.body
                    ? thread.body.replace(/<[^>]+>/g, '').slice(0, 60)
                    : thread.preview || ''
                  const isChecked = selectedIds.has(thread.id)
                  const count = thread._threadCount || 1

                  return (
                    <div
                      key={thread.id}
                      onClick={() => onSelectEmail(thread)}
                      className={`relative flex items-start gap-2.5 px-3 py-2.5 rounded-xl cursor-pointer transition group border mb-1 ${
                        active
                          ? 'bg-[#eff6ff]/80 border-[#dbeafe]'
                          : isChecked
                          ? 'bg-blue-50/50 border-transparent'
                          : 'border-transparent hover:bg-gray-50'
                      }`}
                    >
                      {active && <span className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full bg-[#1d4ed8]" />}

                      {/* Checkbox */}
                      <div className="shrink-0 w-3.5 mt-2.5" onClick={(e) => toggleSelect(e, thread.id)}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          className="w-3.5 h-3.5 rounded border-gray-300 accent-[#1d4ed8] cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity"
                        />
                      </div>

                      {/* Avatar */}
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-white text-xs font-bold mt-0.5 ${getAvatarColor(displayName)}`}>
                        {getInitials(displayName)}
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <span className={`text-[13px] truncate ${isUnread ? 'font-bold text-gray-900' : 'font-semibold text-gray-800'}`}>
                              {displayName}
                            </span>
                            {count > 1 && (
                              <span className="shrink-0 text-xs font-semibold text-gray-400">{count}</span>
                            )}
                          </div>
                          <span className={`tabular-nums text-[11px] shrink-0 ${isUnread ? 'font-semibold text-gray-900' : 'text-gray-400'}`}>
                            {thread.sentAt
                              ? new Date(thread.sentAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
                              : thread.timestamp}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 mb-0.5">
                          {isUnread && <div className="w-1.5 h-1.5 bg-[#1d4ed8] rounded-full shrink-0" />}
                          <p className={`text-xs truncate ${isUnread ? 'font-semibold text-gray-900' : 'text-gray-700'}`}>
                            {subjectText}
                          </p>
                          {thread.inboundRequest?.status === 'PAID' && (
                            <span className="shrink-0 text-[10px] font-semibold bg-orange-100 text-orange-700 px-1.5 py-0.5 rounded-full">Decide</span>
                          )}
                          {thread.inboundRequest?.status === 'ACCEPTED' && (
                            <span className="shrink-0 text-[10px] font-semibold bg-green-100 text-green-700 px-1.5 py-0.5 rounded-full">Accepted</span>
                          )}
                        </div>

                        <p className="text-xs text-gray-500 truncate">{previewText}</p>
                      </div>
                    </div>
                  )
                })}
              </div>
            ))
          })()
        )}
      </div>
    </div>
  )
}

export default EmailList
