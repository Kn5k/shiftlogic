/**
 * ShiftLogic Advanced Flexible CSV Parser & Auto-Mapper
 * 
 * Features:
 * - RFC 4180 compliant parsing (handles quotes, commas within quotes, newlines, escaped quotes)
 * - Auto-detects delimiters: ',', ';', '\t', '|'
 * - Flexible header normalization (ignores case, punctuation, spaces, dashes, underscores)
 * - Alias dictionary + Fuzzy Levenshtein + Token overlap matching
 * - Interactive mapping state and validation
 * - Robust value transformers (handles "RN;ACLS", "40 hrs", "7:00 AM", etc.)
 */

export interface FieldDefinition {
  key: string
  label: string
  required: boolean
  description: string
  aliases: string[]
  defaultValue?: any
  transform?: (value: any) => any
}

export type SchemaType = 'staff' | 'shifts'

export const STAFF_FIELDS: FieldDefinition[] = [
  {
    key: 'id',
    label: 'Staff ID',
    required: true,
    description: 'Unique identifier for staff member (e.g. s1, EMP-101)',
    aliases: [
      'id', 'staffid', 'stefid', 'stafid', 'employeeid', 'workerid', 'empid', 'staffno',
      'employeeno', 'workerno', 'clinicianid', 'memberid', 'userid', 'badge', 'badgenumber',
      'staffcode', 'empcode', 'code', 'personnelid', 'staffidentifier', 'workeridentifier'
    ],
    transform: (v: any) => String(v ?? '').trim()
  },
  {
    key: 'name',
    label: 'Full Name',
    required: true,
    description: 'Full name of clinician or worker',
    aliases: [
      'name', 'fullname', 'employeename', 'staffname', 'workername', 'clinicianname',
      'worker', 'employee', 'clinician', 'staff', 'member', 'person', 'personnel',
      'staffmember', 'personname', 'firstandlastname', 'displayname'
    ],
    transform: (v: any) => String(v ?? '').trim()
  },
  {
    key: 'certifications',
    label: 'Certifications / Skills',
    required: true,
    description: 'List of certifications (e.g. RN, CNA, LPN, ACLS)',
    aliases: [
      'certifications', 'certification', 'certs', 'cert', 'skills', 'skill', 'credentials',
      'credential', 'qualifications', 'qualification', 'licenses', 'license', 'roles',
      'role', 'specialties', 'specialty', 'certslist', 'certlist', 'skillset'
    ],
    transform: (v: any): string[] => {
      if (Array.isArray(v)) return v.map(x => String(x).trim().toUpperCase()).filter(Boolean)
      const str = String(v ?? '').trim()
      if (!str) return []
      // Split on semicolon, comma, pipe, or slash
      return str
        .split(/[,;|/\n]+/)
        .map(x => x.trim().toUpperCase())
        .filter(Boolean)
    }
  },
  {
    key: 'maxHoursPerWeek',
    label: 'Max Hours / Week',
    required: true,
    description: 'Weekly hour limit (e.g. 40, 36)',
    aliases: [
      'maxhoursperweek', 'maxhours', 'weeklyhours', 'hoursperweek', 'maxweeklyhours',
      'weeklymax', 'maxhr', 'maxhrs', 'weeklylimit', 'hourlimit', 'maxhoursweek',
      'hourslimit', 'maxweekly', 'capacity', 'targethours', 'maxworkhours', 'maxweekhours'
    ],
    transform: (v: any): number => {
      if (typeof v === 'number' && !isNaN(v)) return v
      const match = String(v ?? '').match(/[\d.]+/)
      const parsed = match ? parseFloat(match[0]) : NaN
      return isNaN(parsed) || parsed <= 0 ? 40 : parsed
    }
  },
  {
    key: 'minRestHours',
    label: 'Min Rest Hours',
    required: false,
    defaultValue: 8,
    description: 'Minimum rest gap between consecutive shifts (default: 8)',
    aliases: [
      'minresthours', 'resthours', 'minimumrest', 'minrest', 'rest', 'minbreak',
      'breakhours', 'restperiod', 'minimumresthours', 'minresthrs', 'resthrs',
      'minresttime', 'requiredrest', 'resttime', 'gap'
    ],
    transform: (v: any): number => {
      if (v === '' || v === null || v === undefined) return 8
      if (typeof v === 'number' && !isNaN(v)) return v
      const match = String(v).match(/[\d.]+/)
      const parsed = match ? parseFloat(match[0]) : NaN
      return isNaN(parsed) || parsed < 0 ? 8 : parsed
    }
  },
  {
    key: 'unavailableDates',
    label: 'Unavailable Dates',
    required: false,
    defaultValue: [],
    description: 'Dates when clinician cannot work (e.g. 2026-08-14, 2026-08-15)',
    aliases: [
      'unavailabledates', 'unavailable', 'daysoff', 'blockeddates', 'pto', 'timeoff',
      'blackoutdates', 'unavailability', 'notavailable', 'offdays', 'leave', 'vacation',
      'blockdates', 'offdates', 'blocked', 'unavailabledays', 'blackout'
    ],
    transform: (v: any): string[] => {
      if (Array.isArray(v)) return v.map(x => normalizeDate(String(x))).filter(Boolean)
      const str = String(v ?? '').trim()
      if (!str) return []
      return str
        .split(/[,;|\n]+/)
        .map(x => normalizeDate(x.trim()))
        .filter(Boolean)
    }
  }
]

