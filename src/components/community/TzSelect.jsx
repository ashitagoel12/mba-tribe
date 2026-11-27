import React, { useMemo } from 'react'
import { allTzs } from '../../utils/time.js'

/** Time-zone picker: common zones first, then every zone the browser knows. */
export default function TzSelect({ value, onChange, className = '', id }) {
  const opts = useMemo(() => {
    const all = allTzs()
    return value && !all.includes(value) ? [value, ...all] : all
  }, [value])
  return (
    <select id={id} value={value} onChange={e => onChange(e.target.value)} className={className}>
      {opts.map(tz => <option key={tz} value={tz}>{tz.replace(/_/g, ' ')}</option>)}
    </select>
  )
}
