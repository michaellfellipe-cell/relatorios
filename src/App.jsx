import { useState, useRef, useEffect, useCallback } from 'react'

const MANAGER_KEY = 'mgr_name'

// ─── Number parser (handles both BR and EN decimal formats) ──────────────────
function parseNum(str) {
  if (!str && str !== 0) return NaN
  const clean = String(str).replace(/[R$\s]/g, '').trim()
  if (!clean || clean === '-' || clean === '') return NaN
  const lastComma = clean.lastIndexOf(',')
  const lastDot   = clean.lastIndexOf('.')
  if (lastComma > lastDot) {
    return parseFloat(clean.replace(/\./g, '').replace(',', '.'))
  } else {
    return parseFloat(clean.replace(/,/g, ''))
  }
}

// ─── CSV parser ───────────────────────────────────────────────────────────────
function splitCsvLine(line, sep) {
  const result = []
  let cur = '', inQ = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') { inQ = !inQ; continue }
    if (ch === sep && !inQ) { result.push(cur); cur = ''; continue }
    cur += ch
  }
  result.push(cur)
  return result
}

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/)
  if (lines.length < 2) return null

  let headerIdx = 0
  for (let i = 0; i < lines.length; i++) {
    const lower = lines[i].toLowerCase()
    if (lower.includes('alcance') || lower.includes('reach') ||
        lower.includes('campanha') || lower.includes('campaign')) {
      headerIdx = i; break
    }
  }

  const sep = lines[headerIdx].includes(';') ? ';' : ','
  const headers = lines[headerIdx].split(sep).map(h => h.replace(/^"|"$/g, '').trim())
  const rows = []

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line || line.startsWith('Relatório')) continue
    const cols = splitCsvLine(line, sep)
    if (cols.length < 3) continue
    const row = {}
    headers.forEach((h, idx) => { row[h] = (cols[idx] || '').trim() })
    rows.push(row)
  }

  return { headers, rows }
}

// ─── Column finder ────────────────────────────────────────────────────────────
function findCol(headers, candidates) {
  for (const c of candidates) {
    const found = headers.find(h => h.toLowerCase().includes(c.toLowerCase()))
    if (found) return found
  }
  return null
}

function sumCol(rows, colName) {
  if (!colName) return null
  let total = 0, found = false
  for (const row of rows) {
    const val = parseNum(row[colName])
    if (!isNaN(val)) { total += val; found = true }
  }
  return found ? total : null
}

function avgCol(rows, colName) {
  if (!colName) return null
  const vals = rows.map(r => parseNum(r[colName])).filter(v => !isNaN(v))
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null
}

function extractMetrics(headers, rows) {
  const reach      = findCol(headers, ['Alcance', 'Reach'])
  const spend      = findCol(headers, ['Valor usado', 'Valor gasto', 'Amount spent'])
  const ctr        = findCol(headers, ['CTR (taxa de cliques no link)', 'CTR (link click', 'CTR'])
  const linkClicks = findCol(headers, ['Cliques no link', 'Link clicks'])
  const results    = findCol(headers, ['Resultados', 'Results'])
  const costResult = findCol(headers, ['Custo por resultado', 'Custo por resultados', 'Cost per result'])
  const convMsg    = findCol(headers, ['Total de contatos por mensagem', 'Novos contatos de mensagem', 'Conversas iniciadas'])

  const reachVal      = sumCol(rows, reach)
  const spendVal      = sumCol(rows, spend)
  const ctrAvg        = avgCol(rows, ctr)
  const clicksVal     = sumCol(rows, linkClicks)
  const resultsVal    = sumCol(rows, results) ?? sumCol(rows, convMsg)
  const costResultRaw = sumCol(rows, costResult)
  const costResultVal = costResultRaw ?? (resultsVal && spendVal && resultsVal > 0
    ? spendVal / resultsVal : null)

  return { reachVal, spendVal, ctrAvg, clicksVal, resultsVal, costResultVal }
}

// ─── Formatters ───────────────────────────────────────────────────────────────
const fmtBRL = n => n != null
  ? 'R$' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  : '—'
const fmtNum = n => n != null ? Math.round(n).toLocaleString('pt-BR') : '—'
const fmtPct = n => n != null
  ? n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%'
  : '—'

// ─── Theme ────────────────────────────────────────────────────────────────────
const dark = window.matchMedia('(prefers-color-scheme: dark)').matches

