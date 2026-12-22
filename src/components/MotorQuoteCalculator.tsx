
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { jsPDF } from 'jspdf';
import {
  loadMotorPricing,
  type PricingRow,
} from '../lib/pricingWorkbooks';
import { supabase } from '../lib/supabase';
import QuickClientForm from './QuickClientForm';

type Client = {
  id: string;
  client_type: string;
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
  phone: string;
  email?: string | null;
};

type QuoteResult = {
  insurer: string;
  status: 'available' | 'referral' | 'not-offered' | 'internal';
  message: string;
  basePremium: number;
  excessProtector: number;
  pvt: number;
  pll: number;
  levies: number;
  stampDuty: number;
  total: number;
  notes: string[];
};

const INSURERS = [
  'Definite Assurance',
  'Kenya Orient Insurance',
  'Monarch Insurance',
  'Pioneer Insurance',
  'Directline Assurance',
];

const money = (amount: number) =>
  new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency: 'KES',
    maximumFractionDigits: 2,
  }).format(amount);

const number = (value: unknown) => Number(value || 0);

function getClientName(client: Client) {
  return client.client_type === 'corporate'
    ? client.company_name || 'Corporate client'
    : [client.first_name, client.last_name].filter(Boolean).join(' ') ||
        'Individual client';
}

function matchesBand(
  row: PricingRow,
  value: number,
  fromKey: string,
  toKey: string,
) {
  return value >= number(row[fromKey]) && value <= number(row[toKey]);
}

function getAddOn(
  rows: PricingRow[],
  insurer: string,
  vehicleClass: string,
  benefit: string,
  sumInsured: number,
) {
  return rows.find(
    (row) =>
      row['Insurer'] === insurer &&
      row['Vehicle class'] === vehicleClass &&
      row['Benefit'] === benefit &&
      matchesBand(row, sumInsured, 'Sum insured from', 'Sum insured to'),
  );
}

function calculateComprehensive(
  insurer: string,
  vehicleClass: string,
  fleet: string,
  sumInsured: number,
  comprehensiveRows: PricingRow[],
  addOnRows: PricingRow[],
): QuoteResult {
  const result: QuoteResult = {
    insurer,
    status: 'not-offered',
    message: 'No matching comprehensive rate found.',
    basePremium: 0,
    excessProtector: 0,
    pvt: 0,
    pll: 0,
    levies: 0,
    stampDuty: 0,
    total: 0,
    notes: [],
  };

  const rate = comprehensiveRows.find((row) => {
    const fleetMatch =
      row['Single or fleet'] === 'Any' ||
      row['Single or fleet'] === fleet;

    return (
      row['Insurer'] === insurer &&
      row['Vehicle class'] === vehicleClass &&
      fleetMatch &&
      matchesBand(row, sumInsured, 'Sum insured from', 'Sum insured to')
    );
  });

  if (!rate) return result;

  result.basePremium = Math.max(
    sumInsured * number(rate['Rate']),
    number(rate['Minimum premium']),
  );

  if (rate['Notes']) result.notes.push(String(rate['Notes']));

  const ep = getAddOn(
    addOnRows, insurer, vehicleClass, 'Excess protector', sumInsured,
  );

  const pvt = getAddOn(
    addOnRows, insurer, vehicleClass, 'PVT', sumInsured,
  );

  if (ep) {
    result.excessProtector = Math.max(
      sumInsured * number(ep['Rate']),
      number(ep['Minimum']),
      number(ep['Flat amount']),
    );
  }

  if (pvt) {
    result.pvt = Math.max(
      sumInsured * number(pvt['Rate']),
      number(pvt['Minimum']),
      number(pvt['Flat amount']),
    );
  }

  const premium =
    result.basePremium + result.excessProtector + result.pvt;

  result.levies = premium * 0.0045;
  result.stampDuty = 40;
  result.total = premium + result.levies + result.stampDuty;
  result.status = 'available';
  result.message = 'Rate found. Subject to insurer confirmation.';

  return result;
}

