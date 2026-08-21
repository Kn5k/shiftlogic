import {
  autoMapCsvHeaders,
  matchHeaderToField,
  parseRawCsv,
  transformMappedRows,
  STAFF_FIELDS,
  SHIFT_FIELDS,
} from './csv-import'

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`❌ FAIL: ${message}`)
    process.exit(1)
  }
  console.log(`✅ PASS: ${message}`)
}

console.log('--- Testing ShiftLogic Flexible CSV Engine ---\n')

// 1. Test Header Normalization & Fuzzy Match on Staff Fields
const staffIdTests = ['Staff ID', 'StaffID', 'Stef ID', 'stef-id', 'Employee ID', 'Worker ID', 'ID', 'STAFF_ID']
staffIdTests.forEach(header => {
  const match = matchHeaderToField(header, STAFF_FIELDS.find(f => f.key === 'id')!)
  assert(match.score >= 0.8 && match.confidence === 'high', `Map "${header}" -> id (score: ${match.score})`)
})

const staffNameTests = ['Full Name', 'Name', 'Employee Name', 'Staff Name', 'Worker', 'Clinician']
staffNameTests.forEach(header => {
  const match = matchHeaderToField(header, STAFF_FIELDS.find(f => f.key === 'name')!)
  assert(match.score >= 0.8 && match.confidence === 'high', `Map "${header}" -> name (score: ${match.score})`)
})

const certTests = ['Certifications', 'Certs', 'Certification', 'Skills', 'Credentials', 'Skill']
certTests.forEach(header => {
  const match = matchHeaderToField(header, STAFF_FIELDS.find(f => f.key === 'certifications')!)
  assert(match.score >= 0.8 && match.confidence === 'high', `Map "${header}" -> certifications (score: ${match.score})`)
})

const maxHoursTests = ['Max Hours/Week', 'Max Hours', 'Weekly Hours', 'Hours Per Week', 'Weekly Max', 'Weekly Limit']
maxHoursTests.forEach(header => {
  const match = matchHeaderToField(header, STAFF_FIELDS.find(f => f.key === 'maxHoursPerWeek')!)
  assert(match.score >= 0.8 && match.confidence === 'high', `Map "${header}" -> maxHoursPerWeek (score: ${match.score})`)
})

const restHoursTests = ['Min Rest Hours', 'Rest Hours', 'Minimum Rest', 'Min Rest', 'Rest']
restHoursTests.forEach(header => {
  const match = matchHeaderToField(header, STAFF_FIELDS.find(f => f.key === 'minRestHours')!)
  assert(match.score >= 0.8 && match.confidence === 'high', `Map "${header}" -> minRestHours (score: ${match.score})`)
})

const unavailTests = ['Unavailable Dates', 'Unavailable', 'Days Off', 'Blocked Dates', 'PTO', 'Time Off']
unavailTests.forEach(header => {
  const match = matchHeaderToField(header, STAFF_FIELDS.find(f => f.key === 'unavailableDates')!)
  assert(match.score >= 0.8 && match.confidence === 'high', `Map "${header}" -> unavailableDates (score: ${match.score})`)
})

// 2. Test Shift Fields
const shiftTests = [
  { header: 'Shift ID', field: 'id' },
  { header: 'Shift-ID', field: 'id' },
  { header: 'Date', field: 'date' },
  { header: 'Shift Date', field: 'date' },
  { header: 'Day', field: 'date' },
  { header: 'Start Time', field: 'startTime' },
  { header: 'Start', field: 'startTime' },
  { header: 'Beginning', field: 'startTime' },
  { header: 'End Time', field: 'endTime' },
  { header: 'End', field: 'endTime' },
  { header: 'Finish', field: 'endTime' },
  { header: 'Required Cert', field: 'requiredCertification' },
  { header: 'Required Certification', field: 'requiredCertification' },
  { header: 'Certification', field: 'requiredCertification' },
  { header: 'Min Staff Needed', field: 'minStaffRequired' },
  { header: 'Minimum Staff', field: 'minStaffRequired' },
  { header: 'Staff Needed', field: 'minStaffRequired' },
  { header: 'Headcount', field: 'minStaffRequired' },
]

shiftTests.forEach(({ header, field }) => {
  const targetField = SHIFT_FIELDS.find(f => f.key === field)!
  const match = matchHeaderToField(header, targetField)
  assert(match.score >= 0.8, `Shift Map "${header}" -> ${field} (score: ${match.score})`)
})

// 3. Test Deliberately Strange Headers Auto-Mapping & Parsing
console.log('\n--- Testing Deliberately Strange Headers ---')
const strangeCsv = `Stef ID,Worker,Certs,Weekly Max,Rest,Days Off
s1,Alex Morgan,RN;ACLS,40,10,2026-08-15
s2,"Pedromano, Marc","RN, ACLS",36,12,"2026-08-13; 2026-08-19"`

const { headers, rows } = parseRawCsv(strangeCsv)
assert(headers.length === 6, 'Parsed 6 headers from strange CSV')
assert(rows.length === 2, 'Parsed 2 data rows')
assert(rows[1][1] === 'Pedromano, Marc', 'Quoted name with comma preserved')

const mapping = autoMapCsvHeaders(headers, rows, 'staff')
assert(mapping.allRequiredMapped, 'All required staff fields mapped with strange headers')
assert(mapping.missingRequiredKeys.length === 0, 'No missing required keys')

