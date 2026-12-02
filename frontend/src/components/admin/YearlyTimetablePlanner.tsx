import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Bus,
  Clock,
  Edit3,
  RotateCcw,
  RefreshCw,
  Download,
  Shield,
  Lock,
  CheckCircle2,
  AlertTriangle,
  X,
  Save,
  LayoutGrid,
  CalendarDays,
  Sparkles,
} from 'lucide-react';
import { useBookingStore } from '../../store/bookingStore';
import {
  timetablesApi,
  type MasterTimetable,
  type YearlyTimetableDay,
  type YearlyTimetableResponse,
  type TimetableRotationSlot,
} from '../../services/api';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const WEEKDAYS_SHORT = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const WEEKDAYS_FULL = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const YearlyTimetablePlanner: React.FC = () => {
  const { currentUser, loadRoutes } = useBookingStore();
  const isSuperAdmin = currentUser?.role === 'super_admin';
  const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token') || '';

  const currentYear = new Date().getFullYear();
  const todayStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const [timetables, setTimetables] = useState<MasterTimetable[]>([]);
  const [selectedTimetableId, setSelectedTimetableId] = useState<string>('');
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [viewMode, setViewMode] = useState<'year' | 'month'>('year');
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth() + 1); // 1..12

  const [yearData, setYearData] = useState<YearlyTimetableResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [toast, setToast] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Day override modal state
  const [editingDay, setEditingDay] = useState<YearlyTimetableDay | null>(null);
  const [dayIsOff, setDayIsOff] = useState<boolean>(false);
  const [dayOutTime, setDayOutTime] = useState<string>('');
  const [dayInTime, setDayInTime] = useState<string>('');
  const [dayPrice, setDayPrice] = useState<string>('');
  const [dayNote, setDayNote] = useState<string>('');
  const [savingDay, setSavingDay] = useState<boolean>(false);

  // 21-Day Master Pattern Editor Modal state
  const [showMasterModal, setShowMasterModal] = useState<boolean>(false);
  const [masterAnchorDate, setMasterAnchorDate] = useState<string>('');
  const [masterPrice, setMasterPrice] = useState<number>(1157);
  const [masterBusType, setMasterBusType] = useState<string>('');
  const [masterPattern, setMasterPattern] = useState<TimetableRotationSlot[]>([]);
  const [savingMaster, setSavingMaster] = useState<boolean>(false);

  const showToast = (text: string, type: 'success' | 'error') => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 4500);
  };

  // Load list of master timetables first
  useEffect(() => {
    if (!isSuperAdmin) return;
    let active = true;
    (async () => {
      try {
        const list = await timetablesApi.getAll();
        if (!active) return;
        setTimetables(list);
        if (list.length > 0) {
          setSelectedTimetableId((prev) => prev || list[0].id);
        } else {
          setLoading(false);
        }
      } catch (err: any) {
        if (active) {
          showToast(err.message || 'Failed to load bus timetables.', 'error');
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [isSuperAdmin]);

  const fetchYearView = useCallback(async () => {
    if (!isSuperAdmin || !selectedTimetableId || !token) return;
    setLoading(true);
    try {
      const res = await timetablesApi.getYearView(token, selectedTimetableId, selectedYear);
      setYearData(res);
    } catch (err: any) {
      showToast(err.message || 'Failed to load yearly timetable.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, selectedTimetableId, selectedYear, token]);

  useEffect(() => {
    fetchYearView();
  }, [fetchYearView]);

  // Group days by month (1..12)
  const daysByMonth = useMemo(() => {
    const map: Record<number, YearlyTimetableDay[]> = {};
    for (let m = 1; m <= 12; m++) map[m] = [];
    if (yearData?.days) {
      for (const d of yearData.days) {
        map[d.month]?.push(d);
      }
    }
    return map;
  }, [yearData]);

  // Open single-day editor modal
  const openDayEditor = (day: YearlyTimetableDay) => {
    setEditingDay(day);
    setDayIsOff(day.isOff);
    setDayOutTime(day.out || '');
    setDayInTime(day.in || '');
    setDayPrice(String(day.price ?? yearData?.timetable.price ?? 1157));
    setDayNote(day.note || '');
  };

  const handleSaveDayOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDay || !yearData) return;
    setSavingDay(true);
    try {
      const res = await timetablesApi.saveDayOverride(token, yearData.timetable.id, {
        date: editingDay.date,
        outTime: dayIsOff ? null : (dayOutTime.trim() || null),
        inTime: dayIsOff ? null : (dayInTime.trim() || null),
        isOff: dayIsOff || (!dayOutTime.trim() && !dayInTime.trim()),
        price: dayPrice ? Number(dayPrice) : null,
        note: dayNote.trim() || null,
      });
      showToast(res.message || `Updated ${editingDay.date}`, 'success');
      setEditingDay(null);
      await fetchYearView();
      loadRoutes();
    } catch (err: any) {
      showToast(err.message || 'Failed to save override.', 'error');
    } finally {
      setSavingDay(false);
    }
  };

  const handleRevertDayOverride = async () => {
    if (!editingDay || !yearData) return;
    setSavingDay(true);
    try {
      const res = await timetablesApi.deleteDayOverride(token, yearData.timetable.id, editingDay.date);
      showToast(res.message || `Reverted ${editingDay.date} to master pattern.`, 'success');
      setEditingDay(null);
      await fetchYearView();
      loadRoutes();
    } catch (err: any) {
      showToast(err.message || 'Failed to revert day.', 'error');
    } finally {
      setSavingDay(false);
    }
  };

  // Open 21-day master pattern editor
  const openMasterPatternEditor = () => {
    if (!yearData?.timetable) return;
    const tt = yearData.timetable;
    setMasterAnchorDate((tt.anchorDate || '').split('T')[0]);
    setMasterPrice(Number(tt.price) || 1157);
    setMasterBusType(tt.busType || 'Normal Service (58 Seats 3*2)');
    setMasterPattern(
      (tt.pattern || []).map((slot) => ({ out: slot.out || null, in: slot.in || null }))
    );
    setShowMasterModal(true);
  };

  const handleSaveMasterPattern = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!yearData?.timetable) return;
    setSavingMaster(true);
    try {
      await timetablesApi.updateMaster(token, yearData.timetable.id, {
        busNumber: yearData.timetable.busNumber,
        operatorId: yearData.timetable.operatorId,
        operatorName: yearData.timetable.operatorName,
        busType: masterBusType,
        price: Number(masterPrice),
        anchorDate: masterAnchorDate ? `${masterAnchorDate}T00:00:00Z` : yearData.timetable.anchorDate,
        pattern: masterPattern,
      });
      showToast(`Master 21-day rotation updated & future trips synced for ${yearData.timetable.busNumber}!`, 'success');
      setShowMasterModal(false);
      await fetchYearView();
      loadRoutes();
    } catch (err: any) {
      showToast(err.message || 'Failed to update master rotation.', 'error');
    } finally {
      setSavingMaster(false);
    }
  };

  const handleSyncRollingCalendar = async () => {
    setSyncing(true);
    try {
      const res = await timetablesApi.generateRollingTrips();
      showToast(res.message || 'Rolling 60-day trips synchronized!', 'success');
      await fetchYearView();
      loadRoutes();
    } catch (err: any) {
      showToast(err.message || 'Failed to synchronize trips.', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleExportYearCsv = () => {
    if (!yearData?.days) return;
    const headers = [
      'Date', 'Day', 'Cycle Day', 'Status',
      'Monaragala -> Colombo (OUT)', 'Colombo -> Monaragala (IN)',
      'Price (LKR)', 'Overridden', 'Note', 'Booked OUT Seats', 'Booked IN Seats',
    ];
    const rows = yearData.days.map((d) => [
      d.date,
      WEEKDAYS_FULL[d.dayOfWeek],
      `Day ${d.cycleDay}`,
      d.isOff ? 'OFF' : (d.out && d.in ? 'Full Turn' : 'Single Turn'),
      d.out || 'OFF',
      d.in || 'OFF',
      d.price,
      d.isOverridden ? 'YES' : 'NO',
      `"${(d.note || '').replace(/"/g, '""')}"`,
      d.bookedOutSeats,
      d.bookedInSeats,
    ]);
    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `timetable_${yearData.timetable.busNumber}_${selectedYear}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Security guard
  if (!isSuperAdmin) {
    return (
      <div className="p-10 rounded-3xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-center space-y-3">
        <Shield className="w-10 h-10 text-rose-600 mx-auto" />
        <h3 className="text-lg font-extrabold text-rose-900 dark:text-rose-200">
          Super Administrator Access Required
        </h3>
        <p className="text-sm text-rose-700 dark:text-rose-300">
          The Annual Bus Timetable Viewer & Editor is strictly restricted to Super Admin accounts.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* ─── Header & Control Bar ─── */}
      <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white rounded-3xl p-5 sm:p-6 shadow-xl border border-indigo-500/20">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30 text-[10px] font-black uppercase tracking-wider">
                <Shield className="w-3 h-3" /> Super Admin Exclusive
              </span>
              <span className="text-xs text-indigo-300 font-mono">365-Day Annual Planner</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2.5">
              <CalendarDays className="w-6 h-6 text-indigo-400" />
              <span>Yearly Bus Timetable Viewer & Editor</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Inspect every day of the year for any bus, customize specific dates (holidays, maintenance, extra turns), or edit the master 21-day rotation.
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openMasterPatternEditor}
              disabled={!yearData?.timetable}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-40"
            >
              <Edit3 className="w-3.5 h-3.5 text-amber-300" />
              <span>Edit 21-Day Pattern</span>
            </button>
            <button
              type="button"
              onClick={handleSyncRollingCalendar}
              disabled={syncing}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md transition cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing...' : 'Sync Next 60 Days'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportYearCsv}
              disabled={!yearData?.days?.length}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md transition cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export {selectedYear} CSV</span>
            </button>
          </div>
        </div>

        {/* Selector Toolbar */}
        <div className="mt-5 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* Bus Selector */}
            <div className="flex items-center gap-2 bg-white/10 px-3 py-1.5 rounded-xl border border-white/15">
              <Bus className="w-4 h-4 text-cyan-300" />
              <select
                value={selectedTimetableId}
                onChange={(e) => setSelectedTimetableId(e.target.value)}
                className="bg-transparent text-white text-xs sm:text-sm font-extrabold focus:outline-none cursor-pointer pr-2"
              >
                {timetables.map((t) => (
                  <option key={t.id} value={t.id} className="text-slate-900">
                    {t.busNumber} — {t.operatorName}
                  </option>
                ))}
              </select>
            </div>

            {/* Year Selector */}
            <div className="flex items-center gap-1 bg-white/10 px-2 py-1 rounded-xl border border-white/15">
              <button
                type="button"
                onClick={() => setSelectedYear((y) => Math.max(2024, y - 1))}
                className="p-1.5 rounded-lg hover:bg-white/15 transition cursor-pointer"
                title="Previous Year"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="bg-transparent text-white text-xs sm:text-sm font-black font-mono px-2 focus:outline-none cursor-pointer"
              >
                {[2025, 2026, 2027, 2028, 2029, 2030].map((yr) => (
                  <option key={yr} value={yr} className="text-slate-900">
                    {yr}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setSelectedYear((y) => Math.min(2035, y + 1))}
                className="p-1.5 rounded-lg hover:bg-white/15 transition cursor-pointer"
                title="Next Year"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* View Mode Toggle */}
          <div className="flex items-center gap-1 bg-black/30 p-1 rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => setViewMode('year')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                viewMode === 'year' ? 'bg-indigo-600 text-white shadow' : 'text-slate-300 hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>12-Month Year Grid</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                viewMode === 'month' ? 'bg-indigo-600 text-white shadow' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Month Detail View</span>
            </button>
          </div>
        </div>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`p-4 rounded-2xl flex items-center justify-between gap-3 border shadow-sm animate-fade-in ${
            toast.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800'
          }`}
        >
          <div className="flex items-center gap-2.5 text-sm font-bold">
            {toast.type === 'success' ? <CheckCircle2 className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
            <span>{toast.text}</span>
          </div>
          <button onClick={() => setToast(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ─── Annual Stats Summary ─── */}
      {yearData?.stats && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Running Days</span>
            <p className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1">
              {yearData.stats.operatingDays}
            </p>
            <span className="text-[11px] text-slate-500">of {yearData.stats.totalDays} days</span>
          </div>

          <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Full Turns (Both)</span>
            <p className="text-2xl font-black font-mono text-blue-600 dark:text-blue-400 mt-1">
              {yearData.stats.fullTurnDays}
            </p>
            <span className="text-[11px] text-slate-500">Out + Return days</span>
          </div>

          <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Single Turns</span>
            <p className="text-2xl font-black font-mono text-cyan-600 dark:text-cyan-400 mt-1">
              {yearData.stats.singleTurnDays}
            </p>
            <span className="text-[11px] text-slate-500">One-way days</span>
          </div>

          <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">OFF Days</span>
            <p className="text-2xl font-black font-mono text-slate-500 dark:text-slate-400 mt-1">
              {yearData.stats.offDays}
            </p>
            <span className="text-[11px] text-slate-500">Scheduled rest days</span>
          </div>

          <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-amber-200 dark:border-amber-800/50 shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">Custom Edits</span>
            <p className="text-2xl font-black font-mono text-amber-600 dark:text-amber-400 mt-1">
              {yearData.stats.overriddenDays}
            </p>
            <span className="text-[11px] text-slate-500">Single-day overrides</span>
          </div>

          <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-indigo-200 dark:border-indigo-800/50 shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">Total Year Trips</span>
            <p className="text-2xl font-black font-mono text-indigo-600 dark:text-indigo-400 mt-1">
              {yearData.stats.totalOutTrips + yearData.stats.totalInTrips}
            </p>
            <span className="text-[11px] text-slate-500">
              {yearData.stats.totalOutTrips} Out • {yearData.stats.totalInTrips} In
            </span>
          </div>
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-800 px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
            <span className="w-3 h-3 rounded bg-emerald-500 inline-block" /> Full Turn (Out & In)
          </span>
          <span className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
            <span className="w-3 h-3 rounded bg-sky-500 inline-block" /> Single Turn (1 Way)
          </span>
          <span className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
            <span className="w-3 h-3 rounded bg-slate-200 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 inline-block" /> OFF Day
          </span>
          <span className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
            <span className="w-3 h-3 rounded bg-amber-400 ring-2 ring-amber-500/40 inline-block" /> Custom Edited Day
          </span>
          <span className="flex items-center gap-1.5 font-semibold text-violet-700 dark:text-violet-300">
            <Lock className="w-3 h-3" /> Has Passenger Bookings
          </span>
        </div>
        <span className="text-[11px] text-slate-400 font-medium">
          Click any date to view times or edit schedule
        </span>
      </div>

      {/* ─── Main Calendar Area ─── */}
      {loading ? (
        <div className="p-12 text-center bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700">
          <RefreshCw className="w-8 h-8 text-indigo-600 animate-spin mx-auto mb-3" />
          <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
            Loading {selectedYear} timetable matrix...
          </p>
        </div>
      ) : !yearData ? (
        <div className="p-12 text-center bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 text-slate-500">
          No timetable data found. Add a timetable in Master Timetables first.
        </div>
      ) : viewMode === 'year' ? (
        /* ═══ 12-MONTH YEAR GRID ═══ */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {MONTH_NAMES.map((monthName, mIdx) => {
            const monthNum = mIdx + 1;
            const days = daysByMonth[monthNum] || [];
            const firstWeekday = days[0]?.dayOfWeek ?? 0;
            const runningCount = days.filter((d) => !d.isOff).length;
            const customCount = days.filter((d) => d.isOverridden).length;

            return (
              <div
                key={monthName}
                className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 p-4 shadow-2xs hover:shadow-md transition-shadow flex flex-col"
              >
                {/* Month Card Header */}
                <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-100 dark:border-slate-700/70">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMonth(monthNum);
                      setViewMode('month');
                    }}
                    className="text-sm font-black text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 transition flex items-center gap-1.5 cursor-pointer"
                    title={`Open full calendar for ${monthName} ${selectedYear}`}
                  >
                    <span>{monthName} {selectedYear}</span>
                    <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                  </button>
                  <div className="flex items-center gap-1.5 text-[10px] font-bold">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                      {runningCount} active
                    </span>
                    {customCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                        {customCount} edited
                      </span>
                    )}
                  </div>
                </div>

                {/* Weekday Headers */}
                <div className="grid grid-cols-7 gap-1 mb-1 text-center">
                  {WEEKDAYS_SHORT.map((wd) => (
                    <div key={wd} className="text-[10px] font-bold text-slate-400 py-0.5">
                      {wd}
                    </div>
                  ))}
                </div>

                {/* Day Grid */}
                <div className="grid grid-cols-7 gap-1">
                  {Array.from({ length: firstWeekday }).map((_, i) => (
                    <div key={`empty-${i}`} className="h-9" />
                  ))}
                  {days.map((d) => {
                    const isToday = d.date === todayStr;
                    let cellClasses =
                      'bg-slate-100 dark:bg-slate-900/60 text-slate-400 dark:text-slate-500 border-slate-200/70 dark:border-slate-700/60 hover:border-slate-400';

                    if (d.isOverridden && !d.isOff) {
                      cellClasses =
                        'bg-amber-100 dark:bg-amber-900/40 text-amber-950 dark:text-amber-200 border-amber-400 dark:border-amber-600 hover:bg-amber-200/80';
                    } else if (d.isOverridden && d.isOff) {
                      cellClasses =
                        'bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 border-amber-300 border-dashed dark:border-amber-700';
                    } else if (d.out && d.in) {
                      cellClasses =
                        'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700/70 hover:bg-emerald-100';
                    } else if (d.out || d.in) {
                      cellClasses =
                        'bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200 border-sky-300 dark:border-sky-700/70 hover:bg-sky-100';
                    }

                    const tooltip = [
                      `${d.date} (${WEEKDAYS_FULL[d.dayOfWeek]}) — Cycle Day ${d.cycleDay}`,
                      `Out: ${d.out || 'OFF'}`,
                      `In: ${d.in || 'OFF'}`,
                      d.isOverridden ? `Edited${d.note ? `: ${d.note}` : ''}` : null,
                      d.hasBookings ? `Bookings: ${d.bookedOutSeats} Out, ${d.bookedInSeats} In` : null,
                    ]
                      .filter(Boolean)
                      .join('\n');

                    return (
                      <button
                        key={d.date}
                        type="button"
                        onClick={() => openDayEditor(d)}
                        title={tooltip}
                        className={`relative h-9 rounded-lg border text-xs font-extrabold transition-all flex flex-col items-center justify-center cursor-pointer ${cellClasses} ${
                          isToday ? 'ring-2 ring-blue-600 ring-offset-1 dark:ring-offset-slate-800' : ''
                        }`}
                      >
                        <span className="leading-none">{d.dayOfMonth}</span>
                        <span className="text-[8px] font-mono leading-none mt-0.5 opacity-75">
                          {d.isOff ? 'OFF' : d.out && d.in ? 'O+I' : d.out ? 'OUT' : 'IN'}
                        </span>
                        {d.hasBookings && (
                          <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-violet-600" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* ═══ MONTH DETAIL CALENDAR VIEW ═══ */
        <div className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 p-4 sm:p-6 shadow-sm space-y-5">
          {/* Month Switcher Pills */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {SHORT_MONTHS.map((label, idx) => {
                const m = idx + 1;
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setSelectedMonth(m)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                      selectedMonth === m
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="text-sm font-black text-slate-800 dark:text-white">
              {MONTH_NAMES[selectedMonth - 1]} {selectedYear} — {yearData.timetable.busNumber}
            </div>
          </div>

          {/* Weekday Header */}
          <div className="hidden md:grid grid-cols-7 gap-2 text-center">
            {WEEKDAYS_FULL.map((wd) => (
              <div key={wd} className="text-xs font-extrabold uppercase tracking-wider text-slate-400 py-1">
                {wd}
              </div>
            ))}
          </div>

          {/* Large Month Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-7 gap-2">
            {Array.from({ length: (daysByMonth[selectedMonth]?.[0]?.dayOfWeek ?? 0) }).map((_, i) => (
              <div key={`m-empty-${i}`} className="hidden md:block min-h-[115px] rounded-2xl bg-slate-50/40 dark:bg-slate-900/20" />
            ))}
            {(daysByMonth[selectedMonth] || []).map((d) => {
              const isToday = d.date === todayStr;
              let cardClasses =
                'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700 hover:border-indigo-400';
              if (d.isOverridden) {
                cardClasses =
                  'bg-amber-50/80 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700 hover:border-amber-500';
              } else if (d.out && d.in) {
                cardClasses =
                  'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/60 hover:border-emerald-400';
              } else if (d.out || d.in) {
                cardClasses =
                  'bg-sky-50/50 dark:bg-sky-950/20 border-sky-200 dark:border-sky-800/60 hover:border-sky-400';
              }

              return (
                <button
                  key={d.date}
                  type="button"
                  onClick={() => openDayEditor(d)}
                  className={`min-h-[115px] p-2.5 rounded-2xl border text-left transition-all flex flex-col justify-between cursor-pointer group ${cardClasses} ${
                    isToday ? 'ring-2 ring-blue-600' : ''
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-black text-slate-900 dark:text-white">{d.dayOfMonth}</span>
                      <span className="md:hidden text-[10px] font-bold text-slate-400">{WEEKDAYS_FULL[d.dayOfWeek]}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold">
                        D{d.cycleDay}
                      </span>
                      {d.isOverridden && (
                        <span className="text-[9px] font-black px-1 py-0.5 rounded bg-amber-400/30 text-amber-800 dark:text-amber-300">
                          EDITED
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1 my-1.5 w-full">
                    {d.isOff ? (
                      <div className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider py-1">
                        OFF / Rest Day
                      </div>
                    ) : (
                      <>
                        <div className="text-[11px] flex items-center justify-between">
                          <span className="text-slate-500 font-semibold">Out:</span>
                          <span className={`font-mono font-bold ${d.out ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-400'}`}>
                            {d.out || '—'}
                          </span>
                        </div>
                        <div className="text-[11px] flex items-center justify-between">
                          <span className="text-slate-500 font-semibold">In:</span>
                          <span className={`font-mono font-bold ${d.in ? 'text-blue-700 dark:text-blue-300' : 'text-slate-400'}`}>
                            {d.in || '—'}
                          </span>
                        </div>
                      </>
                    )}
                    {d.note && (
                      <p className="text-[10px] text-amber-700 dark:text-amber-300 font-semibold truncate" title={d.note}>
                        📌 {d.note}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between w-full pt-1 border-t border-slate-200/50 dark:border-slate-700/50 text-[10px]">
                    <span className="font-mono text-slate-500">LKR {d.price}</span>
                    {d.hasBookings ? (
                      <span className="inline-flex items-center gap-0.5 font-bold text-violet-700 dark:text-violet-300">
                        <Lock className="w-2.5 h-2.5" /> {d.bookedOutSeats + d.bookedInSeats}
                      </span>
                    ) : (
                      <span className="text-indigo-600 dark:text-indigo-400 font-bold opacity-0 group-hover:opacity-100 transition-opacity">
                        Edit ✏️
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ═══ SINGLE-DAY OVERRIDE MODAL ═══ */}
      {editingDay && yearData && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-pop-in">
            <div className="p-5 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2 text-[11px] font-bold text-indigo-300">
                  <span>{yearData.timetable.busNumber}</span>
                  <span>•</span>
                  <span>21-Day Cycle: Day {editingDay.cycleDay}</span>
                </div>
                <h3 className="text-lg font-black mt-0.5">
                  {editingDay.date} ({WEEKDAYS_FULL[editingDay.dayOfWeek]})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingDay(null)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveDayOverride} className="p-5 sm:p-6 space-y-4">
              {/* Master Baseline Banner */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-slate-500 dark:text-slate-400">21-Day Master Default: </span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                    Out: {editingDay.masterOut || 'OFF'} | In: {editingDay.masterIn || 'OFF'}
                  </span>
                </div>
                {editingDay.isOverridden && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-black text-[10px]">
                    CUSTOM OVERRIDE ACTIVE
                  </span>
                )}
              </div>

              {/* Active Bookings Warning */}
              {editingDay.hasBookings && (
                <div className="p-3 rounded-2xl bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800 text-xs text-violet-900 dark:text-violet-200 flex items-start gap-2">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5 text-violet-600" />
                  <div>
                    <span className="font-bold">Active Passenger Bookings Detected:</span>{' '}
                    {editingDay.bookedOutSeats} OUT seats & {editingDay.bookedInSeats} IN seats booked. Trips with active bookings cannot be deleted by marking OFF.
                  </div>
                </div>
              )}

              {/* Mark Full Day OFF toggle */}
              <label className="flex items-center justify-between p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                <div>
                  <div className="text-sm font-bold text-slate-800 dark:text-white">Mark Entire Day OFF (No Trips)</div>
                  <div className="text-[11px] text-slate-500">Cancels both directions on this date only (does not affect 21-day cycle)</div>
                </div>
                <input
                  type="checkbox"
                  checked={dayIsOff}
                  onChange={(e) => setDayIsOff(e.target.checked)}
                  className="w-5 h-5 accent-rose-600 rounded cursor-pointer"
                />
              </label>

              {!dayIsOff && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Out: Monaragala ➔ Colombo
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 10.20 AM (blank = OFF)"
                      value={dayOutTime}
                      onChange={(e) => setDayOutTime(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-mono focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      In: Colombo ➔ Monaragala
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 09.30 PM (blank = OFF)"
                      value={dayInTime}
                      onChange={(e) => setDayInTime(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-mono focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Ticket Price (LKR)
                  </label>
                  <input
                    type="number"
                    min={100}
                    value={dayPrice}
                    onChange={(e) => setDayPrice(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-mono focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Super Admin Note (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Poya Day / Special Turn"
                    value={dayNote}
                    onChange={(e) => setDayNote(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                {editingDay.isOverridden ? (
                  <button
                    type="button"
                    onClick={handleRevertDayOverride}
                    disabled={savingDay}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Revert to Master</span>
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingDay(null)}
                    className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingDay}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingDay ? 'Saving...' : 'Save & Sync Date'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ═══ 21-DAY MASTER PATTERN EDITOR MODAL ═══ */}
      {showMasterModal && yearData && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-4xl w-full border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[90vh] overflow-hidden animate-pop-in">
            <div className="p-5 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between shrink-0">
              <div>
                <div className="flex items-center gap-2 text-xs text-amber-300 font-bold">
                  <Sparkles className="w-3.5 h-3.5" /> Master Rotation Configuration
                </div>
                <h3 className="text-lg font-black mt-0.5">
                  Edit 21-Day Pattern — {yearData.timetable.busNumber}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowMasterModal(false)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMasterPattern} className="p-5 sm:p-6 space-y-5 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Anchor Date (Day 1 Start)
                  </label>
                  <input
                    type="date"
                    required
                    value={masterAnchorDate}
                    onChange={(e) => setMasterAnchorDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Base Price (LKR)
                  </label>
                  <input
                    type="number"
                    required
                    value={masterPrice}
                    onChange={(e) => setMasterPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Bus Type
                  </label>
                  <input
                    type="text"
                    required
                    value={masterBusType}
                    onChange={(e) => setMasterBusType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm"
                  />
                </div>
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                <h4 className="text-sm font-bold text-slate-800 dark:text-white mb-3 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-indigo-500" /> 21-Day Cycle Slots (Leave blank for OFF)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {masterPattern.map((slot, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2"
                    >
                      <div className="text-[11px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                        Day {idx + 1}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] text-slate-500 block mb-0.5">Out (Mon→Col)</label>
                          <input
                            type="text"
                            placeholder="OFF"
                            value={slot.out || ''}
                            onChange={(e) => {
                              const next = [...masterPattern];
                              next[idx] = { ...next[idx], out: e.target.value.trim() || null };
                              setMasterPattern(next);
                            }}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-500 block mb-0.5">In (Col→Mon)</label>
                          <input
                            type="text"
                            placeholder="OFF"
                            value={slot.in || ''}
                            onChange={(e) => {
                              const next = [...masterPattern];
                              next[idx] = { ...next[idx], in: e.target.value.trim() || null };
                              setMasterPattern(next);
                            }}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-mono"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowMasterModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMaster}
                  className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  <span>{savingMaster ? 'Updating Year...' : 'Save Master Pattern & Sync Trips'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