const t = {
  bg:       dark ? '#111113' : '#f5f5f0',
  surface:  dark ? '#1c1c1f' : '#ffffff',
  border:   dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.10)',
  text:     dark ? '#e8e6f0' : '#1a1a1a',
  muted:    dark ? '#888' : '#666',
  faint:    dark ? '#555' : '#999',
  infoBg:   dark ? '#1a2535' : '#eff6ff',
  infoText: dark ? '#93c5fd' : '#1d4ed8',
  dangerBg: dark ? '#2d1515' : '#fef2f2',
  dangerTx: dark ? '#f87171' : '#b91c1c',
  codeBg:   dark ? '#0d0d10' : '#f8f8f5',
  accent:   dark ? '#e8e6f0' : '#1a1a1a',
  accentFg: dark ? '#111113' : '#ffffff',
  successBg: dark ? '#0f2318' : '#f0fdf4',
  successTx: dark ? '#4ade80' : '#166534',
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = {
  app:       { minHeight: '100vh', background: t.bg, color: t.text, paddingBottom: 60 },
  top:       { background: t.surface, borderBottom: `0.5px solid ${t.border}`, padding: '14px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'sticky', top: 0, zIndex: 10 },
  logo:      { fontWeight: 600, fontSize: 15, letterSpacing: '-0.3px' },
  wrap:      { maxWidth: 620, margin: '0 auto', padding: '28px 16px' },
  card:      { background: t.surface, border: `0.5px solid ${t.border}`, borderRadius: 12, padding: '20px', marginBottom: 16 },
  label:     { fontSize: 11, fontWeight: 600, color: t.muted, textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 8, display: 'block' },
  nameRow:   { display: 'flex', alignItems: 'center', gap: 10 },
  nameDisp:  { fontSize: 15, fontWeight: 500, flex: 1 },
  editBtn:   { fontSize: 12, color: t.infoText, background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px' },
  input:     { flex: 1, border: `0.5px solid ${t.border}`, borderRadius: 8, padding: '9px 12px', fontSize: 14, background: t.surface, color: t.text, outline: 'none', width: '100%' },
  saveBtn:   { background: t.accent, color: t.accentFg, border: 'none', borderRadius: 8, padding: '9px 18px', fontSize: 13, fontWeight: 600, cursor: 'pointer' },
  drop:      (drag) => ({ border: `2px dashed ${drag ? t.infoText : t.border}`, borderRadius: 12, padding: '40px 24px', textAlign: 'center', cursor: 'pointer', background: drag ? t.infoBg : 'transparent', transition: 'all .15s' }),
  dropIcon:  { fontSize: 28, marginBottom: 10 },
  dropTitle: { fontSize: 14, fontWeight: 500, marginBottom: 4 },
  dropSub:   { fontSize: 12, color: t.muted },
  hint:      { fontSize: 11, color: t.faint, marginTop: 14, lineHeight: 1.7 },
  errorBox:  { background: t.dangerBg, color: t.dangerTx, border: `0.5px solid ${t.dangerTx}30`, borderRadius: 8, padding: '10px 14px', fontSize: 13, marginTop: 12 },
  reportBox: { background: t.codeBg, border: `0.5px solid ${t.border}`, borderRadius: 8, padding: '20px', fontFamily: 'monospace', fontSize: 14, lineHeight: 1.9, whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: t.text },
  copyBtn:   (ok) => ({ width: '100%', marginTop: 14, padding: '12px', background: ok ? t.successBg : t.accent, color: ok ? t.successTx : t.accentFg, border: 'none', borderRadius: 8, fontSize: 14, fontWeight: 600, cursor: 'pointer', transition: 'all .2s' }),
  resetBtn:  { width: '100%', marginTop: 8, padding: '10px', background: 'transparent', color: t.muted, border: `0.5px solid ${t.border}`, borderRadius: 8, fontSize: 13, cursor: 'pointer' },
  fileTag:   { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: t.infoText, background: t.infoBg, padding: '4px 10px', borderRadius: 20, marginTop: 2 },
  row:       { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
}

// ─── App ─────────────────────────────────────────────────────────────────────
export default function App() {
  const [managerName, setManagerName] = useState('Michaël Costa Tráfego Pago')
  const [editingName, setEditingName] = useState(false)
  const [tempName, setTempName] = useState('')
  const [drag, setDrag] = useState(false)
  const [metrics, setMetrics] = useState(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [fileName, setFileName] = useState('')
  const fileRef = useRef()

  useEffect(() => {
    const saved = localStorage.getItem(MANAGER_KEY)
    if (saved) setManagerName(saved)
  }, [])

  const saveName = (name) => {
    setManagerName(name)
    localStorage.setItem(MANAGER_KEY, name)
    setEditingName(false)
  }

  const processFile = useCallback((file) => {
    if (!file) return
    setError(''); setMetrics(null); setFileName(file.name)
    const reader = new FileReader()
    reader.onload = (e) => {
      const parsed = parseCsv(e.target.result)
      if (!parsed) { setError('Não foi possível ler o CSV. Tente exportar novamente do Meta Ads.'); return }
      const m = extractMetrics(parsed.headers, parsed.rows)
      if (m.spendVal == null && m.reachVal == null) {
        setError('Colunas não reconhecidas. Certifique-se de exportar o CSV padrão do Gerenciador de Anúncios.')
        return
      }
      setMetrics(m)
    }
    reader.readAsText(file, 'UTF-8')
  }, [])

  const onDrop = (e) => {
    e.preventDefault(); setDrag(false)
    processFile(e.dataTransfer.files[0])
  }

  const reportText = metrics ? `📊 Relatório de Desempenho - ${managerName} 📊

Olá, segue o resumo do desempenho de todo o período. Confira os resultados:

🔹 Conversas Iniciadas: ${metrics.resultsVal != null ? Math.round(metrics.resultsVal) : '—'}
🔹 Custo por Conversas Iniciadas: ${fmtBRL(metrics.costResultVal)}
🔹 CTR (Taxa de Cliques): ${fmtPct(metrics.ctrAvg)}
🔹 Cliques no Anúncio: ${fmtNum(metrics.clicksVal)}
🔹 Alcance: ${fmtNum(metrics.reachVal)}
🔹 Valor Gasto: ${fmtBRL(metrics.spendVal)}` : ''

  const copyText = () => {
    navigator.clipboard.writeText(reportText).then(() => {
      setCopied(true); setTimeout(() => setCopied(false), 2000)
    })
  }

  return (
    <div style={s.app}>
      <div style={s.top}>
        <span style={s.logo}>📊 Gerador de Relatórios · Meta Ads</span>
      </div>

      <div style={s.wrap}>

        {/* Manager name */}
        <div style={s.card}>
          <span style={s.label}>Seu nome / marca</span>
          {editingName ? (
            <div style={s.nameRow}>
              <input
                style={s.input}
                value={tempName}
                onChange={e => setTempName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && saveName(tempName)}
                autoFocus
              />
              <button style={s.saveBtn} onClick={() => saveName(tempName)}>Salvar</button>
            </div>
          ) : (
            <div style={s.nameRow}>
              <span style={s.nameDisp}>{managerName}</span>
              <button style={s.editBtn} onClick={() => { setTempName(managerName); setEditingName(true) }}>✏️ Editar</button>
            </div>
          )}
        </div>

        {/* Upload */}
        {!metrics && (
          <div style={s.card}>
            <span style={s.label}>CSV do Meta Ads</span>
            <div
              style={s.drop(drag)}
              onDragOver={e => { e.preventDefault(); setDrag(true) }}
              onDragLeave={() => setDrag(false)}
              onDrop={onDrop}
              onClick={() => fileRef.current.click()}
            >
              <div style={s.dropIcon}>📂</div>
              <p style={s.dropTitle}>Arraste o CSV aqui ou clique para selecionar</p>
              <p style={s.dropSub}>Exportado do Gerenciador de Anúncios do Meta</p>
            </div>
            <input
              ref={fileRef} type="file" accept=".csv"
              style={{ display: 'none' }}
              onChange={e => processFile(e.target.files[0])}
            />
            {error && <div style={s.errorBox}>{error}</div>}
            <p style={s.hint}>
              Como exportar: Gerenciador de Anúncios → selecione o período →
              botão <strong>Exportar</strong> → Exportar tabela (CSV)
            </p>
          </div>
        )}

        {/* Report */}
        {metrics && (
          <div style={s.card}>
            <div style={s.row}>
              <span style={s.label}>Relatório gerado</span>
              {fileName && <span style={s.fileTag}>📄 {fileName}</span>}
            </div>
            <div style={s.reportBox}>{reportText}</div>
            <button style={s.copyBtn(copied)} onClick={copyText}>
              {copied ? '✅ Copiado!' : '⎘ Copiar relatório'}
            </button>
            <button style={s.resetBtn} onClick={() => { setMetrics(null); setFileName(''); setError('') }}>
              ↩ Carregar outro CSV
            </button>
          </div>
        )}

      </div>
    </div>
  )
}