export const SHIFT_FIELDS: FieldDefinition[] = [
  {
    key: 'id',
    label: 'Shift ID',
    required: true,
    description: 'Unique identifier for shift (e.g. 2026-08-10-day)',
    aliases: [
      'id', 'shiftid', 'shiftno', 'shiftcode', 'code', 'ref', 'reference',
      'shiftidentifier', 'shiftname', 'shiftnum'
    ],
    transform: (v: any) => String(v ?? '').trim()
  },
  {
    key: 'date',
    label: 'Shift Date',
    required: true,
    description: 'Date of shift in YYYY-MM-DD format',
    aliases: [
      'date', 'shiftdate', 'day', 'workdate', 'scheduledate', 'shiftday',
      'dateofshift', 'calendar_date', 'calendardate'
    ],
    transform: (v: any) => normalizeDate(String(v ?? ''))
  },
  {
    key: 'startTime',
    label: 'Start Time',
    required: true,
    description: 'Shift start time (e.g. 07:00 or 7:00 AM)',
    aliases: [
      'starttime', 'start', 'beginning', 'startat', 'from', 'begins', 'commence',
      'shiftstart', 'timestart', 'starttim', 'start_time'
    ],
    transform: (v: any) => normalizeTime(String(v ?? ''))
  },
  {
    key: 'endTime',
    label: 'End Time',
    required: true,
    description: 'Shift end time (e.g. 15:00 or 3:00 PM)',
    aliases: [
      'endtime', 'end', 'finish', 'endat', 'to', 'until', 'conclude',
      'shiftend', 'timeend', 'endtim', 'end_time'
    ],
    transform: (v: any) => normalizeTime(String(v ?? ''))
  },
  {
    key: 'requiredCertification',
    label: 'Required Certification',
    required: true,
    description: 'Required certification for shift (e.g. RN, CNA, LPN)',
    aliases: [
      'requiredcertification', 'requiredcert', 'certification', 'cert', 'skill',
      'requiredskill', 'reqcert', 'neededcert', 'certrequired', 'requiredcredential',
      'credential', 'role', 'requiredrole', 'certneeded', 'qualification'
    ],
    transform: (v: any) => String(v ?? '').trim().toUpperCase()
  },
  {
    key: 'minStaffRequired',
    label: 'Min Staff Required',
    required: false,
    defaultValue: 1,
    description: 'Number of staff required for this shift (default: 1)',
    aliases: [
      'minstaffrequired', 'minimumstaff', 'minstaff', 'minstaffneeded', 'staffneeded',
      'requiredstaff', 'headcount', 'needed', 'headcountrequired', 'quantity',
      'count', 'minrequired', 'staffcount', 'targetstaff', 'numstaff', 'positions'
    ],
    transform: (v: any): number => {
      if (v === '' || v === null || v === undefined) return 1
      if (typeof v === 'number' && !isNaN(v)) return v
      const match = String(v).match(/\d+/)
      const parsed = match ? parseInt(match[0], 10) : NaN
      return isNaN(parsed) || parsed < 1 ? 1 : parsed
    }
  }
]

/**
 * Normalizes date string to standard YYYY-MM-DD format.
 * Supports MM/DD/YYYY, YYYY/MM/DD, M-D-YYYY, etc.
 */
