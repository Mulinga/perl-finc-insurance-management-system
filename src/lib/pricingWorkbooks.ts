
import * as XLSX from 'xlsx';

import motorWorkbookUrl from '../data/Perl-Finc-Motor-Pricing.xlsx?url';
import medicalWorkbookUrl from '../data/Perl-Finc-Medical-Pricing.xlsx?url';

export type PricingRow = Record<string, string | number | boolean | null>;

export type PricingWorkbook = {
  sheets: Record<string, PricingRow[]>;
  sheetNames: string[];
};

async function loadWorkbook(url: string): Promise<PricingWorkbook> {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Could not load workbook: ${response.status}`);
  }

  const buffer = await response.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });

  const sheets: Record<string, PricingRow[]> = {};

  for (const sheetName of workbook.SheetNames) {
    sheets[sheetName] = XLSX.utils.sheet_to_json<PricingRow>(
      workbook.Sheets[sheetName],
      { defval: null, raw: true }
    );
  }

  return {
    sheets,
    sheetNames: workbook.SheetNames,
  };
}

export const loadMotorPricing = () =>
  loadWorkbook(motorWorkbookUrl);

export const loadMedicalPricing = () =>
  loadWorkbook(medicalWorkbookUrl);
