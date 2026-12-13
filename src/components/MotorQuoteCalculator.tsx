import { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import workbookUrl from '../data/Perl-Finc-Motor-Pricing.xlsx?url';
import './MotorQuoteCalculator.css';

type Row = Record<string, string | number | null | undefined>;
type RateData = { comprehensive: Row[]; thirdParty: Row[]; addons: Row[]; classes: string[]; sourceNotes: Row[] };
const insurers = ['Definite Assurance', 'Kenya Orient Insurance', 'Monarch Insurance', 'Pioneer Insurance', 'Directline Assurance'];
const num = (v: unknown) => Number(v ?? 0);
const money = (v: number) => new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES', maximumFractionDigits: 2 }).format(v);
const clean = (v: unknown) => String(v ?? '').trim();
const rowsFrom = (sheet?: XLSX.WorkSheet): Row[] => sheet ? XLSX.utils.sheet_to_json<Row>(sheet, { defval: null }) : [];

export default function MotorQuoteCalculator() {
  const [rates, setRates] = useState<RateData | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [cover, setCover] = useState('Comprehensive');
  const [vehicleClass, setVehicleClass] = useState('Private car');
  const [sumInsured, setSumInsured] = useState('1800000');
  const [fleet, setFleet] = useState('Single');
  const [period, setPeriod] = useState('Annual');
  const [tonnage, setTonnage] = useState('0');
  const [passengers, setPassengers] = useState('0');
  const [addEP, setAddEP] = useState(true);
  const [addPVT, setAddPVT] = useState(true);
  const [commissionRate, setCommissionRate] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('');
  const [levyRate, setLevyRate] = useState('0.45');
  const [stampDuty, setStampDuty] = useState('40');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch(workbookUrl);
        if (!response.ok) throw new Error('Could not load the motor pricing workbook.');
        const workbook = XLSX.read(await response.arrayBuffer(), { type: 'array' });
        const classRows = rowsFrom(workbook.Sheets['Vehicle classes']);
        const data: RateData = {
          comprehensive: rowsFrom(workbook.Sheets['Comprehensive rates']),
          thirdParty: rowsFrom(workbook.Sheets['Third party rates']),
          addons: rowsFrom(workbook.Sheets['Add-on benefits']),
          classes: classRows.map(r => clean(r['Vehicle class'])).filter(Boolean),
          sourceNotes: rowsFrom(workbook.Sheets['Sources and notes']),
        };
        if (active) setRates(data);
      } catch (error) {
        if (active) setLoadError(error instanceof Error ? error.message : 'Workbook loading failed.');
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, []);

  const results = useMemo(() => {
    if (!rates) return [];
    const insured = num(sumInsured), tonnes = num(tonnage), seats = num(passengers);
    return insurers.map(insurer => {
      if (cover === 'Comprehensive') {
        const rateRow = rates.comprehensive.find(r =>
          clean(r.Insurer) === insurer && clean(r['Vehicle class']) === vehicleClass &&
          (clean(r['Single or fleet']) === fleet || clean(r['Single or fleet']) === 'Any') &&
          insured >= num(r['Sum insured from']) && insured <= num(r['Sum insured to'])
        );
        if (!rateRow) return { insurer, available: false, reason: 'No matching comprehensive rate in the workbook.' };
        let base = Math.max(insured * num(rateRow.Rate), num(rateRow['Minimum premium']));
        let ep = 0, pvt = 0, pll = 0;
        const insurerAddons = rates.addons.filter(r => clean(r.Insurer) === insurer && clean(r['Vehicle class']) === vehicleClass);
        const getAddon = (name: string) => insurerAddons.find(r => clean(r.Benefit).toLowerCase() === name.toLowerCase() && ['Comprehensive','Both'].includes(clean(r['Applies to'])));
        if (addEP) {
          const a = getAddon('Excess protector');
          if (a) ep = Math.max(insured * num(a.Rate), num(a.Minimum), num(a['Flat amount']));
          else if (clean(rateRow.Notes).toLowerCase().includes('includes excess protector')) ep = 0;
        }
        if (addPVT) {
          const a = getAddon('PVT');
          if (a) pvt = Math.max(insured * num(a.Rate), num(a.Minimum), num(a['Flat amount']));
          else if (clean(rateRow.Notes).toLowerCase().includes('includes pvt')) pvt = 0;
        }
        const liability = getAddon('PLL');
        if (liability && seats > 0) pll = num(liability['Per passenger']) * seats;
        const net = base + ep + pvt + pll;
        const commission = net * num(commissionRate) / 100;
        const levy = (net + commission) * num(levyRate) / 100;
        const total = net + commission + levy + num(stampDuty);
        const notes = [clean(rateRow.Notes), ep ? 'Excess protector separately charged' : '', pvt ? 'PVT separately charged' : ''].filter(Boolean).join(' · ');
        return { insurer, available: true, net, commission, margin: 0, levy, stamp: num(stampDuty), total, notes };
      }
      const rateRow = rates.thirdParty.find(r =>
        clean(r.Insurer) === insurer && clean(r['Vehicle class']) === vehicleClass &&
        clean(r.Period) === period &&
        (clean(r['Single or fleet']) === fleet || clean(r['Single or fleet']) === 'Any') &&
        (clean(r['Size basis']) === 'Any' ||
          (clean(r['Size basis']) === 'Tonnes' && tonnes >= num(r['Size from']) && tonnes <= num(r['Size to'])) ||
          (clean(r['Size basis']) === 'Passengers' && seats >= num(r['Size from']) && seats <= num(r['Size to'])))
      );
      if (!rateRow) return { insurer, available: false, reason: 'No matching third-party rate for this class, period and size band.' };
      const net = num(rateRow.Premium) + (tonnes * num(rateRow['Per tonne']));
      const clientPrice = sellingPrice.trim() ? num(sellingPrice) : net;
      const margin = clientPrice - net;
      const levy = (clientPrice) * num(levyRate) / 100;
      const total = clientPrice + levy + num(stampDuty);
      return { insurer, available: true, net, commission: 0, margin, levy, stamp: num(stampDuty), total, notes: clean(rateRow.Notes) || 'Third-party price from source matrix.' };
    });
  }, [rates, cover, vehicleClass, sumInsured, fleet, period, tonnage, passengers, addEP, addPVT, commissionRate, sellingPrice, levyRate, stampDuty]);

  if (loading) return <section className="panel"><p>Loading motor pricing workbook…</p></section>;
  if (loadError || !rates) return <section className="panel"><div className="alert error">{loadError || 'Motor rates unavailable.'} Check that the workbook is saved at src/data/Perl-Finc-Motor-Pricing.xlsx.</div></section>;

  return <div className="motor-pricing">
    <section className="panel">
      <div className="panel-heading"><div><h2>Motor quotation calculator</h2><p className="muted">Pricing reference loaded from Perl Finc's motor workbook.</p></div><span className="status status-pending">Reference rates</span></div>
      <div className="form-grid">
        <label>Cover type<select value={cover} onChange={e=>{setCover(e.target.value);setPeriod('Annual');}}><option>Comprehensive</option><option>Third party only</option></select></label>
        <label>Vehicle class<select value={vehicleClass} onChange={e=>setVehicleClass(e.target.value)}>{rates.classes.map(c=><option key={c}>{c}</option>)}</select></label>
        <label>Vehicle use<select value={fleet} onChange={e=>setFleet(e.target.value)}><option>Single</option><option>Fleet</option></select></label>
        {cover === 'Comprehensive' ? <label>Sum insured (KES)<input type="number" min="1" value={sumInsured} onChange={e=>setSumInsured(e.target.value)}/></label> : <>
          <label>Policy period<select value={period} onChange={e=>setPeriod(e.target.value)}><option>Annual</option><option>1 month (TOR)</option></select></label>
          <label>Tonnage (where applicable)<input type="number" min="0" step="0.01" value={tonnage} onChange={e=>setTonnage(e.target.value)}/></label>
          <label>Passenger capacity (where applicable)<input type="number" min="0" value={passengers} onChange={e=>setPassengers(e.target.value)}/></label>
          <label>Client selling price (KES)<input type="number" min="0" value={sellingPrice} onChange={e=>setSellingPrice(e.target.value)} placeholder="Leave blank to use net rate"/></label>
        </>}
        {cover === 'Comprehensive' && <div className="wide motor-checks"><label><input type="checkbox" checked={addEP} onChange={e=>setAddEP(e.target.checked)}/> Excess protector (if separately charged)</label><label><input type="checkbox" checked={addPVT} onChange={e=>setAddPVT(e.target.checked)}/> Political violence & terrorism (if separately charged)</label></div>}
        {cover === 'Comprehensive' && <label>Commission (%)<input type="number" min="0" max="100" step="0.01" value={commissionRate} onChange={e=>setCommissionRate(e.target.value)}/></label>}
        <label>Levy reference (%)<input type="number" min="0" step="0.01" value={levyRate} onChange={e=>setLevyRate(e.target.value)}/></label>
        <label>Stamp duty reference (KES)<input type="number" min="0" value={stampDuty} onChange={e=>setStampDuty(e.target.value)}/></label>
      </div>
      <p className="tiny muted">Source workbook charges are editable reference inputs only. Confirm current statutory treatment before issuing a live quotation. A missing rate is shown as unavailable, never estimated.</p>
    </section>
    <section className="panel">
      <div className="panel-heading"><div><h2>Insurer comparison</h2><p className="muted">Only matching insurer/class/cover rates are displayed.</p></div></div>
      <div className="table-wrap"><table><thead><tr><th>Insurer</th><th>Net premium</th><th>{cover==='Comprehensive'?'Commission':'Gross margin'}</th><th>Levy reference</th><th>Stamp duty</th><th>Indicative total</th></tr></thead><tbody>
        {results.map((r:any)=><tr key={r.insurer}><td><strong>{r.insurer}</strong></td>{r.available?<><td>{money(r.net)}</td><td>{money(cover==='Comprehensive'?r.commission:r.margin)}</td><td>{money(r.levy)}</td><td>{money(r.stamp)}</td><td><strong>{money(r.total)}</strong></td></>:<td colSpan={5}><span className="muted">{r.reason}</span></td>}</tr>)}
      </tbody></table></div>
      <p className="tiny muted">For third-party pricing, the difference between the client selling price and insurer net premium is shown as gross broker margin, not automatically labelled commission. Directline rates are net of commission per the workbook.</p>
      {results.some((r:any)=>r.available && r.notes) && <div className="motor-notes"><strong>Rate notes and exceptions</strong>{results.filter((r:any)=>r.available&&r.notes).map((r:any)=><p key={r.insurer}><b>{r.insurer}:</b> {r.notes}</p>)}</div>}
    </section>
    <section className="panel"><h3>Source workbook notes</h3>{rates.sourceNotes.map((r,i)=><p key={i}><strong>{clean(r.Source)}:</strong> {clean(r['What it holds'])}</p>)}</section>
  </div>;
}