function calculateThirdParty(
  insurer: string,
  vehicleClass: string,
  fleet: string,
  period: string,
  tonnes: number,
  passengers: number,
  thirdPartyRows: PricingRow[],
  addOnRows: PricingRow[],
): QuoteResult {
  const result: QuoteResult = {
    insurer,
    status: 'not-offered',
    message: 'No matching third-party rate found.',
    basePremium: 0,
    excessProtector: 0,
    pvt: 0,
    pll: 0,
    levies: 0,
    stampDuty: 0,
    total: 0,
    notes: [],
  };

  const rate = thirdPartyRows.find((row) => {
    const fleetMatch =
      row['Single or fleet'] === 'Any' ||
      row['Single or fleet'] === fleet;

    const basis = String(row['Size basis'] || 'Any');
    const size =
      basis === 'Tonnes'
        ? tonnes
        : basis === 'Passengers'
          ? passengers
          : 0;

    return (
      row['Insurer'] === insurer &&
      row['Vehicle class'] === vehicleClass &&
      fleetMatch &&
      row['Period'] === period &&
      matchesBand(row, size, 'Size from', 'Size to')
    );
  });

  if (!rate) return result;

  result.basePremium = number(rate['Premium']);

  if (rate['Per tonne']) {
    result.basePremium += tonnes * number(rate['Per tonne']);
  }

  if (rate['Notes']) result.notes.push(String(rate['Notes']));

  const pll = getAddOn(addOnRows, insurer, vehicleClass, 'PLL', 0);

  if (pll && period === 'Annual') {
    result.pll =
      number(pll['Flat amount']) +
      passengers * number(pll['Per passenger']);
  }

  const premium = result.basePremium + result.pll;
  result.levies = premium * 0.0045;
  result.stampDuty = 40;
  result.total = premium + result.levies + result.stampDuty;
  result.status = 'available';
  result.message = 'Rate found. Subject to insurer confirmation.';

  return result;
}

async function loadPerlFincLogo(): Promise<string> {
  const response = await fetch('/assets/images/perl-finc-logo.png');

  if (!response.ok) {
    throw new Error(
      'The Perl Finc logo could not be loaded. Check public/assets/images/perl-finc-logo.png.',
    );
  }

  const blob = await response.blob();

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Unable to read the Perl Finc logo.'));
    };
    reader.onerror = () => reject(new Error('Unable to read the Perl Finc logo.'));
    reader.readAsDataURL(blob);
  });
}

