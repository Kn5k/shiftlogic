export type Facility = { id: number; name: string; createdAt?: string }
export type Staff = { id: string; name: string; certifications: string[]; maxHoursPerWeek: number; minRestHours: number; unavailableDates: string[] }
export type Shift = { id: string; date: string; startTime: string; endTime: string; requiredCertification: string; minStaffRequired: number }
export type Assignment = { shiftId: string; staffId: string }
export type Unfilled = { shiftId: string; needed: number; assigned: number; reasons: string[] }
export type Schedule = { scheduleId: number; facilityId: number; startDate: string; endDate: string; createdAt?: string; assignments: Assignment[]; unfilled: Unfilled[] }

const base = () => {
  if (typeof window !== 'undefined') return '/shiftlogic-api'
  return (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5000').replace(/\/$/, '')
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${base()}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(init?.headers || {}),
      },
    })
  } catch (err) {
    throw new Error('Unable to connect to ShiftLogic backend. Please make sure the Flask server is running on http://127.0.0.1:5000')
  }

  const body = await response.json().catch(() => null)
  if (!response.ok) {
    const message =
      body?.error ||
      (response.status === 404
        ? 'The requested facility or resource was not found.'
        : response.status === 409
        ? 'This record already exists.'
        : response.status === 422
        ? 'The schedule could not be generated. Please ensure you have sufficient staff and shifts.'
        : response.status >= 500
        ? 'The scheduling server encountered an error.'
        : 'Please check the information and try again.')
    throw new Error(message)
  }
  return body as T
}

export const api = {
  health: () => request<{ status: string; app?: string }>('/health'),
  listFacilities: () => request<Facility[]>('/facilities'),
  createFacility: (name: string) => request<Facility>('/facilities', { method: 'POST', body: JSON.stringify({ name }) }),
  getFacility: (id: number) => request<Facility>(`/facilities/${id}`),
  deleteFacility: (id: number) => request<{ message: string; id: number }>(`/facilities/${id}`, { method: 'DELETE' }),
  seedDemo: (facilityId: number) => request<{ message: string; facilityId: number; startDate: string; endDate: string }>(`/facilities/${facilityId}/seed-demo`, { method: 'POST' }),
  staff: (facilityId: number) => request<Staff[]>(`/staff?facilityId=${facilityId}`),
  createStaff: (facilityId: number, staff: Omit<Staff, never>) => request<Staff>('/staff', { method: 'POST', body: JSON.stringify({ facilityId, ...staff }) }),
  shifts: (facilityId: number, startDate?: string, endDate?: string) =>
    request<Shift[]>(`/shifts?facilityId=${facilityId}${startDate ? `&startDate=${startDate}` : ''}${endDate ? `&endDate=${endDate}` : ''}`),
  createShift: (facilityId: number, shift: Shift) => request<Shift>('/shifts', { method: 'POST', body: JSON.stringify({ facilityId, ...shift }) }),
  generate: (facilityId: number, startDate: string, endDate: string) =>
    request<Schedule>('/schedule/generate', { method: 'POST', body: JSON.stringify({ facilityId, startDate, endDate }) }),
}

/**
 * Robust CSV parser that handles quotes, commas, and trims
 */
export function parseCsv(text: string): Array<{ row: number; [key: string]: any }> {
  const lines = text.split(/\r?\n/).filter(line => line.trim().length > 0)
  if (!lines.length) return []

  const parseLine = (line: string): string[] => {
    const result: string[] = []
    let current = ''
    let inQuotes = false

    for (let i = 0; i < line.length; i++) {
      const char = line[i]
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"'
          i++
        } else {
          inQuotes = !inQuotes
        }
      } else if (char === ',' && !inQuotes) {
        result.push(current.trim())
        current = ''
      } else {
        current += char
      }
    }
    result.push(current.trim())
    return result
  }

  const headers = parseLine(lines[0]).map(h => h.toLowerCase().replace(/[\s_-]+/g, '_'))

  return lines.slice(1).map((line, index) => {
    const values = parseLine(line)
    const rowObj: Record<string, string> = {}
    headers.forEach((h, i) => {
      rowObj[h] = values[i] ?? ''
    })
    return { row: index + 2, ...rowObj }
  })
}

export function csvDownload(filename: string, rows: Record<string, string>[]) {
  if (!rows.length) return
  const headers = Object.keys(rows[0])
  const csv = [
    headers.join(','),
    ...rows.map(row => headers.map(key => `"${String(row[key] ?? '').replace(/"/g, '""')}"`).join(',')),
  ].join('\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function datePlus(date: string, amount: number) {
  const d = new Date(`${date}T12:00:00`)
  d.setDate(d.getDate() + amount)
  return d.toISOString().slice(0, 10)
}

export function formatDay(date: string) {
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}