const { records, errors } = transformMappedRows<any>(rows, mapping.mappings, 'staff')
assert(errors.length === 0, 'Transformed rows with 0 errors')
assert(records.length === 2, 'Transformed 2 staff records')

assert(records[0].id === 's1', 'Record 0 ID is s1')
assert(records[0].name === 'Alex Morgan', 'Record 0 Name is Alex Morgan')
assert(records[0].certifications.includes('RN') && records[0].certifications.includes('ACLS'), 'Record 0 Certs parsed RN and ACLS')
assert(records[0].maxHoursPerWeek === 40, 'Record 0 Max Hours is 40')
assert(records[0].minRestHours === 10, 'Record 0 Min Rest is 10')
assert(records[0].unavailableDates[0] === '2026-08-15', 'Record 0 Unavailable date is 2026-08-15')

assert(records[1].id === 's2', 'Record 1 ID is s2')
assert(records[1].name === 'Pedromano, Marc', 'Record 1 Name is Pedromano, Marc')
assert(records[1].maxHoursPerWeek === 36, 'Record 1 Max Hours is 36')
assert(records[1].minRestHours === 12, 'Record 1 Min Rest is 12')
assert(records[1].unavailableDates.length === 2, 'Record 1 has 2 unavailable dates')

// 4. Test Semicolon & Pipe Delimited CSV
console.log('\n--- Testing Semicolon & Pipe Delimited CSV ---')
const pipeCsv = `ShiftID|Day|Beginning|Finish|Skill|Headcount
2026-08-10-day|2026-08-10|07:00|15:00|RN|2
2026-08-10-eve|2026-08-10|15:00|23:00|CNA|2`

const pipeParsed = parseRawCsv(pipeCsv)
assert(pipeParsed.delimiter === '|', 'Auto-detected pipe delimiter')
const pipeMapping = autoMapCsvHeaders(pipeParsed.headers, pipeParsed.rows, 'shifts')
assert(pipeMapping.allRequiredMapped, 'Mapped shift fields from pipe CSV')
const shiftTransformed = transformMappedRows<any>(pipeParsed.rows, pipeMapping.mappings, 'shifts')
assert(shiftTransformed.records.length === 2, 'Transformed 2 shift records')
assert(shiftTransformed.records[0].startTime === '07:00' && shiftTransformed.records[0].endTime === '15:00', 'Times normalized')
assert(shiftTransformed.records[0].minStaffRequired === 2, 'Headcount mapped to minStaffRequired=2')

// 5. Test Date Normalization & User Shift Data
console.log('\n--- Testing User Shift Data with MM/DD/YYYY dates and H:MM times ---')
const userCsv = `Shift ID	Date	Start Time	End Time	Required Cert	Min Staff Needed
SH001	8/17/2026	6:00	14:00	RN	3
SH002	8/17/2026	6:30	14:30	RN	3
SH017	8/23/2026	22:00	6:00	ACLS	2`

const userParsed = parseRawCsv(userCsv)
assert(userParsed.delimiter === '\t', 'Auto-detected Tab delimiter')
const userMapping = autoMapCsvHeaders(userParsed.headers, userParsed.rows, 'shifts')
assert(userMapping.allRequiredMapped, 'Mapped user shift fields')
const userTransformed = transformMappedRows<any>(userParsed.rows, userMapping.mappings, 'shifts')
assert(userTransformed.records.length === 3, 'Transformed 3 records')
assert(userTransformed.records[0].date === '2026-08-17', 'Date 8/17/2026 normalized to 2026-08-17')
assert(userTransformed.records[0].startTime === '06:00', 'Start time 6:00 normalized to 06:00')
assert(userTransformed.records[2].date === '2026-08-23', 'Date 8/23/2026 normalized to 2026-08-23')
assert(userTransformed.records[2].startTime === '22:00' && userTransformed.records[2].endTime === '06:00', 'Times normalized correctly')
// 6. Test Staff Unavailable Dates with slashes and MM/DD/YYYY or YY
console.log('\n--- Testing Staff Unavailable Dates with slashes and MM/DD/YYYY or YY ---')
const staffUnavailCsv = `Staff ID,Worker,Certs,Weekly Max,Rest,Days Off
S213,John Doe,RN,40,8,8/17/2026;8/18/26
S121,Jane Smith,RN,40,8,8/19/2026`

const staffParsed = parseRawCsv(staffUnavailCsv)
const staffMapping = autoMapCsvHeaders(staffParsed.headers, staffParsed.rows, 'staff')
const staffTransformed = transformMappedRows<any>(staffParsed.rows, staffMapping.mappings, 'staff')

assert(staffTransformed.records.length === 2, 'Transformed 2 staff records')
assert(staffTransformed.records[0].unavailableDates.length === 2, 'S213 has 2 unavailable dates')
assert(staffTransformed.records[0].unavailableDates[0] === '2026-08-17', 'Date 8/17/2026 normalized to 2026-08-17')
assert(staffTransformed.records[0].unavailableDates[1] === '2026-08-18', 'Date 8/18/26 normalized to 2026-08-18')
assert(staffTransformed.records[1].unavailableDates[0] === '2026-08-19', 'Date 8/19/2026 normalized to 2026-08-19')

console.log('\n🎉 ALL CSV IMPORT TESTS PASSED!')
