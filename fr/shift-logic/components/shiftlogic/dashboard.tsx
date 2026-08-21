'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  Building2,
  CalendarDays,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  HelpCircle,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Users,
  WandSparkles,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import {
  api,
  csvDownload,
  datePlus,
  formatDay,
  type Facility,
  type Schedule,
  type Shift,
  type Staff,
} from '@/lib/shiftlogic-api'
import { autoMapCsvHeaders, parseRawCsv, type MappingResult } from '@/lib/csv-import'
import CsvMappingModal from './csv-mapping-modal'

type View = 'home' | 'schedule' | 'people' | 'shifts'
const initialStart = '2026-08-10'
const initialEnd = '2026-08-16'

function LoadingState({ label, startedAt }: { label: string; startedAt: number }) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const t = window.setInterval(() => setElapsed((Date.now() - startedAt) / 1000), 100)
    return () => window.clearInterval(t)
  }, [startedAt])
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm shadow-sm">
      <LoaderCircle className="size-4 animate-spin text-primary" />
      <span className="font-medium">{label}</span>
      <span className="font-mono text-xs text-muted-foreground">({elapsed.toFixed(1)}s)</span>
    </div>
  )
}

function Sidebar({
  view,
  setView,
  backendOnline,
  checkBackend,
}: {
  view: View
  setView: (v: View) => void
  backendOnline: boolean | null
  checkBackend: () => void
}) {
  return (
    <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-border bg-card/50 backdrop-blur-md p-5 md:flex md:flex-col md:justify-between">
      <div>
        <div className="flex items-center gap-2.5 text-base font-semibold tracking-tight">
          <span className="grid size-7 place-items-center rounded-lg bg-primary text-xs font-bold text-primary-foreground shadow-sm">
            S
          </span>
          <span>ShiftLogic</span>
          <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary uppercase">v2.0</span>
        </div>

        <div className="mt-6 flex items-center justify-between rounded-lg border border-border bg-background/50 px-3 py-2 text-xs">
          <div className="flex items-center gap-2">
            <span
              className={`size-2 rounded-full ${
                backendOnline === true
                  ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]'
                  : backendOnline === false
                  ? 'bg-rose-500'
                  : 'bg-amber-500 animate-pulse'
              }`}
            />
            <span className="font-medium">
              {backendOnline === true
                ? 'Backend: Online'
                : backendOnline === false
                ? 'Backend: Offline'
                : 'Connecting...'}
            </span>
          </div>
          <button
            onClick={checkBackend}
            title="Refresh backend status"
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            <RefreshCw className="size-3.5" />
          </button>
        </div>

        <nav className="mt-8 flex flex-col gap-1.5">
          {[
            { id: 'home' as View, label: 'Overview', icon: Building2 },
            { id: 'schedule' as View, label: 'Schedule Solver', icon: CalendarDays },
            { id: 'people' as View, label: 'Staff Roster', icon: Users },
            { id: 'shifts' as View, label: 'Shift Demands', icon: CalendarDays },
          ].map(item => {
            const Icon = item.icon
            const active = view === item.id
            return (
              <button
                key={item.id}
                onClick={() => setView(item.id)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-all ${
                  active
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                }`}
              >
                <Icon className="size-4" />
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>
      </div>

      <div className="rounded-xl border border-border bg-secondary/30 p-3 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">Local API Target</p>
        <p className="mt-1 font-mono text-[11px] truncate">http://127.0.0.1:5000</p>
      </div>
    </aside>
  )
}

function Stat({ label, value, subtext }: { label: string; value: string; subtext?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm transition-all hover:border-border/80">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight">{value}</p>
      {subtext && <p className="mt-1 text-[11px] text-muted-foreground">{subtext}</p>}
    </div>
  )
}

function Empty({
  title,
  children,
  action,
}: {
  title: string
  children: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/30 p-10 text-center">
      <div className="grid size-10 place-items-center rounded-full bg-secondary text-muted-foreground mb-3">
        <Sparkles className="size-5" />
      </div>
      <p className="text-base font-semibold">{title}</p>
      <p className="mt-1.5 max-w-sm text-xs leading-5 text-muted-foreground">{children}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

function ScheduleList({
  schedule,
  shifts,
  staff,
}: {
  schedule: Schedule | null
  shifts: Shift[]
  staff: Staff[]
}) {
  if (!schedule) {
    return <Empty title="No schedule generated yet">Select a schedule period and click &quot;Generate Schedule&quot; to run the constraint solver.</Empty>
  }

  const rangeShifts = shifts
    .filter(s => s.date >= schedule.startDate && s.date <= schedule.endDate)
    .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`))

  const totalRequired = rangeShifts.reduce((acc, s) => acc + s.minStaffRequired, 0)
  const totalAssigned = schedule.assignments.length
  const unfilledCount = schedule.unfilled.reduce((acc, u) => acc + (u.needed - u.assigned), 0)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-sm">
        <div>
          <p className="text-xs font-medium text-muted-foreground">Generated Period</p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight">
            {formatDay(schedule.startDate)} — {formatDay(schedule.endDate)}
          </h2>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="rounded-md bg-secondary px-2.5 py-1 font-medium">
            Coverage: {totalAssigned}/{totalRequired} ({totalRequired ? Math.round((totalAssigned / totalRequired) * 100) : 0}%)
          </span>
          {unfilledCount > 0 ? (
            <span className="rounded-md bg-rose-500/10 text-rose-500 border border-rose-500/20 px-2.5 py-1 font-medium">
              {unfilledCount} Unfilled Slots
            </span>
          ) : (
            <span className="rounded-md bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 px-2.5 py-1 font-medium">
              100% Fully Staffed
            </span>
          )}
        </div>
      </div>

      <div className="grid gap-3">
        {rangeShifts.map(shift => {
          const assigned = schedule.assignments.filter(a => a.shiftId === shift.id)
          const unfilled = schedule.unfilled.find(u => u.shiftId === shift.id)
          const isUnfilled = unfilled && unfilled.assigned < unfilled.needed

          return (
            <div
              key={shift.id}
              className={`rounded-xl border bg-card p-4 transition-all shadow-sm ${
                isUnfilled ? 'border-rose-500/40 bg-rose-500/[0.02]' : 'border-border'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold">{formatDay(shift.date)}</span>
                    <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                      {shift.id}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-medium">
                    {shift.startTime} – {shift.endTime} · Required Cert:{' '}
                    <span className="font-semibold text-primary">{shift.requiredCertification}</span> · Min Staff:{' '}
                    {shift.minStaffRequired}
                  </p>
                </div>

                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    isUnfilled
                      ? 'bg-rose-500/10 text-rose-500 border border-rose-500/30'
                      : 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/30'
                  }`}
                >
                  {isUnfilled ? `UNFILLED (${assigned.length}/${shift.minStaffRequired})` : `FILLED (${assigned.length}/${shift.minStaffRequired})`}
                </span>
              </div>

              <div className="mt-3 border-t border-border/50 pt-3">
                <p className="text-xs font-medium text-muted-foreground mb-1.5">Assigned Clinicians:</p>
                {assigned.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {assigned.map(a => {
                      const staffMember = staff.find(s => s.id === a.staffId)
                      return (
                        <div
                          key={a.staffId}
                          className="flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1 text-xs"
                        >
                          <CheckCircle2 className="size-3.5 text-emerald-500" />
                          <span className="font-medium">{staffMember?.name || a.staffId}</span>
                          <span className="font-mono text-[10px] text-muted-foreground">({a.staffId})</span>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <p className="text-xs italic text-rose-500">No staff assigned</p>
                )}

                {unfilled && (
                  <div className="mt-2.5 rounded-lg border border-rose-500/20 bg-rose-500/10 p-2.5 text-xs text-rose-600 dark:text-rose-400">
                    <p className="font-semibold">Constraint Reason:</p>
                    <ul className="mt-1 list-disc list-inside space-y-0.5">
                      {unfilled.reasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function ShiftLogicDashboard() {
  const [view, setView] = useState<View>('home')
  const [facilities, setFacilities] = useState<Facility[]>([])
  const [facility, setFacility] = useState<Facility | null>(null)
  const [staff, setStaff] = useState<Staff[]>([])
  const [shifts, setShifts] = useState<Shift[]>([])
  const [schedule, setSchedule] = useState<Schedule | null>(null)
  const [facilityName, setFacilityName] = useState('Willow Creek Care')
  const [startDate, setStartDate] = useState(initialStart)
  const [endDate, setEndDate] = useState(initialEnd)
  const [loading, setLoading] = useState('')
  const [startedAt, setStartedAt] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null)
  const [modal, setModal] = useState<'staff' | 'shift' | 'new-facility' | null>(null)

  const [staffForm, setStaffForm] = useState({
    id: '',
    name: '',
    certifications: 'RN',
    maxHoursPerWeek: '40',
    minRestHours: '10',
    unavailableDates: '',
  })

  const [shiftForm, setShiftForm] = useState({
    id: '',
    date: initialStart,
    startTime: '07:00',
    endTime: '15:00',
    requiredCertification: 'RN',
    minStaffRequired: '1',
  })

  const run = async <T,>(label: string, fn: () => Promise<T>): Promise<T | undefined> => {
    setLoading(label)
    setStartedAt(Date.now())
    setError('')
    try {
      const result = await fn()
      return result
    } catch (e) {
      setError(e instanceof Error ? e.message : 'An unexpected error occurred.')
      return undefined
    } finally {
      setLoading('')
    }
  }

  const checkBackend = async () => {
    try {
      await api.health()
      setBackendOnline(true)
      return true
    } catch {
      setBackendOnline(false)
      return false
    }
  }

  const loadFacilities = async () => {
    try {
      const list = await api.listFacilities()
      setFacilities(list)
      setBackendOnline(true)
      return list
    } catch {
      setBackendOnline(false)
      return []
    }
  }

  const refreshFacilityData = async (id: number) => {
    const [p, s] = await Promise.all([api.staff(id), api.shifts(id)])
    setStaff(p)
    setShifts(s)
  }

  const selectFacility = async (fac: Facility) => {
    setFacility(fac)
    setSchedule(null)
    window.localStorage.setItem('shiftlogic-facility-id', String(fac.id))
    await run('Loading facility data', () => refreshFacilityData(fac.id))
  }

  useEffect(() => {
    const init = async () => {
      const isOnline = await checkBackend()
      if (!isOnline) return

      const facList = await loadFacilities()
      const stored = window.localStorage.getItem('shiftlogic-facility-id')
      if (stored && facList.length > 0) {
        const match = facList.find(f => f.id === Number(stored))
        if (match) {
          await selectFacility(match)
        } else {
          await selectFacility(facList[0])
        }
      } else if (facList.length > 0) {
        await selectFacility(facList[0])
      }
    }
    init()
  }, [])

  const createFacility = async (e: React.FormEvent) => {
    e.preventDefault()
    const f = await run('Creating facility', () => api.createFacility(facilityName))
    if (f) {
      const updated = await loadFacilities()
      setFacilities(updated)
      await selectFacility(f)
      setModal(null)
      setNotice(`Facility "${f.name}" created successfully.`)
    }
  }

  const deleteCurrentFacility = async () => {
    if (!facility) return
    if (!confirm(`Are you sure you want to delete "${facility.name}" and all its records?`)) return
    await run('Deleting facility', () => api.deleteFacility(facility.id))
    window.localStorage.removeItem('shiftlogic-facility-id')
    setFacility(null)
    setStaff([])
    setShifts([])
    setSchedule(null)
    const updated = await loadFacilities()
    setFacilities(updated)
    if (updated.length > 0) {
      await selectFacility(updated[0])
    }
    setNotice('Facility deleted.')
  }

  const loadDemoData = async () => {
    let targetFacility = facility
    if (!targetFacility) {
      targetFacility = await run('Creating demo facility', () => api.createFacility('Willow Creek Care'))
      if (!targetFacility) return
      setFacility(targetFacility)
      window.localStorage.setItem('shiftlogic-facility-id', String(targetFacility.id))
      await loadFacilities()
    }

    const seeded = await run('Seeding demo staff & shifts', () => api.seedDemo(targetFacility.id))
    if (seeded) {
      await refreshFacilityData(targetFacility.id)
      setStartDate('2026-08-10')
      setEndDate('2026-08-16')
      const gen = await run('Solving schedule', () => api.generate(targetFacility.id, '2026-08-10', '2026-08-16'))
      if (gen) {
        setSchedule(gen)
        setView('schedule')
        setNotice('Demo dataset loaded: 11 staff, 21 shifts, and generated schedule!')
      }
    }
  }

  const submitStaff = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!facility) return
    const certs = staffForm.certifications
      .split(/[,;|]/)
      .map(x => x.trim().toUpperCase())
      .filter(Boolean)
    const unavail = staffForm.unavailableDates
      .split(/[,;|]/)
      .map(x => x.trim())
      .filter(Boolean)

    const result = await run('Adding staff member', () =>
      api.createStaff(facility.id, {
        id: staffForm.id,
        name: staffForm.name,
        certifications: certs,
        maxHoursPerWeek: Number(staffForm.maxHoursPerWeek),
        minRestHours: Number(staffForm.minRestHours),
        unavailableDates: unavail,
      })
    )
    if (result) {
      setModal(null)
      setStaffForm({ id: '', name: '', certifications: 'RN', maxHoursPerWeek: '40', minRestHours: '10', unavailableDates: '' })
      await refreshFacilityData(facility.id)
      setNotice(`Added staff member ${result.name}.`)
    }
  }

  const submitShift = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!facility) return
    const result = await run('Adding shift demand', () =>
      api.createShift(facility.id, {
        id: shiftForm.id,
        date: shiftForm.date,
        startTime: shiftForm.startTime,
        endTime: shiftForm.endTime,
        requiredCertification: shiftForm.requiredCertification.trim().toUpperCase(),
        minStaffRequired: Number(shiftForm.minStaffRequired),
      })
    )
    if (result) {
      setModal(null)
      setShiftForm({
        id: '',
        date: startDate,
        startTime: '07:00',
        endTime: '15:00',
        requiredCertification: 'RN',
        minStaffRequired: '1',
      })
      await refreshFacilityData(facility.id)
      setNotice(`Added shift ${result.id}.`)
    }
  }

  const [csvMappingState, setCsvMappingState] = useState<{
    isOpen: boolean
    mappingResult: MappingResult | null
    fileName: string
  }>({
    isOpen: false,
    mappingResult: null,
    fileName: '',
  })

  const importCsv = async (e: React.ChangeEvent<HTMLInputElement>, type: 'staff' | 'shifts') => {
    const file = e.target.files?.[0]
    if (!file || !facility) return

    try {
      const text = await file.text()
      const { headers, rows } = parseRawCsv(text)
      if (headers.length === 0 || rows.length === 0) {
        setError('The uploaded CSV file contains no data rows.')
        return
      }

      const mappingResult = autoMapCsvHeaders(headers, rows, type)
      setCsvMappingState({
        isOpen: true,
        mappingResult,
        fileName: file.name,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse CSV file.')
    } finally {
      e.target.value = ''
    }
  }

  const handleConfirmCsvImport = async (records: any[]) => {
    if (!facility || !csvMappingState.mappingResult) return
    const type = csvMappingState.mappingResult.schemaType
    const failures: string[] = []
    let success = 0

    setLoading(`Importing ${records.length} ${type} records`)
    setStartedAt(Date.now())

    for (let i = 0; i < records.length; i++) {
      const record = records[i]
      try {
        if (type === 'staff') {
          await api.createStaff(facility.id, {
            id: String(record.id).trim(),
            name: String(record.name).trim(),
            certifications: record.certifications,
            maxHoursPerWeek: Number(record.maxHoursPerWeek),
            minRestHours: Number(record.minRestHours ?? 8),
            unavailableDates: record.unavailableDates ?? [],
          })
        } else {
          await api.createShift(facility.id, {
            id: String(record.id).trim(),
            date: String(record.date).trim(),
            startTime: String(record.startTime).trim(),
            endTime: String(record.endTime).trim(),
            requiredCertification: String(record.requiredCertification).trim().toUpperCase(),
            minStaffRequired: Number(record.minStaffRequired ?? 1),
          })
        }
        success++
      } catch (err) {
        failures.push(`Record "${record.id}": ${err instanceof Error ? err.message : 'Import failed'}`)
      }
    }

    setLoading('')
    await refreshFacilityData(facility.id)

    // Adjust schedule window to fit imported shifts automatically
    if (type === 'shifts' && records.length > 0) {
      const dates = records.map(r => r.date).filter(Boolean).sort()
      if (dates.length > 0) {
        const minDate = dates[0]
        const maxDate = dates[dates.length - 1]
        setStartDate(minDate)
        setEndDate(maxDate)
        setView('shifts') // switch to shifts view to immediately show them
      }
    }

    setNotice(
      `${success} of ${records.length} ${type} successfully imported${
        failures.length ? `. Errors: ${failures.slice(0, 3).join(' ')}` : '!'
      }`
    )
  }

  const generate = async () => {
    if (!facility) return
    const result = await run('Generating schedule', () => api.generate(facility.id, startDate, endDate))
    if (result) {
      setSchedule(result)
      setView('schedule')
    }
  }

  const downloadScheduleCsv = () => {
    if (!schedule) return
    const rangeShifts = shifts.filter(s => s.date >= schedule.startDate && s.date <= schedule.endDate)
    csvDownload(
      `shiftlogic-schedule-${schedule.startDate}-to-${schedule.endDate}.csv`,
      rangeShifts.map(s => {
        const a = schedule.assignments.filter(x => x.shiftId === s.id)
        const u = schedule.unfilled.find(x => x.shiftId === s.id)
        return {
          Date: s.date,
          'Shift ID': s.id,
          'Start Time': s.startTime,
          'End Time': s.endTime,
          'Required Certification': s.requiredCertification,
          'Staff ID': a.map(x => x.staffId).join(' | '),
          'Staff Name': a.map(x => staff.find(y => y.id === x.staffId)?.name || x.staffId).join(' | '),
          Status: u && u.assigned < u.needed ? 'UNFILLED' : 'FILLED',
          'Needed vs Assigned': `${u?.needed ?? s.minStaffRequired} / ${a.length}`,
          'Conflict Reasons': u?.reasons.join(' | ') || '',
        }
      })
    )
  }

  const downloadSampleStaffCsv = () => {
    const sample = [
      { id: 's1', name: 'Alex Morgan', certifications: 'RN', max_hours_per_week: '40', min_rest_hours: '10', unavailable_dates: '2026-08-15' },
      { id: 's2', name: 'Marc Pedromano', certifications: 'RN;ACLS', max_hours_per_week: '36', min_rest_hours: '12', unavailable_dates: '2026-08-13;2026-08-19' },
      { id: 's3', name: 'Priya Shah', certifications: 'LPN', max_hours_per_week: '40', min_rest_hours: '10', unavailable_dates: '2026-08-14' },
      { id: 's4', name: 'Jordan Lee', certifications: 'LPN;CNA', max_hours_per_week: '32', min_rest_hours: '10', unavailable_dates: '2026-08-16;2026-08-17' },
      { id: 's5', name: 'Maya Chen', certifications: 'CNA', max_hours_per_week: '40', min_rest_hours: '8', unavailable_dates: '2026-08-14;2026-08-20' },
    ]
    csvDownload('sample-staff.csv', sample)
  }

  const downloadSampleShiftsCsv = () => {
    const sample = [
      { id: '2026-08-10-day', date: '2026-08-10', start_time: '07:00', end_time: '15:00', required_certification: 'RN', min_staff_required: '2' },
      { id: '2026-08-10-eve', date: '2026-08-10', start_time: '15:00', end_time: '23:00', required_certification: 'CNA', min_staff_required: '2' },
      { id: '2026-08-10-night', date: '2026-08-10', start_time: '23:00', end_time: '07:00', required_certification: 'RN', min_staff_required: '1' },
      { id: '2026-08-11-day', date: '2026-08-11', start_time: '07:00', end_time: '15:00', required_certification: 'LPN', min_staff_required: '2' },
      { id: '2026-08-11-eve', date: '2026-08-11', start_time: '15:00', end_time: '23:00', required_certification: 'CNA', min_staff_required: '2' },
    ]
    csvDownload('sample-shifts.csv', sample)
  }

  const filteredStaff = useMemo(
    () => staff.filter(s => s.name.toLowerCase().includes(query.toLowerCase()) || s.id.toLowerCase().includes(query.toLowerCase())),
    [staff, query]
  )

  const filteredShifts = useMemo(
    () => shifts.filter(s => s.date >= startDate && s.date <= endDate),
    [shifts, startDate, endDate]
  )

  // Facility Setup View if no facilities exist
  if (!facility && facilities.length === 0) {
    return (
      <main className="grid min-h-screen place-items-center bg-background px-5 py-10">
        <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-8 shadow-xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="grid size-8 place-items-center rounded-lg bg-primary text-sm font-bold text-primary-foreground shadow-sm">
                S
              </span>
              <span className="font-semibold text-lg">ShiftLogic</span>
            </div>

            <div className="flex items-center gap-1.5 rounded-full border border-border bg-secondary/50 px-2.5 py-1 text-xs">
              <span
                className={`size-2 rounded-full ${
                  backendOnline ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]' : 'bg-rose-500'
                }`}
              />
              <span>{backendOnline ? 'Backend Connected' : 'Backend Offline'}</span>
            </div>
          </div>

          <h1 className="mt-6 text-2xl font-bold tracking-tight">ShiftLogic Operations</h1>
          <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
            Constraint-satisfaction shift scheduler and staffing optimizer. Connect to your Flask backend and get started.
          </p>

          {backendOnline === false && (
            <div className="mt-5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-600 dark:text-rose-400">
              <p className="font-semibold flex items-center gap-1.5">
                <WifiOff className="size-4" /> Cannot reach Flask backend on http://127.0.0.1:5000
              </p>
              <p className="mt-1.5 text-muted-foreground leading-relaxed">
                Run the backend server locally using <code className="rounded bg-secondary px-1 py-0.5 font-mono">npm run dev:backend</code> or <code className="rounded bg-secondary px-1 py-0.5 font-mono">python backend/backend/be/app.py</code>.
              </p>
              <button
                onClick={checkBackend}
                className="mt-3 flex items-center gap-1.5 rounded-lg bg-rose-500/20 px-3 py-1.5 font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-500/30 transition-colors"
              >
                <RefreshCw className="size-3.5" /> Retry Connection
              </button>
            </div>
          )}

          <div className="mt-7 flex flex-col gap-3">
            <button
              onClick={loadDemoData}
              disabled={!!loading || backendOnline === false}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-medium text-primary-foreground shadow-md transition-all hover:bg-primary/90 disabled:opacity-50"
            >
              {loading ? <LoaderCircle className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              <span>{loading || 'Quick Start with Demo Dataset (Recommended)'}</span>
            </button>

            <div className="relative my-2 flex items-center justify-center">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-border" />
              </div>
              <span className="relative bg-card px-3 text-xs text-muted-foreground">or create custom facility</span>
            </div>

            <form onSubmit={createFacility} className="flex flex-col gap-3">
              <input
                required
                value={facilityName}
                onChange={e => setFacilityName(e.target.value)}
                className="h-11 w-full rounded-xl border border-border bg-background px-3.5 text-sm outline-none focus:border-primary"
                placeholder="Enter facility name (e.g. Oak Ridge Care)"
              />
              <button
                type="submit"
                disabled={!!loading || backendOnline === false}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-secondary text-sm font-medium hover:bg-secondary/80 disabled:opacity-50 transition-colors"
              >
                <Plus className="size-4" />
                <span>Create Facility</span>
              </button>
            </form>
          </div>

          {error && <p className="mt-4 rounded-lg bg-rose-500/10 p-3 text-xs text-rose-600">{error}</p>}
        </div>
      </main>
    )
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Sidebar
        view={view}
        setView={setView}
        backendOnline={backendOnline}
        checkBackend={checkBackend}
      />

      <main className="min-h-screen md:pl-64">
        <div className="mx-auto max-w-7xl px-5 py-8 md:px-10">
          {/* Top Bar / Facility Bar */}
          <header className="flex flex-col gap-4 border-b border-border pb-6 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Building2 className="size-5 text-primary" />
                {facilities.length > 1 ? (
                  <select
                    value={facility?.id}
                    onChange={e => {
                      const match = facilities.find(f => f.id === Number(e.target.value))
                      if (match) selectFacility(match)
                    }}
                    className="rounded-lg border border-border bg-card px-3 py-1.5 text-base font-semibold outline-none focus:border-primary"
                  >
                    {facilities.map(f => (
                      <option key={f.id} value={f.id}>
                        {f.name} (ID: {f.id})
                      </option>
                    ))}
                  </select>
                ) : (
                  <h1 className="text-xl font-bold tracking-tight">{facility?.name || 'ShiftLogic Facility'}</h1>
                )}
                <button
                  onClick={() => setModal('new-facility')}
                  title="Create new facility"
                  className="flex items-center gap-1 rounded-md border border-border bg-secondary/50 px-2 py-1 text-xs hover:bg-secondary transition-colors"
                >
                  <Plus className="size-3" /> New
                </button>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Constraint-satisfaction shift scheduler connected to local Flask solver.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={loadDemoData}
                disabled={!!loading || !facility}
                className="flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs font-medium text-primary hover:bg-primary/20 transition-colors disabled:opacity-50"
              >
                <Sparkles className="size-3.5" /> Load Demo Data
              </button>

              <button
                onClick={deleteCurrentFacility}
                disabled={!!loading || !facility}
                title="Delete current facility"
                className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground hover:text-rose-500 hover:border-rose-500/30 transition-colors"
              >
                <Trash2 className="size-3.5" /> Delete Facility
              </button>
            </div>
          </header>

          {/* Feedback & Error Alerts */}
          {error && (
            <div role="alert" className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-600 dark:text-rose-400">
              <WifiOff className="size-4 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-semibold">Operation Error</p>
                <p className="mt-0.5">{error}</p>
              </div>
              <button onClick={() => setError('')}><X className="size-4" /></button>
            </div>
          )}

          {notice && (
            <div className="mt-5 flex items-center justify-between rounded-xl border border-border bg-card p-4 text-xs text-muted-foreground shadow-sm">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-4 text-emerald-500" />
                <span>{notice}</span>
              </div>
              <button onClick={() => setNotice('')}><X className="size-3.5" /></button>
            </div>
          )}

          {loading && (
            <div className="mt-5">
              <LoadingState label={loading} startedAt={startedAt} />
            </div>
          )}

          {/* Stats Bar */}
          <section className="mt-7 grid grid-cols-2 gap-3.5 sm:grid-cols-4">
            <Stat label="Staff Roster" value={String(staff.length)} subtext="Certified personnel" />
            <Stat label="Total Shifts" value={String(shifts.length)} subtext="Scheduled demands" />
            <Stat
              label="Assigned Slots"
              value={schedule ? String(schedule.assignments.length) : '—'}
              subtext={schedule ? `${schedule.startDate} to ${schedule.endDate}` : 'Pending generation'}
            />
            <Stat
              label="Unfilled Conflicts"
              value={schedule ? String(schedule.unfilled.length) : '—'}
              subtext={schedule && schedule.unfilled.length === 0 ? 'Optimal match' : 'Requires adjustment'}
            />
          </section>

          {/* Schedule Period & Quick Actions */}
          <section className="mt-7 rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Schedule Time Window</p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    value={startDate}
                    onChange={e => setStartDate(e.target.value)}
                    className="h-10 rounded-xl border border-border bg-background px-3 text-sm font-medium outline-none focus:border-primary"
                  />
                  <span className="text-muted-foreground font-bold">→</span>
                  <input
                    type="date"
                    value={endDate}
                    onChange={e => setEndDate(e.target.value)}
                    className="h-10 rounded-xl border border-border bg-background px-3 text-sm font-medium outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium hover:bg-secondary transition-colors">
                  <FileUp className="size-3.5" /> Import Staff CSV
                  <input type="file" accept=".csv" className="sr-only" onChange={e => importCsv(e, 'staff')} />
                </label>

                <label className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium hover:bg-secondary transition-colors">
                  <FileUp className="size-3.5" /> Import Shifts CSV
                  <input type="file" accept=".csv" className="sr-only" onChange={e => importCsv(e, 'shifts')} />
                </label>

                <button
                  onClick={generate}
                  disabled={!!loading || !staff.length || !shifts.length}
                  className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-md transition-all hover:bg-primary/90 disabled:opacity-40"
                >
                  <WandSparkles className="size-4" />
                  <span>Generate Schedule</span>
                </button>

                {schedule && (
                  <button
                    onClick={downloadScheduleCsv}
                    className="flex items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 py-2 text-xs font-medium hover:bg-secondary/80 transition-colors"
                  >
                    <Download className="size-3.5" /> Export Schedule CSV
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* View: Home / Overview */}
          {view === 'home' && (
            <div className="mt-7 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
              <section>
                {!staff.length ? (
                  <Empty
                    title="No staff members registered"
                    action={
                      <div className="flex flex-wrap gap-2 justify-center">
                        <button
                          onClick={() => setModal('staff')}
                          className="rounded-lg bg-primary px-3 py-1.5 text-xs text-primary-foreground font-medium"
                        >
                          Add Staff Member
                        </button>
                        <button
                          onClick={loadDemoData}
                          className="rounded-lg border border-border bg-secondary px-3 py-1.5 text-xs font-medium"
                        >
                          Load Demo Dataset
                        </button>
                      </div>
                    }
                  >
                    Add staff manually, import a CSV, or load the built-in demo dataset.
                  </Empty>
                ) : !shifts.length ? (
                  <Empty
                    title="No shifts defined"
                    action={
                      <button
                        onClick={() => setModal('shift')}
                        className="rounded-lg bg-primary px-3 py-1.5 text-xs text-primary-foreground font-medium"
                      >
                        Add First Shift
                      </button>
                    }
                  >
                    Add shifts manually or import a shifts CSV.
                  </Empty>
                ) : (
                  <ScheduleList schedule={schedule} shifts={shifts} staff={staff} />
                )}
              </section>

              <section className="flex flex-col gap-4">
                <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Quick Actions</p>
                  <div className="mt-3 flex flex-col gap-2">
                    <button
                      onClick={() => setModal('staff')}
                      className="flex items-center justify-between rounded-xl border border-border bg-background p-3 text-left text-sm font-medium hover:bg-secondary transition-colors"
                    >
                      <div className="flex items-center gap-2.5">
                        <Users className="size-4 text-primary" />
                        <span>Add Staff Member</span>
                      </div>
                      <Plus className="size-4 text-muted-foreground" />
                    </button>

                    <button
                      onClick={() => setModal('shift')}
                      className="flex items-center justify-between rounded-xl border border-border bg-background p-3 text-left text-sm font-medium hover:bg-secondary transition-colors"
                    >
                      <div className="flex items-center gap-2.5">
                        <CalendarDays className="size-4 text-primary" />
                        <span>Add Shift Demand</span>
                      </div>
                      <Plus className="size-4 text-muted-foreground" />
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">CSV Templates</p>
                  <p className="mt-1 text-xs text-muted-foreground">Download standardized CSV files ready to edit and re-upload.</p>
                  <div className="mt-3 flex flex-col gap-2">
                    <button
                      onClick={downloadSampleStaffCsv}
                      className="flex items-center gap-2 rounded-xl border border-border bg-background p-2.5 text-left text-xs font-medium hover:bg-secondary transition-colors"
                    >
                      <FileSpreadsheet className="size-4 text-emerald-500" />
                      <span>Download Sample Staff CSV</span>
                    </button>
                    <button
                      onClick={downloadSampleShiftsCsv}
                      className="flex items-center gap-2 rounded-xl border border-border bg-background p-2.5 text-left text-xs font-medium hover:bg-secondary transition-colors"
                    >
                      <FileSpreadsheet className="size-4 text-emerald-500" />
                      <span>Download Sample Shifts CSV</span>
                    </button>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* View: Schedule */}
          {view === 'schedule' && (
            <div className="mt-7">
              <ScheduleList schedule={schedule} shifts={shifts} staff={staff} />
            </div>
          )}

          {/* View: People / Staff */}
          {view === 'people' && (
            <div className="mt-7">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="relative flex-1 max-w-md">
                  <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    placeholder="Search staff by name or ID..."
                    className="h-10 w-full rounded-xl border border-border bg-card pl-10 pr-4 text-sm outline-none focus:border-primary"
                  />
                </div>
                <button
                  onClick={() => setModal('staff')}
                  className="flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground shadow-sm"
                >
                  <Plus className="size-3.5" /> Add Staff
                </button>
              </div>

              {!filteredStaff.length ? (
                <Empty title="No staff members found">Add staff manually or adjust your search filter.</Empty>
              ) : (
                <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border bg-secondary/30 text-xs font-semibold text-muted-foreground uppercase">
                      <tr>
                        <th className="p-3.5">ID</th>
                        <th className="p-3.5">Name</th>
                        <th className="p-3.5">Certifications</th>
                        <th className="p-3.5">Max Hrs/Wk</th>
                        <th className="p-3.5">Min Rest</th>
                        <th className="p-3.5">Unavailable Dates</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredStaff.map(person => (
                        <tr key={person.id} className="hover:bg-secondary/20 transition-colors">
                          <td className="p-3.5 font-mono text-xs text-muted-foreground">{person.id}</td>
                          <td className="p-3.5 font-medium">{person.name}</td>
                          <td className="p-3.5">
                            <div className="flex flex-wrap gap-1">
                              {person.certifications.map(c => (
                                <span
                                  key={c}
                                  className="rounded bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary"
                                >
                                  {c}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="p-3.5">{person.maxHoursPerWeek} hrs</td>
                          <td className="p-3.5">{person.minRestHours} hrs</td>
                          <td className="p-3.5 text-xs text-muted-foreground">
                            {person.unavailableDates.length > 0
                              ? person.unavailableDates.join(', ')
                              : 'None'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* View: Shifts */}
          {view === 'shifts' && (
            <div className="mt-7">
              <div className="flex items-center justify-between gap-3 mb-4">
                <p className="text-xs font-medium text-muted-foreground">
                  Showing {filteredShifts.length} shift requirements between {startDate} and {endDate}
                </p>
                <button
                  onClick={() => setModal('shift')}
                  className="flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground shadow-sm"
                >
                  <Plus className="size-3.5" /> Add Shift
                </button>
              </div>

              {!filteredShifts.length ? (
                <Empty title="No shifts defined in this date window">Adjust the schedule period or add new shift requirements.</Empty>
              ) : (
                <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border bg-secondary/30 text-xs font-semibold text-muted-foreground uppercase">
                      <tr>
                        <th className="p-3.5">Shift ID</th>
                        <th className="p-3.5">Date</th>
                        <th className="p-3.5">Timing</th>
                        <th className="p-3.5">Required Cert</th>
                        <th className="p-3.5">Min Required</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredShifts.map(sh => (
                        <tr key={sh.id} className="hover:bg-secondary/20 transition-colors">
                          <td className="p-3.5 font-mono text-xs text-muted-foreground">{sh.id}</td>
                          <td className="p-3.5 font-medium">{formatDay(sh.date)}</td>
                          <td className="p-3.5">
                            {sh.startTime} – {sh.endTime}
                          </td>
                          <td className="p-3.5">
                            <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                              {sh.requiredCertification}
                            </span>
                          </td>
                          <td className="p-3.5">{sh.minStaffRequired} staff</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Modals */}
      {modal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 backdrop-blur-sm px-5">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <h2 className="text-base font-semibold">
                {modal === 'staff' ? 'Add Staff Member' : modal === 'shift' ? 'Add Shift Demand' : 'Create New Facility'}
              </h2>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>

            {modal === 'new-facility' && (
              <form onSubmit={createFacility} className="mt-4 flex flex-col gap-3.5">
                <div>
                  <label className="text-xs font-medium text-muted-foreground">Facility Name</label>
                  <input
                    required
                    placeholder="e.g. Pinecrest Senior Living"
                    value={facilityName}
                    onChange={e => setFacilityName(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!!loading}
                  className="mt-2 flex h-10 w-full items-center justify-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-md hover:bg-primary/90"
                >
                  {loading ? <LoaderCircle className="size-4 animate-spin" /> : 'Create Facility'}
                </button>
              </form>
            )}

            {modal === 'staff' && (
              <form onSubmit={submitStaff} className="mt-4 flex flex-col gap-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Staff ID</label>
                    <input
                      required
                      placeholder="e.g. s12"
                      value={staffForm.id}
                      onChange={e => setStaffForm({ ...staffForm, id: e.target.value })}
                      className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Full Name</label>
                    <input
                      required
                      placeholder="e.g. Sarah Connor"
                      value={staffForm.name}
                      onChange={e => setStaffForm({ ...staffForm, name: e.target.value })}
                      className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-muted-foreground">Certifications (comma/semicolon separated)</label>
                  <input
                    required
                    placeholder="e.g. RN, ACLS, CNA"
                    value={staffForm.certifications}
                    onChange={e => setStaffForm({ ...staffForm, certifications: e.target.value })}
                    className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Max Hours/Week</label>
                    <input
                      type="number"
                      required
                      min="1"
                      value={staffForm.maxHoursPerWeek}
                      onChange={e => setStaffForm({ ...staffForm, maxHoursPerWeek: e.target.value })}
                      className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Min Rest Hours</label>
                    <input
                      type="number"
                      required
                      min="0"
                      value={staffForm.minRestHours}
                      onChange={e => setStaffForm({ ...staffForm, minRestHours: e.target.value })}
                      className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-muted-foreground">Unavailable Dates (YYYY-MM-DD, comma separated)</label>
                  <input
                    placeholder="e.g. 2026-08-14, 2026-08-15"
                    value={staffForm.unavailableDates}
                    onChange={e => setStaffForm({ ...staffForm, unavailableDates: e.target.value })}
                    className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!!loading}
                  className="mt-2 flex h-10 w-full items-center justify-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-md hover:bg-primary/90"
                >
                  {loading ? <LoaderCircle className="size-4 animate-spin" /> : 'Save Staff Member'}
                </button>
              </form>
            )}

            {modal === 'shift' && (
              <form onSubmit={submitShift} className="mt-4 flex flex-col gap-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Shift ID</label>
                    <input
                      required
                      placeholder="e.g. 2026-08-12-day"
                      value={shiftForm.id}
                      onChange={e => setShiftForm({ ...shiftForm, id: e.target.value })}
                      className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Date</label>
                    <input
                      type="date"
                      required
                      value={shiftForm.date}
                      onChange={e => setShiftForm({ ...shiftForm, date: e.target.value })}
                      className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Start Time</label>
                    <input
                      type="time"
                      required
                      value={shiftForm.startTime}
                      onChange={e => setShiftForm({ ...shiftForm, startTime: e.target.value })}
                      className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">End Time</label>
                    <input
                      type="time"
                      required
                      value={shiftForm.endTime}
                      onChange={e => setShiftForm({ ...shiftForm, endTime: e.target.value })}
                      className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Required Cert</label>
                    <input
                      required
                      placeholder="e.g. RN, CNA, LPN"
                      value={shiftForm.requiredCertification}
                      onChange={e => setShiftForm({ ...shiftForm, requiredCertification: e.target.value })}
                      className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Min Staff Needed</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={shiftForm.minStaffRequired}
                      onChange={e => setShiftForm({ ...shiftForm, minStaffRequired: e.target.value })}
                      className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={!!loading}
                  className="mt-2 flex h-10 w-full items-center justify-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-md hover:bg-primary/90"
                >
                  {loading ? <LoaderCircle className="size-4 animate-spin" /> : 'Save Shift'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Flexible CSV Import Mapping Review Modal */}
      <CsvMappingModal
        isOpen={csvMappingState.isOpen}
        onClose={() => setCsvMappingState({ isOpen: false, mappingResult: null, fileName: '' })}
        mappingResult={csvMappingState.mappingResult}
        fileName={csvMappingState.fileName}
        onConfirmImport={handleConfirmCsvImport}
      />
    </div>
  )
}
