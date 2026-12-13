/**
 * Perl Finc motor pricing calculations.
 *
 * Pure calculation helpers only: insurer rate data and statutory charge rules
 * are supplied by the caller from approved, versioned database records.
 * Do not hard-code statutory levies or treat a broker price difference as
 * insurer commission.
 */

export type StatutoryChargeRule = {
  id: string;
  charge_name: string;
  calculation_method: 'percentage' | 'fixed';
  rate_or_amount: number;
  applies_to: 'premium' | 'selling_price' | 'net_premium' | string;
};

export type ChargeLine = {
  rule_id: string;
  name: string;
  amount: number;
  method: 'percentage' | 'fixed';
  rate_or_amount: number;
  basis: number;
};

export type ComprehensiveCalculationInput = {
  sumInsured: number;
  rate: number;
  minimumPremium: number;
  commissionPercentage: number;
  statutoryRules?: StatutoryChargeRule[];
};

export type ThirdPartyCalculationInput = {
  netPremium: number;
  clientSellingPrice: number;
  statutoryRules?: StatutoryChargeRule[];
};

export type MotorPriceBreakdown = {
  netPremium: number;
  commissionPercentage: number;
  commissionAmount: number;
  brokerMargin: number;
  statutoryCharges: number;
  statutoryBreakdown: ChargeLine[];
  clientTotal: number;
};

const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const safeNumber = (value: number) => Number.isFinite(value) ? value : 0;

/**
 * Calculates the insurer premium for comprehensive cover using the greater
 * of the rate-based premium and the insurer's minimum premium.
 */
export function calculateComprehensiveNetPremium(
  sumInsured: number,
  rate: number,
  minimumPremium: number,
): number {
  if (sumInsured <= 0) throw new Error('Sum insured must be greater than zero.');
  if (rate < 0 || minimumPremium < 0) throw new Error('Rate and minimum premium cannot be negative.');
  return roundMoney(Math.max(sumInsured * rate, minimumPremium));
}

/** Calculates statutory charges from active, approved rules supplied by the database. */
export function calculateStatutoryCharges(
  basis: number,
  rules: StatutoryChargeRule[] = [],
  appliesTo: StatutoryChargeRule['applies_to'] = 'premium',
): { total: number; lines: ChargeLine[] } {
  const eligibleRules = rules.filter((rule) => rule.applies_to === appliesTo);
  const lines = eligibleRules.map((rule) => {
    const configured = safeNumber(Number(rule.rate_or_amount));
    const amount = rule.calculation_method === 'percentage'
      ? basis * configured / 100
      : configured;

    return {
      rule_id: rule.id,
      name: rule.charge_name,
      amount: roundMoney(amount),
      method: rule.calculation_method,
      rate_or_amount: configured,
      basis: roundMoney(basis),
    };
  });

  return {
    total: roundMoney(lines.reduce((sum, line) => sum + line.amount, 0)),
    lines,
  };
}

/**
 * Comprehensive: commission is calculated on the insurer net premium.
 * Statutory charges are kept separate and are not included in commission.
 */
export function calculateComprehensiveClientPrice(
  input: ComprehensiveCalculationInput,
): MotorPriceBreakdown {
  const netPremium = calculateComprehensiveNetPremium(
    input.sumInsured,
    input.rate,
    input.minimumPremium,
  );
  const commissionPercentage = safeNumber(input.commissionPercentage);
  if (commissionPercentage < 0 || commissionPercentage > 100) {
    throw new Error('Commission percentage must be between 0 and 100.');
  }

  const commissionAmount = roundMoney(netPremium * commissionPercentage / 100);
  const charges = calculateStatutoryCharges(netPremium, input.statutoryRules, 'premium');

  return {
    netPremium,
    commissionPercentage,
    commissionAmount,
    brokerMargin: commissionAmount,
    statutoryCharges: charges.total,
    statutoryBreakdown: charges.lines,
    clientTotal: roundMoney(netPremium + commissionAmount + charges.total),
  };
}

/**
 * Third party: the selling price is set by an authorised pricing rule or staff
 * input. The difference is shown internally as gross broker margin, not
 * automatically labelled commission.
 */
export function calculateThirdPartyClientPrice(
  input: ThirdPartyCalculationInput,
): MotorPriceBreakdown {
  if (input.netPremium < 0 || input.clientSellingPrice < 0) {
    throw new Error('Premium and selling price cannot be negative.');
  }
  if (input.clientSellingPrice < input.netPremium) {
    throw new Error('Client selling price cannot be lower than the insurer net premium.');
  }

  const charges = calculateStatutoryCharges(
    input.clientSellingPrice,
    input.statutoryRules,
    'selling_price',
  );
  const margin = roundMoney(input.clientSellingPrice - input.netPremium);

  return {
    netPremium: roundMoney(input.netPremium),
    commissionPercentage: 0,
    commissionAmount: 0,
    brokerMargin: margin,
    statutoryCharges: charges.total,
    statutoryBreakdown: charges.lines,
    clientTotal: roundMoney(input.clientSellingPrice + charges.total),
  };
}

/** Formats KES amounts consistently across quotation screens. */
export function formatKES(amount: number): string {
  return new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency: 'KES',
    maximumFractionDigits: 2,
  }).format(safeNumber(amount));
}