function generateComparativePdf(
  client: Client,
  results: QuoteResult[],
  selected: string[],
  logoDataUrl: string,
  adjustments: Record<string, string>,
  cover: string,
  details: {
    quotationNumber: string;
    registration: string;
    make: string;
    model: string;
    year: string;
    vehicleClass: string;
    cover: string;
    period: string;
    sumInsured: string;
    tonnes: string;
    passengers: string;
  },
) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const right = pageWidth - margin;

  const chosen = results.filter(
    (result) =>
      selected.includes(result.insurer) &&
      (result.status === 'available' || (result.status === 'internal' && cover !== 'Comprehensive' && number(adjustments[result.insurer]) > 0)),
  );

  if (!chosen.length) {
    throw new Error('Select at least one client-ready insurer option.');
  }

  const today = new Date().toLocaleDateString('en-KE');

  // Perl Finc branded header using the approved company logo.
  doc.setFillColor(23, 79, 62);
  doc.rect(0, 0, pageWidth, 43, 'F');

  // The supplied PNG has a white background, so place it on a clean white tile.
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(margin, 4, 43, 35, 2, 2, 'F');
  doc.addImage(logoDataUrl, 'PNG', margin + 1.5, 5, 40, 33, undefined, 'FAST');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('MOTOR INSURANCE', right, 17, { align: 'right' });
  doc.setFontSize(11);
  doc.text('COMPARATIVE QUOTATION', right, 25, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Trusted Finance. Timeless values', right, 33, { align: 'right' });

  let y = 54;

  doc.setTextColor(23, 79, 62);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('Quotation summary', margin, y);

  y += 9;

  doc.setTextColor(55, 65, 60);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);

  const clientLines = [
    ['Quotation reference', details.quotationNumber],
    ['Quotation date', today],
    ['Client', getClientName(client)],
    ['Phone', client.phone || 'Not provided'],
    ['Email', client.email || 'Not provided'],
  ];

  clientLines.forEach(([label, value]) => {
    doc.setFont('helvetica', 'bold');
    doc.text(`${label}:`, margin, y);
    doc.setFont('helvetica', 'normal');
    doc.text(String(value), margin + 43, y);
    y += 6;
  });

  y += 5;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(23, 79, 62);
  doc.setFontSize(12);
  doc.text('Insured vehicle and cover details', margin, y);
  y += 8;

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(55, 65, 60);
  doc.setFontSize(9);

  const vehicleLines = [
    ['Registration', details.registration || 'Not provided'],
    ['Make / Model', `${details.make || '—'} ${details.model || ''}`],
    ['Year', details.year || 'Not provided'],
    ['Vehicle class', details.vehicleClass],
    ['Cover requested', details.cover],
    ['Policy period', details.period],
  ];

  if (details.cover === 'Comprehensive') {
    vehicleLines.push([
      'Sum insured',
      money(number(details.sumInsured)),
    ]);
  } else {
    vehicleLines.push(['Tonnage', details.tonnes || '—']);
    vehicleLines.push(['Passenger capacity', details.passengers || '—']);
  }

  vehicleLines.forEach(([label, value]) => {
    doc.setFont('helvetica', 'bold');
    doc.text(`${label}:`, margin, y);
    doc.setFont('helvetica', 'normal');
    doc.text(String(value), margin + 43, y);
    y += 6;
  });

  y += 7;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(23, 79, 62);
  doc.setFontSize(12);
  doc.text('Insurer comparison', margin, y);
  y += 7;

  const columns = [
    'Premium component',
    ...chosen.map((item) => item.insurer),
  ];

  const rows = [
    ['Base premium', ...chosen.map((r) => money(r.basePremium))],
    ['Excess protector', ...chosen.map((r) => money(r.excessProtector))],
    ['PVT', ...chosen.map((r) => money(r.pvt))],
    ['Passenger liability', ...chosen.map((r) => money(r.pll))],
    ['Levies (workbook reference)', ...chosen.map((r) => money(r.levies))],
    ['Stamp duty (workbook reference)', ...chosen.map((r) => money(r.stampDuty))],
    ...(cover === 'Comprehensive'
      ? [['Broker commission', ...chosen.map((r) => money((r.basePremium + r.excessProtector + r.pvt + r.pll) * number(adjustments[r.insurer]) / 100))]]
      : [['Broker fee', ...chosen.map((r) => money(number(adjustments[r.insurer])))]]),
    ['TOTAL CUSTOMER PAYABLE', ...chosen.map((r) => money(r.total + (cover === 'Comprehensive'
      ? (r.basePremium + r.excessProtector + r.pvt + r.pll) * number(adjustments[r.insurer]) / 100
      : number(adjustments[r.insurer]))))],
  ];

  //const colWidth = (pageWidth - margin * 2) / columns.length;
  const rowHeight = 11;
  const firstColWidth = chosen.length > 2 ? 48 : 55;
  const remainingWidth = pageWidth - margin * 2 - firstColWidth;
  const insurerWidth = remainingWidth / chosen.length;

  const widths = [firstColWidth, ...chosen.map(() => insurerWidth)];

  const drawCell = (
    x: number,
    cellY: number,
    width: number,
    height: number,
    text: string,
    header = false,
    bold = false,
    align: 'left' | 'right' = 'left',
  ) => {
    if (header) {
      doc.setFillColor(23, 79, 62);
      doc.setTextColor(255, 255, 255);
    } else {
      doc.setFillColor(248, 250, 248);
      doc.setTextColor(45, 55, 50);
    }

    doc.rect(x, cellY, width, height, 'F');
    doc.setDrawColor(220, 226, 221);
    doc.rect(x, cellY, width, height);

    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(header ? 7 : 8);

    const content = doc.splitTextToSize(text, width - 4);
    const textX = align === 'right' ? x + width - 2 : x + 2;

    doc.text(
      content.slice(0, 2),
      textX,
      cellY + (content.length > 1 ? 4 : 7),
      { align },
    );
  };

  let x = margin;

  columns.forEach((column, index) => {
    drawCell(x, y, widths[index], rowHeight, column, true, true);
    x += widths[index];
  });

  y += rowHeight;

  rows.forEach((row, rowIndex) => {
    x = margin;

    row.forEach((cell, index) => {
      if (y + rowHeight > pageHeight - 38) {
        doc.addPage();
        y = 20;
      }

      drawCell(
        x,
        y,
        widths[index],
        rowHeight,
        cell,
        false,
        rowIndex === rows.length - 1,
      );

      x += widths[index];
    });

    y += rowHeight;
  });

  y += 12;

  if (y > pageHeight - 65) {
    doc.addPage();
    y = 20;
  }

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(23, 79, 62);
  doc.setFontSize(11);
  doc.text('Important information', margin, y);
  y += 7;

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(65, 70, 65);
  doc.setFontSize(8);

  const disclaimers = [
    'This document is a comparative brokerage quotation based on the pricing information available to Perl Finc at the date shown.',
    'Premiums and cover terms are indicative and subject to insurer underwriting, confirmation, acceptance and issuance of the relevant policy documents.',
    'The levies and stamp duty shown are reference values from the supplied pricing workbook. Their current applicability and amounts must be confirmed before payment or policy issuance.',
    'Benefits, exclusions, excesses, conditions and final policy wording are governed by the insurer quotation and policy documents.',
    'This comparison is not evidence of insurance cover or policy activation.',
  ];

  disclaimers.forEach((item) => {
    const lines = doc.splitTextToSize(`• ${item}`, pageWidth - margin * 2);
    doc.text(lines, margin, y);
    y += lines.length * 4 + 2;
  });

  y += 7;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(23, 79, 62);
  doc.setFontSize(9);
  doc.text('Prepared by Perl Finc Solutions Ltd & Insurance Agency', margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 105, 100);
  doc.setFontSize(8);
  doc.text(
    'Please contact your Perl Finc representative for clarification or assistance.',
    margin,
    y + 6,
  );

  // Footer and page numbers
  const pageCount = doc.getNumberOfPages();

  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page);
    doc.setDrawColor(210, 220, 213);
    doc.line(margin, pageHeight - 15, right, pageHeight - 15);
    doc.setFontSize(8);
    doc.setTextColor(120, 125, 120);
    doc.text('Perl Finc | Comparative quotation', margin, pageHeight - 9);
    doc.text(`Page ${page} of ${pageCount}`, right, pageHeight - 9, {
      align: 'right',
    });
  }

  doc.save(`${details.quotationNumber}-Motor-Comparison.pdf`);
}

