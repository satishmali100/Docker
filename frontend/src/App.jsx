import { useEffect, useMemo, useState } from 'react'

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'
const HOT = 32 // isse upar temperature = alert

const toIST = (t) =>
  new Date(t).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
  })

const timeAgo = (t) => {
  const s = Math.max(0, Math.floor((Date.now() - new Date(t)) / 1000))
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

// Chhota trend graph (bina kisi library ke, simple SVG)
function Sparkline({ values }) {
  if (values.length < 2) return <div className="spark-empty">Trend ke liye 2+ readings chahiye</div>
  const w = 240, h = 56, pad = 6
  const min = Math.min(...values), max = Math.max(...values)
  const range = max - min || 1
  const pts = values.map((v, i) => [
    pad + (i * (w - 2 * pad)) / (values.length - 1),
    h - pad - ((v - min) / range) * (h - 2 * pad),
  ])
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const area = `${line} L${pts[pts.length - 1][0]},${h} L${pts[0][0]},${h} Z`
  const last = pts[pts.length - 1]
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="spark">
      <path d={area} className="spark-area" />
      <path d={line} className="spark-line" />
      {pts.map((p, i) => (
        <circle key={i} cx={p[0]} cy={p[1]} r="8" fill="transparent">
          <title>{values[i]} °C</title>
        </circle>
      ))}
      <circle cx={last[0]} cy={last[1]} r="4" className="spark-dot" />
    </svg>
  )
}

function Status({ temp }) {
  if (temp == null) return <span className="chip chip-idle">○ No data</span>
  return temp > HOT
    ? <span className="chip chip-hot">▲ High temp</span>
    : <span className="chip chip-ok">● Normal</span>
}