export function normalizeDate(raw: string): string {
  const str = raw.trim()
  if (!str) return ''

  // 1. Matches YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str
  }

  // 2. Matches M/D/YYYY or MM/DD/YYYY or M-D-YYYY
  const matchMDY = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (matchMDY) {
    const m = String(parseInt(matchMDY[1], 10)).padStart(2, '0')
    const d = String(parseInt(matchMDY[2], 10)).padStart(2, '0')
    const y = matchMDY[3]
    return `${y}-${m}-${d}`
  }

  // 2.5 Matches M/D/YY or MM/DD/YY or M-D-YY
  const matchMDY2 = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2})$/)
  if (matchMDY2) {
    const m = String(parseInt(matchMDY2[1], 10)).padStart(2, '0')
    const d = String(parseInt(matchMDY2[2], 10)).padStart(2, '0')
    const yr = parseInt(matchMDY2[3], 10)
    const y = yr < 50 ? 2000 + yr : 1900 + yr
    return `${y}-${m}-${d}`
  }

  // 3. Matches YYYY/MM/DD or YYYY.MM.DD
  const matchYMD = str.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/)
  if (matchYMD) {
    const y = matchYMD[1]
    const m = String(parseInt(matchYMD[2], 10)).padStart(2, '0')
    const d = String(parseInt(matchYMD[3], 10)).padStart(2, '0')
    return `${y}-${m}-${d}`
  }

  // Fallback to JS Date parsing
  try {
    const parsed = new Date(str)
    if (!isNaN(parsed.getTime())) {
      const y = parsed.getFullYear()
      const m = String(parsed.getMonth() + 1).padStart(2, '0')
      const d = String(parsed.getDate()).padStart(2, '0')
      return `${y}-${m}-${d}`
    }
  } catch (e) {
    // ignore
  }

  return str
}

/**
 * Normalizes time string to standard HH:MM 24-hour format
 */
export function normalizeTime(raw: string): string {
  const str = raw.trim()
  if (!str) return '07:00'

  // Format: 15:00 or 07:00
  const match24 = str.match(/^(\d{1,2}):(\d{2})$/)
  if (match24) {
    const h = parseInt(match24[1], 10)
    const m = match24[2]
    return `${String(h).padStart(2, '0')}:${m}`
  }

  // Format: 7:00 AM or 3:30 PM
  const match12 = str.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i)
  if (match12) {
    let h = parseInt(match12[1], 10)
    const m = match12[2]
    const ampm = match12[3].toLowerCase()
    if (ampm === 'pm' && h < 12) h += 12
    if (ampm === 'am' && h === 12) h = 0
    return `${String(h).padStart(2, '0')}:${m}`
  }

  return str
}

/**
 * Robust RFC 4180 CSV parser
 */
export function parseRawCsv(text: string): { headers: string[]; rows: string[][]; delimiter: string } {
  if (!text || !text.trim()) {
    return { headers: [], rows: [], delimiter: ',' }
  }

  // Auto-detect delimiter from the first lines
  const firstLine = text.split(/\r?\n/)[0] || ''
  const delimiterCounts = {
    ',': (firstLine.match(/,/g) || []).length,
    ';': (firstLine.match(/;/g) || []).length,
    '\t': (firstLine.match(/\t/g) || []).length,
    '|': (firstLine.match(/\|/g) || []).length,
  }

  let delimiter = ','
  let maxCount = 0
  for (const [delim, count] of Object.entries(delimiterCounts)) {
    if (count > maxCount) {
      maxCount = count
      delimiter = delim
    }
  }

  // Parse state machine
  const allRows: string[][] = []
  let currentRow: string[] = []
  let currentCell = ''
  let inQuotes = false
  let i = 0

  while (i < text.length) {
    const char = text[i]

    if (char === '"') {
      if (inQuotes && text[i + 1] === '"') {
        currentCell += '"'
        i += 2
        continue
      } else {
        inQuotes = !inQuotes
        i++
        continue
      }
    }

    if (!inQuotes && char === delimiter) {
      currentRow.push(currentCell.trim())
      currentCell = ''
      i++
      continue
    }

    if (!inQuotes && (char === '\r' || char === '\n')) {
      if (char === '\r' && text[i + 1] === '\n') {
        i++
      }
      currentRow.push(currentCell.trim())
      currentCell = ''
      if (currentRow.some(cell => cell.length > 0)) {
        allRows.push(currentRow)
      }
      currentRow = []
      i++
      continue
    }

    currentCell += char
    i++
  }

  // Final cell/row
  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim())
    if (currentRow.some(cell => cell.length > 0)) {
      allRows.push(currentRow)
    }
  }

  if (!allRows.length) {
    return { headers: [], rows: [], delimiter }
  }

  const headers = allRows[0].map(h => h.trim())
  const rows = allRows.slice(1)

  return { headers, rows, delimiter }
}