export default function MotorQuoteCalculator() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [clients, setClients] = useState<Client[]>([]);
  const [comprehensiveRows, setComprehensiveRows] = useState<PricingRow[]>([]);
  const [thirdPartyRows, setThirdPartyRows] = useState<PricingRow[]>([]);
  const [addOnRows, setAddOnRows] = useState<PricingRow[]>([]);

  const [clientId, setClientId] = useState('');
  const [showNewClient, setShowNewClient] = useState(false);
  const [cover, setCover] = useState('Comprehensive');
  const [vehicleClass, setVehicleClass] = useState('Private car');
  const [fleet, setFleet] = useState('Single');
  const [period, setPeriod] = useState('Annual');

  const [registration, setRegistration] = useState('');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [sumInsured, setSumInsured] = useState('1800000');
  const [tonnes, setTonnes] = useState('1');
  const [passengers, setPassengers] = useState('5');

  const [selected, setSelected] = useState<string[]>([]);
  const [results, setResults] = useState<QuoteResult[]>([]);
  const [quotationNumber, setQuotationNumber] = useState('');
  const [adjustments, setAdjustments] = useState<Record<string, string>>({});

  useEffect(() => {
    async function initialise() {
      try {
        const [workbook, clientResponse] = await Promise.all([
          loadMotorPricing(),
          supabase
            .from('clients')
            .select(
              'id,client_type,first_name,last_name,company_name,phone,email',
            )
            .order('created_at', { ascending: false }),
        ]);

        if (clientResponse.error) throw new Error(clientResponse.error.message);

        setClients(clientResponse.data || []);
        setComprehensiveRows(workbook.sheets['Comprehensive rates'] || []);
        setThirdPartyRows(workbook.sheets['Third party rates'] || []);
        setAddOnRows(workbook.sheets['Add-on benefits'] || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load calculator.');
      } finally {
        setLoading(false);
      }
    }

    void initialise();
  }, []);

  const vehicleClasses = useMemo(() => {
    const classes = new Set<string>();

    [...comprehensiveRows, ...thirdPartyRows].forEach((row) => {
      if (row['Vehicle class']) classes.add(String(row['Vehicle class']));
    });

    return [...classes].sort();
  }, [comprehensiveRows, thirdPartyRows]);

  const availableInsurers = useMemo(
    () =>
      INSURERS.filter((insurer) =>
        (cover === 'Comprehensive' ? comprehensiveRows : thirdPartyRows).some(
          (row) =>
            row['Insurer'] === insurer &&
            row['Vehicle class'] === vehicleClass,
        ),
      ),
    [cover, vehicleClass, comprehensiveRows, thirdPartyRows],
  );

  const currentClient = clients.find((client) => client.id === clientId);

  function calculate() {
    setError('');
    setNotice('');
    setResults([]);
    setSelected([]);
    setQuotationNumber('');

    if (cover === 'Comprehensive' && number(sumInsured) <= 0) {
      setError('Enter a valid sum insured.');
      return;
    }

    const calculated = availableInsurers.map((insurer) =>
      cover === 'Comprehensive'
        ? calculateComprehensive(
            insurer,
            vehicleClass,
            fleet,
            number(sumInsured),
            comprehensiveRows,
            addOnRows,
          )
        : calculateThirdParty(
            insurer,
            vehicleClass,
            fleet,
            period,
            number(tonnes),
            number(passengers),
            thirdPartyRows,
            addOnRows,
          ),
    );

    const adjusted = calculated.map((result) =>
      result.insurer === 'Directline Assurance' &&
      result.status === 'available'
        ? {
            ...result,
            status: 'internal' as const,
            message:
              'Internal net rate. Configure an approved selling price or commission before sharing with a client.',
          }
        : result,
    );

    setResults(adjusted);
    setAdjustments(Object.fromEntries(adjusted.map((result) => [result.insurer, '0'])));
    setSelected(
      adjusted
        .filter((result) => result.status === 'available')
        .map((result) => result.insurer),
    );

    setQuotationNumber(
      'PFQ-' +
        new Date().toISOString().slice(0, 10).replaceAll('-', '') +
        '-' +
        Math.floor(1000 + Math.random() * 9000),
    );
  }

  async function downloadPdf() {
    if (!currentClient || !quotationNumber) {
      setError('Select a client and calculate the comparison first.');
      return;
    }

    try {
      const logoDataUrl = await loadPerlFincLogo();

      generateComparativePdf(currentClient, results, selected, logoDataUrl, adjustments, cover, {
        quotationNumber,
        registration,
        make,
        model,
        year,
        vehicleClass,
        cover,
        period,
        sumInsured,
        tonnes,
        passengers,
      });

      setNotice('Customer comparative quotation PDF downloaded.');
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF generation failed.');
    }
  }

  async function saveComparison(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');

    if (!clientId) {
      setError('Select a client before saving the comparison.');
      return;
    }

    const clientReady = results.filter(
      (result) => selected.includes(result.insurer) &&
        (result.status === 'available' || (result.status === 'internal' && cover !== 'Comprehensive' && number(adjustments[result.insurer]) > 0)),
    );

    if (!clientReady.length) {
      setError('Select at least one client-ready insurer option.');
      return;
    }

    setSaving(true);

    const snapshot = {
      type: 'Motor comparative quotation',
      vehicle: {
        registration,
        make,
        model,
        year,
        vehicleClass,
        fleet,
        cover,
        period,
        sumInsured: cover === 'Comprehensive' ? number(sumInsured) : null,
        tonnes: number(tonnes),
        passengers: number(passengers),
      },
      insurerOptions: results.map((result) => ({
        ...result,
        brokerAdjustment: cover === 'Comprehensive'
          ? { type: 'commission_percentage', value: number(adjustments[result.insurer]), amount: (result.basePremium + result.excessProtector + result.pvt + result.pll) * number(adjustments[result.insurer]) / 100 }
          : { type: 'broker_fee', value: number(adjustments[result.insurer]), amount: number(adjustments[result.insurer]) },
        customerTotal: result.total + (cover === 'Comprehensive'
          ? (result.basePremium + result.excessProtector + result.pvt + result.pll) * number(adjustments[result.insurer]) / 100
          : number(adjustments[result.insurer])),
      })),
      selectedInsurers: clientReady.map((result) => result.insurer),
      source: 'Perl Finc Motor Pricing Workbook',
      pricingStatus: 'Reference rates; insurer confirmation required.',
      statutoryChargeNote:
        '0.45% levy and KES 40 stamp duty are workbook reference values pending validation.',
      createdAt: new Date().toISOString(),
    };

    const { error: insertError } = await supabase.from('quotations').insert({
      quotation_number: quotationNumber,
      client_id: clientId,
      vehicle_registration: registration.trim().toUpperCase().replace(/\s+/g, ' ') || null,
      status: 'draft',
      quotation_date: new Date().toISOString().slice(0, 10),
      quoted_total: Math.min(...clientReady.map((result) => result.total + (cover === 'Comprehensive'
        ? (result.basePremium + result.excessProtector + result.pvt + result.pll) * number(adjustments[result.insurer]) / 100
        : number(adjustments[result.insurer])))),
      currency: 'KES',
      notes: JSON.stringify(snapshot),
      created_by: (await supabase.auth.getUser()).data.user?.id,
    });

    setSaving(false);

    if (insertError) {
      setError(insertError.message);
      return;
    }

    setNotice(`Comparative quotation ${quotationNumber} saved as a draft.`);
  }

  if (loading) {
    return <section className="panel">Loading motor pricing and clients…</section>;
  }

  if (error && comprehensiveRows.length === 0) {
    return (
      <section className="panel">
        <h2>Motor calculator unavailable</h2>
        <p className="alert error">{error}</p>
      </section>
    );
  }

  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Motor comparative quotation calculator</h2>
            <p className="muted">
              Enter vehicle details once and compare available insurers.
            </p>
          </div>
          <span className="status status-active">Workbook connected</span>
        </div>

        {error && <p className="alert error">{error}</p>}
        {notice && <p className="alert success">{notice}</p>}

        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            calculate();
          }}
        >
          <div className="form-grid">
            <label className="wide">
              Client *
              <select
                value={clientId}
                onChange={(event) => {
                  if (event.target.value === '__new__') { setShowNewClient(true); setClientId(''); }
                  else { setClientId(event.target.value); setShowNewClient(false); }
                }}
                required
              >
                <option value="">Select a client</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {getClientName(client)} — {client.phone}
                  </option>
                ))}
              <option value="__new__">＋ Add a new client…</option>
              </select>
            </label>
          {showNewClient && (
            <QuickClientForm
              onCancel={() => setShowNewClient(false)}
              onCreated={(c) => {
                setClients((cur) => [c, ...cur]);
                setClientId(c.id);
                setShowNewClient(false);
              }}
            />
          )}

            <label>
              Cover type
              <select
                value={cover}
                onChange={(event) => {
                  setCover(event.target.value);
                  setResults([]);
                  setSelected([]);
                }}
              >
                <option value="Comprehensive">Comprehensive</option>
                <option value="Third party only">Third party only</option>
              </select>
            </label>

            <label>
              Policy period
              <select
                value={period}
                onChange={(event) => {
                  setPeriod(event.target.value);
                  setResults([]);
                }}
              >
                <option value="Annual">Annual</option>
                <option value="1 month (TOR)">1 month (TOR)</option>
              </select>
            </label>

            <label>
              Vehicle class
              <select
                value={vehicleClass}
                onChange={(event) => {
                  setVehicleClass(event.target.value);
                  setResults([]);
                }}
              >
                {vehicleClasses.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
            </label>

            <label>
              Single vehicle or fleet
              <select
                value={fleet}
                onChange={(event) => {
                  setFleet(event.target.value);
                  setResults([]);
                }}
              >
                <option value="Single">Single</option>
                <option value="Fleet">Fleet</option>
              </select>
            </label>

            <label>
              Registration number
              <input value={registration} onChange={(e) => setRegistration(e.target.value.toUpperCase())} placeholder="e.g. KDA 123A" />
            </label>

            <label>
              Make
              <input value={make} onChange={(e) => setMake(e.target.value)} placeholder="e.g. Toyota" />
            </label>

            <label>
              Model
              <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="e.g. Axio" />
            </label>

            <label>
              Year of manufacture
              <input type="number" value={year} onChange={(e) => setYear(e.target.value)} placeholder="e.g. 2019" />
            </label>

            {cover === 'Comprehensive' ? (
              <label>
                Sum insured (KES) *
                <input type="number" min="1" value={sumInsured} onChange={(e) => setSumInsured(e.target.value)} required />
              </label>
            ) : (
              <>
                <label>
                  Tonnage
                  <input type="number" min="0" step="0.01" value={tonnes} onChange={(e) => setTonnes(e.target.value)} />
                </label>
                <label>
                  Passenger capacity
                  <input type="number" min="0" value={passengers} onChange={(e) => setPassengers(e.target.value)} />
                </label>
              </>
            )}
          </div>

          <div className="form-actions">
            <button className="btn primary" type="submit">
              Compare insurer premiums
            </button>
          </div>
        </form>
      </section>

      {results.length > 0 && (
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Insurer comparison</h2>
              <p className="muted">
                Quotation reference: {quotationNumber}
              </p>
            </div>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Include</th>
                  <th>Insurer</th>
                  <th>Base premium</th>
                  <th>Excess protector</th>
                  <th>PVT</th>
                  <th>PLL</th>
                  <th>Levies</th>
                  <th>Stamp duty</th>
                  <th>{cover === 'Comprehensive' ? 'Commission (%)' : 'Broker fee (KES)'}</th>
                  <th>Customer total</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {results.map((result) => (
                  <tr key={result.insurer}>
                    <td>
                      <input
                        type="checkbox"
                        disabled={result.status !== 'available' && !(result.status === 'internal' && cover !== 'Comprehensive' && number(adjustments[result.insurer]) > 0)}
                        checked={selected.includes(result.insurer)}
                        onChange={(event) =>
                          setSelected((current) =>
                            event.target.checked
                              ? [...current, result.insurer]
                              : current.filter((item) => item !== result.insurer),
                          )
                        }
                      />
                    </td>
                    <td>{result.insurer}</td>
                    <td>{result.basePremium ? money(result.basePremium) : '—'}</td>
                    <td>{result.excessProtector ? money(result.excessProtector) : '—'}</td>
                    <td>{result.pvt ? money(result.pvt) : '—'}</td>
                    <td>{result.pll ? money(result.pll) : '—'}</td>
                    <td>{result.levies ? money(result.levies) : '—'}</td>
                    <td>{result.stampDuty ? money(result.stampDuty) : '—'}</td>
                    <td>
                      {result.status !== 'not-offered' ? (
                        <input type="number" min="0" step="0.01" max={cover === 'Comprehensive' ? 100 : undefined}
                          aria-label={cover === 'Comprehensive' ? `Commission percentage for ${result.insurer}` : `Broker fee for ${result.insurer}`}
                          value={adjustments[result.insurer] ?? '0'}
                          onChange={(event) => setAdjustments((current) => ({ ...current, [result.insurer]: event.target.value }))}
                          style={{ width: 92 }} />
                      ) : '—'}
                    </td>
                    <td>{result.total ? money(result.total + (cover === 'Comprehensive'
                      ? (result.basePremium + result.excessProtector + result.pvt + result.pll) * number(adjustments[result.insurer]) / 100
                      : number(adjustments[result.insurer]))) : '—'}</td>
                    <td>
                      {result.status === 'available' || (result.status === 'internal' && cover !== 'Comprehensive' && number(adjustments[result.insurer]) > 0)
                        ? 'Available to quote'
                        : result.status === 'internal'
                          ? 'Add broker fee to share'
                          : 'Not offered'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="stack">
            {results.map((result) => (
              <div key={result.insurer}>
                <strong>{result.insurer}</strong>
                <p className="muted">{result.message}</p>
                {result.notes.map((note, index) => (
                  <p className="tiny muted" key={index}>• {note}</p>
                ))}
              </div>
            ))}
          </div>

          <div className="form-actions">
            <button
              type="button"
              className="btn primary"
              disabled={!currentClient || !selected.length}
              onClick={downloadPdf}
            >
              ↓ Download customer PDF
            </button>

            <form onSubmit={saveComparison}>
              <button
                className="btn outline"
                disabled={saving || !selected.length}
              >
                {saving ? 'Saving…' : 'Save quotation draft'}
              </button>
            </form>
          </div>

          <p className="tiny muted">
            The customer PDF includes only selected client-ready options.
            Internal net rates are excluded. Workbook statutory charges
            remain subject to validation. All quotations are indicative and
            subject to insurer confirmation.
          </p>
        </section>
      )}
    </div>
  );
}
