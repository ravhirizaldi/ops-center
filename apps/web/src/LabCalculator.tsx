import { useState } from 'react'
import { Button, Input } from 'antd'
import { ArrowLeftRight, Download, RotateCcw, Save, X } from 'lucide-react'
import { calculation, calculators, type Calculation, type Calculator, type LabField } from '@ops/shared'
import { Dropdown, Select } from './Pickers'
import { useFeedback } from './Feedback'
import { useOps } from './store'
import { calculate, metric } from './labResults'
import { labNumber } from './labStore'

function NumberField({
  field,
  text,
  change,
}: {
  field: LabField
  text: string
  change: (value: string) => void
}) {
  return (
    <Input
      aria-label={field.label}
      inputMode={field.min < 0 ? 'text' : field.whole ? 'numeric' : 'decimal'}
      autoComplete="off"
      maxLength={34}
      value={text}
      onPaste={(e) => {
        const pasted = e.clipboardData.getData('text')
        if (pasted.length > 34 || !/^-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/.test(pasted))
          e.preventDefault()
      }}
      onChange={(e) => {
        const input = e.target
        const caret = input.selectionStart ?? input.value.length
        let raw = input.value
        const event = e.nativeEvent as InputEvent
        // Some mobile decimal keyboards only offer a period.
        if (event.inputType === 'insertText' && event.data === '.') {
          if (field.whole) return
          raw = raw.slice(0, caret - 1) + ',' + raw.slice(caret)
        }
        const plain = raw.replaceAll('.', '')
        if (
          !/^-?\d*(?:,\d*)?$/.test(plain) ||
          (field.whole && plain.includes(',')) ||
          (field.min >= 0 && plain.startsWith('-'))
        )
          return
        const [integer, fraction] = plain.split(',')
        const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
        const formatted = fraction === undefined ? grouped : `${grouped},${fraction}`
        change(formatted)
        if (formatted !== input.value) {
          const deletedDot = event.inputType === 'deleteContentBackward' && formatted === text
          const offset = Math.max(0, deletedDot ? caret : caret + formatted.length - raw.length)
          requestAnimationFrame(() => {
            if (input.value === formatted) input.setSelectionRange(offset, offset)
          })
        }
      }}
    />
  )
}