/**
 * Normalizes header string for comparison:
 * Lowercases, removes punctuation, symbols, whitespace, underscores, hyphens, and slashes.
 */
export function normalizeHeader(name: string): string {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove diacritics
    .replace(/[^a-z0-9]/g, '')
}

/**
 * Computes Levenshtein edit distance between two strings
 */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length

  const matrix: number[][] = []
  for (let i = 0; i <= b.length; i++) matrix[i] = [i]
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1]
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1      // deletion
        )
      }
    }
  }
  return matrix[b.length][a.length]
}

/**
 * Scores how well a CSV header matches a field definition (0.0 to 1.0)
 */
export function matchHeaderToField(rawHeader: string, field: FieldDefinition): { score: number; confidence: 'high' | 'medium' | 'low' } {
  const norm = normalizeHeader(rawHeader)
  if (!norm) return { score: 0, confidence: 'low' }

  // 1. Direct exact match with key or any alias
  if (norm === normalizeHeader(field.key) || field.aliases.some(a => norm === a)) {
    return { score: 1.0, confidence: 'high' }
  }

  // 2. Exact match with label
  if (norm === normalizeHeader(field.label)) {
    return { score: 1.0, confidence: 'high' }
  }

  // 3. Keyword / Substring containment
  // e.g. "stefid" contains "stef", "weeklymaxhours" contains "maxhours"
  for (const alias of field.aliases) {
    if (norm === alias) {
      return { score: 1.0, confidence: 'high' }
    }
    // If one contains the other and length difference is small
    if (norm.includes(alias) || alias.includes(norm)) {
      const minLen = Math.min(norm.length, alias.length)
      const maxLen = Math.max(norm.length, alias.length)
      if (minLen >= 3 && minLen / maxLen >= 0.7) {
        return { score: 0.9, confidence: 'high' }
      }
    }
  }

  // 4. Fuzzy Levenshtein Distance against all aliases
  let bestDist = Infinity
  let matchedAliasLen = 0

  for (const alias of field.aliases) {
    const dist = levenshtein(norm, alias)
    if (dist < bestDist) {
      bestDist = dist
      matchedAliasLen = alias.length
    }
  }

  // Tolerate 1 typo on words >= 4 chars (e.g. "stefid" vs "staffid" dist=1)
  if (bestDist === 1 && norm.length >= 4) {
    return { score: 0.88, confidence: 'high' }
  }
  // Tolerate 2 typos on long words >= 7 chars
  if (bestDist === 2 && norm.length >= 7) {
    return { score: 0.82, confidence: 'high' }
  }

  // 5. Token Overlap
  const headerTokens = String(rawHeader).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim().split(/\s+/)
  const fieldTokens = field.label.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim().split(/\s+/)

  const commonTokens = headerTokens.filter(t => fieldTokens.includes(t) || field.aliases.includes(t))
  if (commonTokens.length > 0 && commonTokens.length === fieldTokens.length) {
    return { score: 0.85, confidence: 'high' }
  }
  if (commonTokens.length > 0) {
    return { score: 0.65, confidence: 'medium' }
  }

  return { score: 0, confidence: 'low' }
}

export interface HeaderMapping {
  csvHeader: string
  columnIndex: number
  targetFieldKey: string | null // null = ignored
  score: number
  confidence: 'high' | 'medium' | 'low' | 'unmapped'
  sampleValues: string[]
}

export interface MappingResult {
  schemaType: SchemaType
  mappings: HeaderMapping[]
  rawHeaders: string[]
  rawRows: string[][]
  allRequiredMapped: boolean
  missingRequiredKeys: string[]
  duplicateFieldKeys: string[]
}

/**
 * Automatically maps CSV headers to ShiftLogic fields with optimal assignment
 */
