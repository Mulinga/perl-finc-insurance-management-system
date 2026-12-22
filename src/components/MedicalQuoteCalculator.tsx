import { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import medicalPricingUrl from '../data/Perl-Finc-Medical-Pricing.xlsx?url';
import { jsPDF } from 'jspdf';
import QuickClientForm from './QuickClientForm';

type Rate = {
  Insurer: string; Product: string; Plan: string; Benefit: string;
  'Limit (KES)': number; Basis: string; Member: string;
  'Age from': number; 'Age to': number; 'Family size': string;
  'Only with inpatient limit': string; 'Annual premium (KES)': number;
  Notes?: string; 'Rate card date'?: string;
};

type MedicalResult = {
  insurer: string; product: string; plan: string; rateDate: string;
  status: 'available' | 'referral' | 'unavailable';
  reason: string;
  inpatient: number; outpatient: number; maternity: number;
  dental: number; optical: number; beforeLevies: number;
  levies: number; stampDuty: number; total: number; notes: string[];
};

const GREEN = [23, 79, 62] as const;
const CREAM = [244, 241, 233] as const;
const money = (v: number) => new Intl.NumberFormat('en-KE', {
  style: 'currency', currency: 'KES', maximumFractionDigits: 2,
}).format(v);
const num = (v: unknown) => Number(v ?? 0);
const familyCode = (spouse: boolean, children: number) =>
  `M${spouse ? '+1' : ''}${children ? `+${children}` : ''}`;

function findRate(
  rates: Rate[], product: string, plan: string, benefit: string,
  limit: number, member: string, age: number, family: string,
  inpatientLimit: number, basis?: string,
): Rate | undefined {
  return rates.find(r =>
    r.Product === product && r.Plan === plan && r.Benefit === benefit &&
    num(r['Limit (KES)']) === limit && r.Member === member &&
    age >= num(r['Age from']) && age <= num(r['Age to']) &&
    (r['Family size'] === 'Any' || r['Family size'] === family) &&
    (r['Only with inpatient limit'] === 'Any' ||
      num(r['Only with inpatient limit']) === inpatientLimit) &&
    (!basis || r.Basis === basis)
  );
}

function calculateProduct(
  rates: Rate[], product: string, plan: string, principalAge: number,
  spouseAge: number | null, children: number, inpatientLimit: number,
  outpatientLimit: number, outpatientBasis: string, maternityLimit: number,
  dentalLimit: number, opticalLimit: number, family: string,
): MedicalResult {
  const sample = rates.find(r => r.Product === product && r.Plan === plan);
  const result: MedicalResult = {
    insurer: sample?.Insurer || '', product, plan,
    rateDate: sample?.['Rate card date'] || '',
    status: 'unavailable', reason: '', inpatient: 0, outpatient: 0,
    maternity: 0, dental: 0, optical: 0, beforeLevies: 0,
    levies: 0, stampDuty: 0, total: 0, notes: [],
  };
  const addNotes = (r?: Rate) => {
    if (r?.Notes && !result.notes.includes(r.Notes)) result.notes.push(r.Notes);
  };

  const memberRows = (benefit: string, limit: number, age: number, member: string) =>
    findRate(rates, product, plan, benefit, limit, member, age, family, inpatientLimit);

  const principalIP = memberRows('Inpatient', inpatientLimit, principalAge, 'Principal');
  if (!principalIP) {
    result.reason = 'Inpatient limit or principal age is not covered by this plan.';
    return result;
  }
  result.inpatient += num(principalIP['Annual premium (KES)']); addNotes(principalIP);

  if (spouseAge !== null) {
    const spouseIP = memberRows('Inpatient', inpatientLimit, spouseAge, 'Spouse');
    if (!spouseIP) {
      result.reason = 'Spouse age is outside this plan’s available rate bands.';
      return result;
    }
    result.inpatient += num(spouseIP['Annual premium (KES)']); addNotes(spouseIP);
  }
  if (children > 0) {
    const childIP = memberRows('Inpatient', inpatientLimit, 10, 'Child');
    if (!childIP) {
      result.reason = 'Child rate is not available for this plan.';
      return result;
    }
    result.inpatient += children * num(childIP['Annual premium (KES)']); addNotes(childIP);
  }

  if (outpatientLimit > 0) {
    const familyRate = findRate(rates, product, plan, 'Outpatient', outpatientLimit,
      'Family', principalAge, family, inpatientLimit, outpatientBasis);
    if (familyRate) {
      result.outpatient = num(familyRate['Annual premium (KES)']); addNotes(familyRate);
    } else {
      const people: Array<[string, number, number]> = [
        ['Principal', principalAge, 1],
        ...(spouseAge !== null ? [['Spouse', spouseAge, 1] as [string, number, number]] : []),
        ...(children > 0 ? [['Child', 10, children] as [string, number, number]] : []),
      ];
      let found = true;
      for (const [member, age, count] of people) {
        const r = memberRows('Outpatient', outpatientLimit, age, member);
        if (!r) { found = false; break; }
        result.outpatient += count * num(r['Annual premium (KES)']); addNotes(r);
      }
      if (!found) {
        result.reason = 'The selected outpatient limit is not available for this family composition.';
        return result;
      }
    }
  }

  if (maternityLimit > 0) {
    const maternity = findRate(rates, product, plan, 'Maternity', maternityLimit,
      'Family', principalAge, family, inpatientLimit);
    if (!maternity) {
      result.reason = 'The selected maternity benefit is not offered with this plan/limit.';
      return result;
    }
    result.maternity = num(maternity['Annual premium (KES)']); addNotes(maternity);
  }

  const coveredPeople: Array<[number, number]> = [
    [principalAge, 1],
    ...(spouseAge !== null ? [[spouseAge, 1] as [number, number]] : []),
    ...(children > 0 ? [[10, children] as [number, number]] : []),
  ];

  if (dentalLimit > 0) {
    for (const [age, count] of coveredPeople) {
      const dental = findRate(rates, product, plan, 'Dental', dentalLimit,
        'Person', age, family, inpatientLimit);
      if (!dental) {
        result.reason = 'The selected dental limit is not offered for every covered member age.';
        return result;
      }
      result.dental += num(dental['Annual premium (KES)']) * count;
      addNotes(dental);
    }
  }

  if (opticalLimit > 0) {
    for (const [age, count] of coveredPeople) {
      const optical = findRate(rates, product, plan, 'Optical', opticalLimit,
        'Person', age, family, inpatientLimit);
      if (!optical) {
        result.reason = 'The selected optical limit is not offered for every covered member age.';
        return result;
      }
      result.optical += num(optical['Annual premium (KES)']) * count;
      addNotes(optical);
    }
  }

  if (maternityLimit > 0 && product === 'Old Mutual Afya Imara') {
    result.status = 'referral';
    result.reason = 'The workbook notes that Old Mutual lists maternity rates but excludes them from its own total. Confirm treatment with Old Mutual before quoting.';
    return result;
  }

  result.beforeLevies = result.inpatient + result.outpatient + result.maternity +
    result.dental + result.optical;
  result.levies = result.beforeLevies * 0.0045;
  result.stampDuty = 40;
  result.total = result.beforeLevies + result.levies + result.stampDuty;
  result.status = 'available';
  result.reason = 'Indicative rate found; subject to insurer confirmation.';
  return result;
}

async function imageToDataUrl(path: string): Promise<string | null> {
  try {
    const response = await fetch(path);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch { return null; }
}

async function createMedicalPdf(
  client: { name: string; phone: string; email?: string | null },
  reference: string, results: MedicalResult[], selected: string[],
  commissions: Record<string, string>,
  details: { principalAge: number; spouseAge: number | null; children: number;
    family: string; inpatientLimit: number; outpatientLimit: number;
    outpatientBasis: string; maternityLimit: number; dentalLimit: number; opticalLimit: number },
) {
  const options = results.filter(r => r.status === 'available' &&
    selected.includes(`${r.product}::${r.plan}`));
  if (!options.length) throw new Error('Select at least one available plan.');
  const doc = new jsPDF();
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  const m = 15;
  const logo = await imageToDataUrl('/assets/images/perl-finc-logo.png');

  doc.setFillColor(...GREEN); doc.rect(0, 0, w, 48, 'F');
  doc.setFillColor(255,255,255); doc.roundedRect(m, 6, 43, 36, 2, 2, 'F');
  if (logo) doc.addImage(logo, 'PNG', m + 2, 8, 39, 32, undefined, 'FAST');
  doc.setTextColor(255,255,255); doc.setFont('helvetica','bold');
  doc.setFontSize(12); doc.text('MEDICAL INSURANCE', w - m, 17, { align:'right' });
  doc.setFontSize(10); doc.text('COMPARATIVE QUOTATION', w - m, 25, { align:'right' });
  doc.setFont('helvetica','normal'); doc.setFontSize(8);
  doc.text('Trusted Finance. Timeless values', w - m, 33, { align:'right' });

  let y = 59;
  const heading = (s: string) => {
    doc.setTextColor(...GREEN); doc.setFont('helvetica','bold');
    doc.setFontSize(11); doc.text(s, m, y); y += 7;
  };
  const line = (label: string, value: string) => {
    doc.setTextColor(55,65,60); doc.setFontSize(8);
    doc.setFont('helvetica','bold'); doc.text(`${label}:`, m, y);
    doc.setFont('helvetica','normal'); doc.text(value, m + 42, y); y += 5;
  };
  heading('Quotation details');
  line('Reference', reference);
  line('Date', new Date().toLocaleDateString('en-KE'));
  line('Client', client.name);
  line('Phone', client.phone || 'Not provided');
  line('Email', client.email || 'Not provided');
  y += 3; heading('Family and benefits requested');
  line('Principal age', String(details.principalAge));
  line('Spouse age', details.spouseAge === null ? 'Not included' : String(details.spouseAge));
  line('Children', String(details.children));
  line('Family composition', details.family);
  line('Inpatient limit', money(details.inpatientLimit));
  line('Outpatient limit', details.outpatientLimit ? `${money(details.outpatientLimit)} (${details.outpatientBasis})` : 'Not selected');
  line('Maternity limit', details.maternityLimit ? money(details.maternityLimit) : 'Not selected');
  line('Dental limit per person', details.dentalLimit ? money(details.dentalLimit) : 'Not selected');
  line('Optical limit per person', details.opticalLimit ? money(details.opticalLimit) : 'Not selected');
  y += 4; heading('Comparative premiums');

  const cols = [
    { title: 'Insurer / plan', width: 43 },
    { title: 'Inpatient', width: 21 },
    { title: 'Outpatient', width: 21 },
    { title: 'Maternity', width: 17 },
    { title: 'Dental', width: 15 },
    { title: 'Optical', width: 15 },
    { title: 'Commission', width: 23 },
    { title: 'Customer total', width: 25 },
  ];
  const rowH = 13;
  const drawRow = (values: string[], header = false, bold = false) => {
    if (y + rowH > h - 38) { doc.addPage(); y = 20; }
    let x = m;
    values.forEach((v, i) => {
      const cw = cols[i].width;
      if (header) { doc.setFillColor(...GREEN); doc.setTextColor(255,255,255); }
      else { doc.setFillColor(...CREAM); doc.setTextColor(45,55,50); }
      doc.rect(x,y,cw,rowH,'F'); doc.setDrawColor(220,226,221); doc.rect(x,y,cw,rowH);
      doc.setFont('helvetica', header || bold ? 'bold' : 'normal');
      doc.setFontSize(6.8);
      const lines = doc.splitTextToSize(v, cw - 3);
      doc.text(lines.slice(0,2), x + 1.5, y + (lines.length > 1 ? 4 : 8));
      x += cw;
    });
    y += rowH;
  };
  drawRow(cols.map(c=>c.title), true);
  options.forEach(r => drawRow([
    `${r.insurer}\n${r.plan}`,
    money(r.inpatient), money(r.outpatient), money(r.maternity),
    money(r.dental), money(r.optical),
    money(r.beforeLevies * num(commissions[r.product + '::' + r.plan]) / 100),
    money(r.total + r.beforeLevies * num(commissions[r.product + '::' + r.plan]) / 100),
  ], false, true));

  y += 5;
  if (y > h - 65) { doc.addPage(); y = 20; }
  heading('Important information');
  const notes = [
    'Premiums are indicative and based on the supplied insurer rate cards. The rate card dates are shown with each option.',
    'Final terms, benefits, exclusions, waiting periods, co-payments and acceptance are subject to the insurer’s current underwriting rules and policy wording.',
    'The workbook applies a 0.45% levy and KES 40 stamp duty. These are reproduced as workbook reference values and should be confirmed before payment or policy issuance.',
    'Children are priced using the workbook child rate; the workbook notes that the assumed child age is under 18, with APA stating up to age 20.',
    'This comparison is not evidence of insurance cover or policy activation. Cover begins only after insurer acceptance and issuance.',
  ];
  doc.setFont('helvetica','normal'); doc.setFontSize(7.5); doc.setTextColor(65,70,65);
  notes.forEach(n => {
    const lines = doc.splitTextToSize(`• ${n}`, w - m*2);
    if (y + lines.length*4 > h - 24) { doc.addPage(); y = 20; }
    doc.text(lines,m,y); y += lines.length*4 + 2;
  });
  y += 3; doc.setFont('helvetica','bold'); doc.setTextColor(...GREEN);
  doc.setFontSize(8); doc.text('Prepared by Perl Finc Solutions Ltd & Insurance Agency',m,y);
  const pages = doc.getNumberOfPages();
  for(let p=1;p<=pages;p++){
    doc.setPage(p); doc.setDrawColor(210,220,213); doc.line(m,h-14,w-m,h-14);
    doc.setFont('helvetica','normal'); doc.setFontSize(7); doc.setTextColor(110,115,110);
    doc.text('Perl Finc | Medical comparative quotation',m,h-8);
    doc.text(`Page ${p} of ${pages}`,w-m,h-8,{align:'right'});
  }
  doc.save(`${reference}-Medical-Comparison.pdf`);
}

export default function MedicalQuoteCalculator() {
  const [rates,setRates] = useState<Rate[]>([]);
  const [clients,setClients] = useState<Array<{id:string;name:string;phone:string;email?:string|null}>>([]);
  const [showNewClient,setShowNewClient] = useState(false);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [clientId,setClientId] = useState('');
  const [principalAge,setPrincipalAge] = useState('41');
  const [includeSpouse,setIncludeSpouse] = useState(true);
  const [spouseAge,setSpouseAge] = useState('38');
  const [children,setChildren] = useState('2');
  const [inpatientLimit,setInpatientLimit] = useState('5000000');
  const [outpatientLimit,setOutpatientLimit] = useState('150000');
  const [outpatientBasis,setOutpatientBasis] = useState('Per person');
  const [maternityLimit,setMaternityLimit] = useState('0');
  const [dentalLimit,setDentalLimit] = useState('0');
  const [opticalLimit,setOpticalLimit] = useState('0');
  const [results,setResults] = useState<MedicalResult[]>([]);
  const [selected,setSelected] = useState<string[]>([]);
  const [reference,setReference] = useState('');
  const [commissions,setCommissions] = useState<Record<string,string>>({});

  useEffect(()=>{
    (async()=>{
      try{
        const [response, clientResponse] = await Promise.all([
          fetch(medicalPricingUrl),
          import('../lib/supabase').then(({supabase})=>supabase.from('clients')
            .select('id,client_type,first_name,last_name,company_name,phone,email')
            .order('created_at',{ascending:false})),
        ]);
        if(!response.ok) throw new Error('Medical pricing workbook could not be loaded. Check src/data/Perl-Finc-Medical-Pricing.xlsx.');
        const buffer=await response.arrayBuffer();
        const book=XLSX.read(buffer,{type:'array'});
        const sheet=book.Sheets['Rates'];
        if(!sheet) throw new Error('The workbook does not contain the Rates sheet.');
        setRates(XLSX.utils.sheet_to_json<Rate>(sheet,{defval:''}));
        if(clientResponse.error) throw new Error(clientResponse.error.message);
        setClients((clientResponse.data||[]).map((c:any)=>({
          id:c.id,
          name:c.client_type==='corporate'?c.company_name||'Corporate client':
            [c.first_name,c.last_name].filter(Boolean).join(' ')||'Individual client',
          phone:c.phone||'',email:c.email,
        })));
      }catch(e){setError(e instanceof Error?e.message:'Unable to initialise medical calculator.');}
      finally{setLoading(false);}
    })();
  },[]);

  const client=clients.find(c=>c.id===clientId);
  const family=familyCode(includeSpouse,num(children));
  const availableLimitOptions=(benefit:string)=>[...new Set(rates
    .filter(r=>r.Benefit===benefit).map(r=>num(r['Limit (KES)']))
    .filter(n=>n>0))].sort((a,b)=>a-b);

  function compare(){
    setError('');setNotice('');
    const pa=num(principalAge), sa=includeSpouse?num(spouseAge):null, kids=num(children), ip=num(inpatientLimit);
    if(pa<1||pa>120){setError('Enter a valid principal age.');return;}
    if(sa!==null&&(sa<1||sa>120)){setError('Enter a valid spouse age.');return;}
    if(kids<0||kids>20){setError('Enter a valid number of children.');return;}
    const productPlans=[...new Map(rates.filter(r=>r.Benefit==='Inpatient'&&num(r['Limit (KES)'])===ip)
      .map(r=>[`${r.Product}::${r.Plan}`,{product:r.Product,plan:r.Plan}])).values()];
    const calculated=productPlans.map(p=>calculateProduct(rates,p.product,p.plan,pa,sa,kids,ip,
      num(outpatientLimit),outpatientBasis,num(maternityLimit),num(dentalLimit),num(opticalLimit),family));
    setResults(calculated);
    setCommissions(Object.fromEntries(calculated.map(r=>[r.product + '::' + r.plan,'0'])));
    setSelected(calculated.filter(r=>r.status==='available').map(r=>`${r.product}::${r.plan}`));
    setReference(`PFM-${new Date().toISOString().slice(0,10).replaceAll('-','')}-${Math.floor(1000+Math.random()*9000)}`);
  }

  async function download(){
    if(!client||!reference){setError('Select a client and run the comparison first.');return;}
    try{
      await createMedicalPdf(client,reference,results,selected,commissions,{
        principalAge:num(principalAge),spouseAge:includeSpouse?num(spouseAge):null,
        children:num(children),family,inpatientLimit:num(inpatientLimit),
        outpatientLimit:num(outpatientLimit),outpatientBasis,
        maternityLimit:num(maternityLimit),dentalLimit:num(dentalLimit),opticalLimit:num(opticalLimit),
      });
      setNotice('Medical comparative quotation PDF downloaded.');setError('');
    }catch(e){setError(e instanceof Error?e.message:'Unable to generate PDF.');}
  }

  if(loading)return <section className="panel">Loading medical pricing workbook and clients…</section>;
  if(error&&rates.length===0)return <section className="panel"><h2>Medical calculator unavailable</h2><p className="alert error">{error}</p></section>;

  return <div className="stack">
    <section className="panel">
      <div className="panel-heading"><div><h2>Medical comparative quotation calculator</h2>
        <p className="muted">Compare medical plans using the supplied insurer pricing workbook.</p></div>
        <span className="status status-active">Workbook connected · {rates.length} rates</span></div>
      {error&&<p className="alert error">{error}</p>}{notice&&<p className="alert success">{notice}</p>}
      <div className="form-grid">
        <label className="wide">Client *
          <select value={clientId} onChange={e=>{ if(e.target.value==='__new__'){setShowNewClient(true);setClientId('');} else {setClientId(e.target.value);setShowNewClient(false);} }}><option value="">Select a client</option>
            {clients.map(c=><option key={c.id} value={c.id}>{c.name} — {c.phone}</option>)}<option value="__new__">＋ Add a new client…</option></select>
        </label>
        {showNewClient&&<QuickClientForm onCancel={()=>setShowNewClient(false)} onCreated={c=>{
          const name=c.client_type==='corporate'?(c.company_name||'Corporate client'):[c.first_name,c.last_name].filter(Boolean).join(' ');
          setClients(cur=>[{id:c.id,name,phone:c.phone,email:c.email},...cur]);setClientId(c.id);setShowNewClient(false);}}/>}
        <label>Principal age *<input type="number" min="1" max="120" value={principalAge} onChange={e=>setPrincipalAge(e.target.value)}/></label>
        <label>Include spouse
          <select value={includeSpouse?'yes':'no'} onChange={e=>setIncludeSpouse(e.target.value==='yes')}>
            <option value="yes">Yes</option><option value="no">No</option></select>
        </label>
        {includeSpouse&&<label>Spouse age *<input type="number" min="1" max="120" value={spouseAge} onChange={e=>setSpouseAge(e.target.value)}/></label>}
        <label>Number of children<input type="number" min="0" max="20" value={children} onChange={e=>setChildren(e.target.value)}/></label>
        <label>Inpatient limit (KES) *
          <select value={inpatientLimit} onChange={e=>setInpatientLimit(e.target.value)}>
            {availableLimitOptions('Inpatient').map(v=><option key={v} value={v}>{money(v)}</option>)}
          </select>
        </label>
        <label>Outpatient limit (KES)
          <select value={outpatientLimit} onChange={e=>setOutpatientLimit(e.target.value)}>
            <option value="0">None</option>{availableLimitOptions('Outpatient').map(v=><option key={v} value={v}>{money(v)}</option>)}
          </select>
        </label>
        <label>Outpatient basis
          <select value={outpatientBasis} onChange={e=>setOutpatientBasis(e.target.value)}>
            <option>Per person</option><option>Per family</option>
          </select>
        </label>
        <label>Maternity limit (KES)
          <select value={maternityLimit} onChange={e=>setMaternityLimit(e.target.value)}>
            <option value="0">None</option>{availableLimitOptions('Maternity').map(v=><option key={v} value={v}>{money(v)}</option>)}
          </select>
        </label>
        <label>Dental limit per person (KES)
          <select value={dentalLimit} onChange={e=>setDentalLimit(e.target.value)}>
            <option value="0">None</option>{availableLimitOptions('Dental').map(v=><option key={v} value={v}>{money(v)}</option>)}
          </select>
        </label>
        <label>Optical limit per person (KES)
          <select value={opticalLimit} onChange={e=>setOpticalLimit(e.target.value)}>
            <option value="0">None</option>{availableLimitOptions('Optical').map(v=><option key={v} value={v}>{money(v)}</option>)}
          </select>
        </label>
      </div>
      <div className="form-actions"><button className="btn primary" onClick={compare}>Compare medical plans</button></div>
    </section>
    {results.length>0&&<section className="panel">
      <div className="panel-heading"><div><h2>Medical plan comparison</h2><p className="muted">Reference: {reference} · Family: {family}</p></div></div>
      <div className="table-wrap"><table><thead><tr>
        <th>Include</th><th>Insurer / product</th><th>Plan</th><th>Inpatient</th><th>Outpatient</th><th>Maternity</th><th>Dental</th><th>Optical</th><th>Commission (%)</th><th>Customer total</th><th>Rate card</th><th>Status</th>
      </tr></thead><tbody>{results.map(r=><tr key={`${r.product}::${r.plan}`}>
        <td><input type="checkbox" disabled={r.status!=='available'} checked={selected.includes(`${r.product}::${r.plan}`)}
          onChange={e=>setSelected(s=>e.target.checked?[...s,`${r.product}::${r.plan}`]:s.filter(x=>x!==`${r.product}::${r.plan}`))}/></td>
        <td>{r.insurer}<br/><span className="muted">{r.product}</span></td><td>{r.plan}</td>
        <td>{r.inpatient?money(r.inpatient):'—'}</td><td>{r.outpatient?money(r.outpatient):'—'}</td>
        <td>{r.maternity?money(r.maternity):'—'}</td><td>{r.dental?money(r.dental):'—'}</td><td>{r.optical?money(r.optical):'—'}</td>
        <td>{r.status==='available'?<input type="number" min="0" max="100" step="0.01" aria-label={'Commission percentage for ' + r.product + ' ' + r.plan} style={{width:82}} value={commissions[r.product + '::' + r.plan]??'0'} onChange={e=>setCommissions(current=>({...current,[r.product + '::' + r.plan]:e.target.value}))}/>: '—'}</td>
        <td>{r.status==='available'?money(r.total+r.beforeLevies*num(commissions[r.product + '::' + r.plan])/100):'—'}</td><td>{r.rateDate||'—'}</td>
        <td>{r.status==='available'?'Available':r.reason}</td>
      </tr>)}</tbody></table></div>
      <div className="stack">{results.filter(r=>r.status!=='available').map(r=><p className="tiny muted" key={`${r.product}${r.plan}`}><strong>{r.product} — {r.plan}:</strong> {r.reason}</p>)}</div>
      <div className="form-actions"><button className="btn primary" disabled={!client||!selected.length} onClick={download}>↓ Download customer PDF</button></div>
      <p className="tiny muted">Rates are drawn from the workbook and retain their source dates. Premiums are indicative and subject to insurer confirmation, underwriting and current terms.</p>
    </section>}
  </div>;
}
