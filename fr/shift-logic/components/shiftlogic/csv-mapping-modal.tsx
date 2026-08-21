'use client'

import { useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  HelpCircle,
  Info,
  LoaderCircle,
  Sparkles,
  X,
} from 'lucide-react'
import {
  HeaderMapping,
  MappingResult,
  STAFF_FIELDS,
  SHIFT_FIELDS,
  SchemaType,
  transformMappedRows,
} from '@/lib/csv-import'

interface CsvMappingModalProps {
  isOpen: boolean
  onClose: () => void
  mappingResult: MappingResult | null
  fileName: string
  onConfirmImport: (records: any[]) => Promise<void>
}

export default function CsvMappingModal({
  isOpen,
  onClose,
  mappingResult,
  fileName,
  onConfirmImport,
}: CsvMappingModalProps) {
  if (!isOpen || !mappingResult) return null

  const { schemaType, rawHeaders, rawRows } = mappingResult
  const fields = schemaType === 'staff' ? STAFF_FIELDS : SHIFT_FIELDS
  const requiredFields = fields.filter(f => f.required)

  // Local state for user-adjusted mappings
  const [currentMappings, setCurrentMappings] = useState<HeaderMapping[]>(() => [...mappingResult.mappings])
  const [showPreview, setShowPreview] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [importError, setImportError] = useState('')

  // Update a single column's mapping
  const handleMappingChange = (colIndex: number, newFieldKey: string) => {
    setImportError('')
    setCurrentMappings(prev => {
      const updated = prev.map(m => {
        if (m.columnIndex === colIndex) {
          return {
            ...m,
            targetFieldKey: newFieldKey === '__IGNORE__' ? null : newFieldKey,
            confidence: (newFieldKey === '__IGNORE__' ? 'unmapped' : 'high') as any,
          }
        }
        // If another column was mapped to this exact field, unmap it to prevent duplicate mapping
        if (newFieldKey !== '__IGNORE__' && m.targetFieldKey === newFieldKey) {
          return {
            ...m,
            targetFieldKey: null,
            confidence: 'unmapped' as any,
          }
        }
        return m
      })
      return updated
    })
  }

  // Check which required fields are mapped
  const assignedKeys = useMemo(() => {
    return currentMappings
      .map(m => m.targetFieldKey)
      .filter((k): k is string => k !== null)
  }, [currentMappings])

  const missingRequired = useMemo(() => {
    return requiredFields.filter(f => !assignedKeys.includes(f.key))
  }, [requiredFields, assignedKeys])

  const duplicateKeys = useMemo(() => {
    const counts = new Map<string, number>()
    assignedKeys.forEach(k => counts.set(k, (counts.get(k) || 0) + 1))
    return [...counts.entries()].filter(([_, c]) => c > 1).map(([k]) => k)
  }, [assignedKeys])

  const canImport = missingRequired.length === 0 && duplicateKeys.length === 0

  // Live transform preview of first 3 rows
  const preview = useMemo(() => {
    if (!canImport) return { records: [], errors: [] }
    return transformMappedRows(rawRows.slice(0, 3), currentMappings, schemaType)
  }, [rawRows, currentMappings, schemaType, canImport])

  const handleConfirm = async () => {
    if (!canImport) return
    setIsSubmitting(true)
    setImportError('')

    const { records, errors } = transformMappedRows(rawRows, currentMappings, schemaType)
    if (errors.length > 0) {
      setImportError(`Validation error: ${errors[0]}`)
      setIsSubmitting(false)
      return
    }

    try {
      await onConfirmImport(records)
      onClose()
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl border border-border bg-card shadow-2xl overflow-hidden my-6">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border p-5 bg-secondary/30">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
              <FileSpreadsheet className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold">
                Import {schemaType === 'staff' ? 'Staff Roster' : 'Shift Demands'}
              </h2>
              <p className="text-xs text-muted-foreground flex items-center gap-2 mt-0.5">
                <span className="font-mono">{fileName}</span>
                <span>•</span>
                <span>{rawRows.length} data rows</span>
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Status / Instruction Banner */}
        <div className="p-5 border-b border-border/60">
          {missingRequired.length === 0 ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3.5 text-xs text-emerald-600 dark:text-emerald-400">
              <Sparkles className="size-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Columns Automatically Recognized</p>
                <p className="mt-0.5 text-muted-foreground">
                  ShiftLogic detected and mapped your CSV columns. Verify the mappings below or adjust any dropdown.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-600 dark:text-amber-400">
              <AlertCircle className="size-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Action Required: Map Missing Fields</p>
                <p className="mt-0.5">
                  Please select corresponding columns for required fields:{' '}
                  <span className="font-medium underline">
                    {missingRequired.map(f => f.label).join(', ')}
                  </span>
                </p>
              </div>
            </div>
          )}

          {importError && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600">
              <AlertCircle className="size-4 shrink-0 mt-0.5" />
              <span>{importError}</span>
            </div>
          )}
        </div>

        {/* Column Mapping Table */}
        <div className="p-5 max-h-[40vh] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-secondary/30 text-muted-foreground uppercase font-semibold">
              <tr>
                <th className="p-3 rounded-l-lg">CSV Header</th>
                <th className="p-3">Sample Value</th>
                <th className="p-3">Arrow</th>
                <th className="p-3">ShiftLogic Field</th>
                <th className="p-3 rounded-r-lg text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {currentMappings.map((m, idx) => {
                const sample = m.sampleValues[0] || '—'
                const isMapped = m.targetFieldKey !== null
                const matchedField = fields.find(f => f.key === m.targetFieldKey)

                return (
                  <tr key={idx} className="hover:bg-secondary/20 transition-colors">
                    <td className="p-3 font-semibold text-foreground">
                      <div className="flex items-center gap-1.5">
                        <span>{m.csvHeader}</span>
                      </div>
                    </td>

                    <td className="p-3 text-muted-foreground font-mono truncate max-w-[140px]" title={sample}>
                      {sample}
                    </td>

                    <td className="p-3 text-muted-foreground">
                      <ArrowRight className="size-3.5" />
                    </td>

                    <td className="p-3">
                      <select
                        value={m.targetFieldKey || '__IGNORE__'}
                        onChange={e => handleMappingChange(m.columnIndex, e.target.value)}
                        className={`h-9 w-full rounded-lg border bg-background px-2.5 font-medium outline-none transition-colors ${
                          isMapped
                            ? 'border-primary/50 text-foreground'
                            : 'border-border text-muted-foreground'
                        }`}
                      >
                        <option value="__IGNORE__">(Ignore this column)</option>
                        <optgroup label="ShiftLogic Fields">
                          {fields.map(f => {
                            const isAssignedElsewhere =
                              assignedKeys.includes(f.key) && m.targetFieldKey !== f.key
                            return (
                              <option key={f.key} value={f.key}>
                                {f.label} {f.required ? '*' : '(optional)'}{' '}
                                {isAssignedElsewhere ? '— [already assigned]' : ''}
                              </option>
                            )
                          })}
                        </optgroup>
                      </select>
                    </td>

                    <td className="p-3 text-right">
                      {isMapped ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                          <CheckCircle2 className="size-3" /> Mapped
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          Ignored
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* Live Transformed Data Preview Toggle */}
        <div className="border-t border-border px-5 py-3 bg-secondary/10">
          <button
            type="button"
            onClick={() => setShowPreview(!showPreview)}
            className="flex items-center justify-between w-full text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            <span>Live Data Preview (First 3 Transformed Records)</span>
            {showPreview ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          </button>

          {showPreview && canImport && preview.records.length > 0 && (
            <div className="mt-3 overflow-x-auto rounded-xl border border-border bg-background p-3">
              <pre className="font-mono text-[11px] text-muted-foreground whitespace-pre-wrap">
                {JSON.stringify(preview.records, null, 2)}
              </pre>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between border-t border-border p-5 bg-card">
          <div className="text-xs text-muted-foreground">
            {missingRequired.length > 0 ? (
              <span className="text-amber-500 font-medium">
                {missingRequired.length} required field(s) unmapped
              </span>
            ) : (
              <span className="text-emerald-500 font-medium flex items-center gap-1">
                <CheckCircle2 className="size-3.5" /> Ready to import {rawRows.length} rows
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-xl border border-border px-4 py-2 text-xs font-medium hover:bg-secondary transition-colors"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleConfirm}
              disabled={!canImport || isSubmitting}
              className="flex items-center gap-2 rounded-xl bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground shadow-md transition-all hover:bg-primary/90 disabled:opacity-40"
            >
              {isSubmitting ? (
                <>
                  <LoaderCircle className="size-3.5 animate-spin" />
                  <span>Importing...</span>
                </>
              ) : (
                <span>Confirm & Import ({rawRows.length} records)</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