export function autoMapCsvHeaders(
  csvHeaders: string[],
  csvRows: string[][],
  schemaType: SchemaType
): MappingResult {
  const fields = schemaType === 'staff' ? STAFF_FIELDS : SHIFT_FIELDS
  const mappings: HeaderMapping[] = csvHeaders.map((header, colIndex) => {
    const samples = csvRows.slice(0, 3).map(row => row[colIndex] ?? '')
    return {
      csvHeader: header,
      columnIndex: colIndex,
      targetFieldKey: null,
      score: 0,
      confidence: 'unmapped',
      sampleValues: samples,
    }
  })

  // Calculate scores matrix for all (header, field) pairs
  const candidates: Array<{
    colIndex: number
    fieldKey: string
    score: number
    confidence: 'high' | 'medium' | 'low'
  }> = []

  csvHeaders.forEach((header, colIndex) => {
    fields.forEach(field => {
      const match = matchHeaderToField(header, field)
      if (match.score >= 0.5) {
        candidates.push({
          colIndex,
          fieldKey: field.key,
          score: match.score,
          confidence: match.confidence,
        })
      }
    })
  })

  // Sort candidate matches by score descending (greedy matching)
  candidates.sort((a, b) => b.score - a.score)

  const usedCols = new Set<number>()
  const usedFields = new Set<string>()

  for (const c of candidates) {
    if (!usedCols.has(c.colIndex) && !usedFields.has(c.fieldKey)) {
      mappings[c.colIndex].targetFieldKey = c.fieldKey
      mappings[c.colIndex].score = c.score
      mappings[c.colIndex].confidence = c.confidence
      usedCols.add(c.colIndex)
      usedFields.add(c.fieldKey)
    }
  }

  // Validate mapping completeness
  const assignedKeys = mappings
    .map(m => m.targetFieldKey)
    .filter((k): k is string => k !== null)

  const keyCounts = new Map<string, number>()
  assignedKeys.forEach(k => keyCounts.set(k, (keyCounts.get(k) || 0) + 1))
  const duplicateFieldKeys = [...keyCounts.entries()].filter(([_, count]) => count > 1).map(([k]) => k)

  const requiredFields = fields.filter(f => f.required)
  const missingRequiredKeys = requiredFields
    .filter(f => !assignedKeys.includes(f.key))
    .map(f => f.key)

  const allRequiredMapped = missingRequiredKeys.length === 0 && duplicateFieldKeys.length === 0

  return {
    schemaType,
    mappings,
    rawHeaders: csvHeaders,
    rawRows: csvRows,
    allRequiredMapped,
    missingRequiredKeys,
    duplicateFieldKeys,
  }
}

/**
 * Transforms raw CSV rows into validated ShiftLogic data objects using the provided mappings.
 */
export function transformMappedRows<T = any>(
  rawRows: string[][],
  mappings: HeaderMapping[],
  schemaType: SchemaType
): { records: T[]; errors: string[] } {
  const fields = schemaType === 'staff' ? STAFF_FIELDS : SHIFT_FIELDS
  const fieldsByKey = new Map(fields.map(f => [f.key, f]))

  // Map col index -> field definition
  const colToField = new Map<number, FieldDefinition>()
  mappings.forEach(m => {
    if (m.targetFieldKey && fieldsByKey.has(m.targetFieldKey)) {
      colToField.set(m.columnIndex, fieldsByKey.get(m.targetFieldKey)!)
    }
  })

  const records: T[] = []
  const errors: string[] = []

  rawRows.forEach((row, rowIndex) => {
    // Ignore empty lines
    if (!row.some(cell => cell && cell.trim().length > 0)) return

    const record: Record<string, any> = {}

    // Initialize defaults
    fields.forEach(f => {
      if (f.defaultValue !== undefined) {
        record[f.key] = typeof f.defaultValue === 'object' ? JSON.parse(JSON.stringify(f.defaultValue)) : f.defaultValue
      }
    })

    // Populate mapped fields
    colToField.forEach((field, colIndex) => {
      const rawVal = row[colIndex] ?? ''
      if (field.transform) {
        record[field.key] = field.transform(rawVal)
      } else {
        record[field.key] = rawVal
      }
    })

    // Validate required fields for this row
    const rowNum = rowIndex + 2
    for (const f of fields) {
      if (f.required) {
        const val = record[f.key]
        if (val === undefined || val === null || val === '' || (Array.isArray(val) && val.length === 0)) {
          errors.push(`Row ${rowNum}: missing required field "${f.label}"`)
          return
        }
      }
    }

    records.push(record as T)
  })

  return { records, errors }
}