export default function LabCalculator({
  tool,
  initial,
  title,
  save,
  own,
}: {
  tool: Calculator
  initial?: Calculation
  title?: string
  save: (v: Calculation, copy: boolean) => void
  own: boolean
}) {
  const { settings } = useOps()
  const message = useFeedback()
  const spec = calculators[tool]
  const network = tool === 'subnet' || tool === 'vlan'
  const defaults: Calculation = initial ?? {
    tool,
    inputs: Object.fromEntries(Object.entries(spec.fields).map(([key, f]) => [key, f.initial])),
    ...(network ? { ip: '192.168.1.1' } : {}),
  }
  const defaultsText = Object.fromEntries(
    Object.entries(defaults.inputs).map(([k, n]) => [k, labNumber.format(n)]),
  )
  const [fields, setFields] = useState(defaultsText)
  const [ip, setIp] = useState(defaults.ip)
  const values: Calculation = {
    tool,
    ip,
    inputs: Object.fromEntries(
      Object.entries(fields).map(([key, text]) => {
        const raw = text.replaceAll('.', '').replace(',', '.')
        return [key, raw === '' ? NaN : Number(raw)]
      }),
    ),
  }
  const [baseline, compare] = useState<Calculation>()
  const [busy, exporting] = useState(false)
  const parsed = calculation.safeParse(values)
  const result = parsed.success ? calculate(parsed.data) : null
  const other = baseline && calculate(baseline)
  const rows =
    result &&
    [...new Set([...Object.keys(result.rows), ...Object.keys(other?.rows ?? {})])].map((label) => [
      label,
      result.rows[label] ?? '—',
      ...(other ? [other.rows[label] ?? '—'] : []),
    ])
  async function download(format: string) {
    if (!result || !rows) return
    exporting(true)
    try {
      const { exportCalculation } = await import('./labExport')
      const valuesRow = (key: string, label: string) => [
        label,
        labNumber.format(values.inputs[key]),
        ...(baseline ? [labNumber.format(baseline.inputs[key])] : []),
      ]
      await exportCalculation(
        format,
        settings.company,
        title || spec.name,
        [
          ['Parameter', spec.name, ...(baseline ? ['Baseline'] : [])],
          ...(network ? [['IPv4 address', values.ip!, ...(baseline ? [baseline.ip!] : [])]] : []),
          ...Object.entries(spec.fields).map(([key, f]) => valuesRow(key, f.label)),
          ['Results', 'Current', ...(baseline ? ['Baseline'] : [])],
          ...rows,
        ],
        other && other.formula !== result.formula
          ? `${result.formula}\nBaseline: ${other.formula}`
          : result.formula,
      )
    } catch (e) {
      message.error((e as Error).message, 'Export failed')
    } finally {
      exporting(false)
    }
  }
  return (
    <div className="labCalc">
      <section className="surface">
        <div className="row">
          <h2>Configuration</h2>
          <div className="spacer" />
          <Button
            type="text"
            icon={<RotateCcw />}
            onClick={() => {
              setFields(defaultsText)
              setIp(defaults.ip)
            }}
          >
            Reset
          </Button>
        </div>
        <div className="labFields">
          {network && (
            <label>
              IPv4 address
              <Input
                value={values.ip}
                maxLength={15}
                onChange={(e) => {
                  if (/^\d{0,3}(?:\.\d{0,3}){0,3}$/.test(e.target.value)) setIp(e.target.value)
                }}
              />
            </label>
          )}
          {Object.entries(spec.fields).map(([key, f]) => {
            const change = (text: string) => setFields({ ...fields, [key]: text })
            return (
              <label key={key}>
                {f.label}
                {f.choices ? (
                  <Select<number>
                    aria-label={f.label}
                    value={values.inputs[key]}
                    onChange={(n) => change(String(n))}
                    options={f.choices.map((n) => ({ value: n, label: `RAID ${n}` }))}
                  />
                ) : (
                  <NumberField field={f} text={fields[key]} change={change} />
                )}
              </label>
            )
          })}
        </div>
      </section>
      <section className="surface labResults">
        <div className="row">
          <h2>Estimate</h2>
          <div className="spacer" />
          <Button
            type="text"
            disabled={!baseline && !result}
            icon={baseline ? <X /> : <ArrowLeftRight />}
            onClick={() => compare(baseline ? undefined : values)}
          >
            {baseline ? 'Clear comparison' : 'Compare'}
          </Button>
        </div>
        {baseline && <p className="muted">Baseline captured. Change inputs to compare.</p>}
        <div aria-live="polite">
          {result && rows ? (
            <>
              <table>
                {other && (
                  <thead>
                    <tr>
                      <th>Measure</th>
                      <th>Current</th>
                      <th>Baseline</th>
                    </tr>
                  </thead>
                )}
                <tbody>
                  {rows.map(([label, value, prior]) => (
                    <tr key={label}>
                      <th scope="row">{label}</th>
                      <td>{value}</td>
                      {other && <td>{prior}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              {result.bar && (
                <div className="labMeter">
                  <meter aria-label={result.bar.label} min={0} max={100} value={result.bar.percent} />
                  <small>
                    {result.bar.label} · {metric(result.bar.percent)}%
                  </small>
                </div>
              )}
              <p className="muted">{result.formula}</p>
            </>
          ) : (
            <p role="alert">
              {parsed.error?.issues[0]?.path[0] === 'inputs'
                ? 'Complete all numeric fields.'
                : parsed.error?.issues[0]?.message}
            </p>
          )}
        </div>
        <div className="row labButtons">
          <Button type="primary" icon={<Save />} disabled={!result} onClick={() => save(values, !own)}>
            {initial ? (own ? 'Save changes' : 'Save a copy') : 'Save calculation'}
          </Button>
          {initial && own && (
            <Button disabled={!result} onClick={() => save(values, true)}>
              Save a copy
            </Button>
          )}
          <Dropdown
            trigger={['click']}
            disabled={!result}
            menu={{
              items: [
                { key: 'pdf', label: 'PDF' },
                { key: 'xlsx', label: 'Excel' },
              ],
              onClick: ({ key }) => void download(key),
            }}
          >
            <Button icon={<Download />} disabled={!result} loading={busy}>
              Export
            </Button>
          </Dropdown>
        </div>
      </section>
    </div>
  )
}