export default function App() {
  const [devices, setDevices] = useState([])
  const [readings, setReadings] = useState([])
  const [online, setOnline] = useState(true)
  const [lastSync, setLastSync] = useState(null)
  const [form, setForm] = useState({ device_id: 'dev-001', temperature: '', humidity: '' })
  const [toast, setToast] = useState(null)
  const [saving, setSaving] = useState(false)

  const loadData = async () => {
    try {
      const [d, t] = await Promise.all([
        fetch(`${API}/devices`).then((r) => r.json()),
        fetch(`${API}/telemetry?limit=100`).then((r) => r.json()),
      ])
      setDevices(d)
      setReadings(t)
      setOnline(true)
      setLastSync(new Date())
    } catch {
      setOnline(false)
    }
  }

  useEffect(() => {
    loadData()
    const timer = setInterval(loadData, 10000) // har 10 sec refresh
    return () => clearInterval(timer)
  }, [])

  // Har device ki readings, purani se nayi order mein
  const byDevice = useMemo(() => {
    const map = {}
    for (const r of readings) (map[r.device_id] ||= []).push(r)
    for (const k in map) {
      map[k].sort((a, b) => new Date(a.recorded_at) - new Date(b.recorded_at) || a.id - b.id)
    }
    return map
  }, [readings])

  const latest = (id) => byDevice[id]?.[byDevice[id].length - 1]

  const latestList = devices.map((d) => latest(d.device_id)).filter(Boolean)
  const avg = (key) =>
    latestList.length
      ? (latestList.reduce((s, r) => s + Number(r[key]), 0) / latestList.length).toFixed(1)
      : '–'
  const alerts = latestList.filter((r) => Number(r.temperature) > HOT).length

  const showToast = (type, text) => {
    setToast({ type, text })
    setTimeout(() => setToast(null), 3000)
  }

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await fetch(`${API}/telemetry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device_id: form.device_id,
          temperature: Number(form.temperature),
          humidity: Number(form.humidity),
        }),
      })
      if (!res.ok) throw new Error()
      showToast('ok', 'Reading Azure DB mein save ho gayi')
      setForm({ ...form, temperature: '', humidity: '' })
      loadData()
    } catch {
      showToast('err', 'Save nahi hua – backend check karo')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page">
      <header className="top">
        <div>
          <h1>IoT Monitoring</h1>
          <p className="sub">Azure PostgreSQL · FastAPI · React</p>
        </div>
        <div className={`live ${online ? '' : 'live-off'}`}>
          <span className="pulse" />
          {online
            ? `Live · synced ${lastSync ? lastSync.toLocaleTimeString('en-IN') : '...'}`
            : 'Backend offline'}
        </div>
      </header>

      <section className="kpis">
        <div className="kpi">
          <span className="kpi-label">Devices</span>
          <span className="kpi-value">{devices.length}</span>
          <span className="kpi-note">{latestList.length} reporting</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">Avg temperature</span>
          <span className="kpi-value">{avg('temperature')}<small>°C</small></span>
          <span className="kpi-note">latest reading per device</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">Avg humidity</span>
          <span className="kpi-value">{avg('humidity')}<small>%</small></span>
          <span className="kpi-note">latest reading per device</span>
        </div>
        <div className={`kpi ${alerts ? 'kpi-alert' : ''}`}>
          <span className="kpi-label">Alerts</span>
          <span className="kpi-value">{alerts}</span>
          <span className="kpi-note">{alerts ? `▲ above ${HOT}°C` : `● all below ${HOT}°C`}</span>
        </div>
      </section>

      <h2>Devices</h2>
      <section className="devices">
        {devices.map((d) => {
          const r = latest(d.device_id)
          const temps = (byDevice[d.device_id] || []).slice(-12).map((x) => Number(x.temperature))
          return (
            <article className="device" key={d.device_id}>
              <div className="device-head">
                <div>
                  <h3>{d.name}</h3>
                  <span className="muted">{d.device_id} · {d.location}</span>
                </div>
                <Status temp={r ? Number(r.temperature) : null} />
              </div>

              <div className="readout">
                <div>
                  <span className="big">{r ? Number(r.temperature).toFixed(1) : '–'}</span>
                  <span className="unit">°C</span>
                </div>
                <div className="hum">
                  <span className="muted">Humidity</span>
                  <b>{r ? `${Number(r.humidity).toFixed(1)}%` : '–'}</b>
                </div>
              </div>

              <Sparkline values={temps} />
              <span className="muted small">
                {r ? `Updated ${timeAgo(r.recorded_at)}` : 'Abhi tak koi reading nahi'}
              </span>
            </article>
          )
        })}
      </section>

      <section className="bottom">
        <div className="panel">
          <h2>Add reading</h2>
          <form onSubmit={submit}>
            <label>
              Device
              <select value={form.device_id} onChange={(e) => setForm({ ...form, device_id: e.target.value })}>
                {devices.map((d) => (
                  <option key={d.device_id} value={d.device_id}>{d.name} ({d.device_id})</option>
                ))}
              </select>
            </label>
            <label>
              Temperature (°C)
              <input type="number" step="0.1" required placeholder="e.g. 30.5" value={form.temperature}
                onChange={(e) => setForm({ ...form, temperature: e.target.value })} />
            </label>
            <label>
              Humidity (%)
              <input type="number" step="0.1" required placeholder="e.g. 55" value={form.humidity}
                onChange={(e) => setForm({ ...form, humidity: e.target.value })} />
            </label>
            <button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save reading'}</button>
          </form>
        </div>

        <div className="panel">
          <h2>Recent readings</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Device</th><th>Temp</th><th>Humidity</th><th>Time (IST)</th></tr>
              </thead>
              <tbody>
                {readings.slice(0, 15).map((r) => (
                  <tr key={r.id}>
                    <td>{r.device_id}</td>
                    <td>
                      <span className={Number(r.temperature) > HOT ? 'temp temp-hot' : 'temp'}>
                        {Number(r.temperature) > HOT && '▲ '}{Number(r.temperature).toFixed(1)}°C
                      </span>
                    </td>
                    <td>{Number(r.humidity).toFixed(1)}%</td>
                    <td className="muted">{toIST(r.recorded_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {toast && <div className={`toast toast-${toast.type}`}>{toast.type === 'ok' ? '✓' : '✕'} {toast.text}</div>}
    </div>
  )
}
