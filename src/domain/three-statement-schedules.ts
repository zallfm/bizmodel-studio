/**
 * 3-Statement Accounting Schedules:
 * - Working Capital (AR / Inventory / AP & Cash Conversion Cycle)
 * - CapEx & Fixed Asset PP&E Depreciation (Straight-Line & Declining Balance)
 * - Debt Schedule (Term Loan SL/Annuity, Bullet, Non-Circular Revolver Cash Sweep)
 * - Tax & NOL Carryforward Schedule (Indonesia PSAK 46, US TCJA, Custom + DTA)
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { roundCents } from './financial-math.js';
import type {
  CapexConfig,
  DebtAmortizationType,
  DebtFacility,
  DebtFacilityType,
  DepreciationMethod,
  GrowthCapexEvent,
  TaxNolConfig,
  WorkingCapitalConfig,
} from './types.js';

export interface WorkingCapitalStepResult {
  accountsReceivable: number;
  inventory: number;
  accountsPayable: number;
  deltaAr: number;
  deltaInv: number;
  deltaAp: number;
  deltaNwc: number;
  cccDays: number;
}

/**
 * Tracks monthly Accounts Receivable, Inventory, and Accounts Payable
 * from DSO / DIO / DPO assumptions using a 30-day month convention.
 */
export class WorkingCapitalTracker {
  private readonly dsoDays: number;
  private readonly dioDays: number;
  private readonly dpoDays: number;
  public readonly openingAr: number;
  public readonly openingInventory: number;
  public readonly openingAp: number;
  public readonly cccDays: number;

  private prevAr: number;
  private prevInv: number;
  private prevAp: number;

  constructor(config?: WorkingCapitalConfig) {
    this.dsoDays = Math.max(0, config?.dsoDays ?? 0);
    this.dioDays = Math.max(0, config?.dioDays ?? 0);
    this.dpoDays = Math.max(0, config?.dpoDays ?? 0);
    this.openingAr = roundCents(Math.max(0, config?.openingAr ?? 0));
    this.openingInventory = roundCents(Math.max(0, config?.openingInventory ?? 0));
    this.openingAp = roundCents(Math.max(0, config?.openingAp ?? 0));
    this.cccDays = roundCents(this.dsoDays + this.dioDays - this.dpoDays);

    this.prevAr = this.openingAr;
    this.prevInv = this.openingInventory;
    this.prevAp = this.openingAp;
  }

  step(revenue: number, cogs: number): WorkingCapitalStepResult {
    const rev = Math.max(0, revenue);
    const cost = Math.max(0, cogs);

    const accountsReceivable = roundCents(rev * (this.dsoDays / 30));
    const inventory = roundCents(cost * (this.dioDays / 30));
    const purchases = this.dioDays > 0 ? Math.max(0, cost + (inventory - this.prevInv)) : cost;
    const accountsPayable = roundCents(purchases * (this.dpoDays / 30));

    const deltaAr = roundCents(accountsReceivable - this.prevAr);
    const deltaInv = roundCents(inventory - this.prevInv);
    const deltaAp = roundCents(accountsPayable - this.prevAp);
    const deltaNwc = roundCents(deltaAr + deltaInv - deltaAp);

    this.prevAr = accountsReceivable;
    this.prevInv = inventory;
    this.prevAp = accountsPayable;

    return {
      accountsReceivable,
      inventory,
      accountsPayable,
      deltaAr,
      deltaInv,
      deltaAp,
      deltaNwc,
      cccDays: this.cccDays,
    };
  }
}

interface AssetTranche {
  initialAmount: number;
  remainingBalance: number;
  lifeMonths: number;
  monthsElapsed: number;
}

export interface PpeStepResult {
  maintenanceCapex: number;
  growthCapex: number;
  capex: number;
  depreciation: number;
  beginningNetPpe: number;
  endingNetPpe: number;
}

/**
 * Tracks monthly Maintenance & Growth CapEx, Net PP&E roll-forward,
 * and tranche-level Straight-Line or Double-Declining Balance depreciation.
 */
export class PpeDepreciationTracker {
  public readonly openingNetPpe: number;
  private readonly method: DepreciationMethod;
  private readonly defaultLifeMonths: number;
  private readonly maintenancePctOfRev: number;
  private readonly fixedMonthlyMaintenance: number;
  private readonly growthEventsByMonth = new Map<number, GrowthCapexEvent[]>();
  private tranches: AssetTranche[] = [];

  constructor(config?: CapexConfig) {
    this.openingNetPpe = roundCents(Math.max(0, config?.openingNetPpe ?? 0));
    this.method = config?.depreciationMethod ?? 'straight_line';
    this.defaultLifeMonths = Math.max(1, Math.floor(config?.defaultUsefulLifeMonths ?? 60));
    this.maintenancePctOfRev = Math.max(0, config?.maintenanceCapexPctOfRevenue ?? 0);
    this.fixedMonthlyMaintenance = roundCents(Math.max(0, config?.fixedMonthlyMaintenanceCapex ?? 0));

    if (this.openingNetPpe > 0) {
      this.tranches.push({
        initialAmount: this.openingNetPpe,
        remainingBalance: this.openingNetPpe,
        lifeMonths: Math.max(1, Math.floor(config?.openingPpeRemainingMonths ?? 60)),
        monthsElapsed: 0,
      });
    }

    for (const ev of config?.growthCapexEvents ?? []) {
      const m = Math.floor(ev.month);
      if (m >= 1 && ev.amount > 0) {
        const list = this.growthEventsByMonth.get(m) ?? [];
        list.push(ev);
        this.growthEventsByMonth.set(m, list);
      }
    }
  }

  private sumRemaining(): number {
    let total = 0;
    for (const t of this.tranches) {
      total += t.remainingBalance;
    }
    return roundCents(total);
  }

  step(month: number, revenue: number): PpeStepResult {
    const beginningNetPpe = this.sumRemaining();

    const maintenanceCapex = roundCents(
      Math.max(0, revenue) * (this.maintenancePctOfRev / 100) + this.fixedMonthlyMaintenance,
    );
    if (maintenanceCapex > 0) {
      this.tranches.push({
        initialAmount: maintenanceCapex,
        remainingBalance: maintenanceCapex,
        lifeMonths: this.defaultLifeMonths,
        monthsElapsed: 0,
      });
    }

    let growthCapex = 0;
    const events = this.growthEventsByMonth.get(month);
    if (events) {
      for (const ev of events) {
        const amount = roundCents(Math.max(0, ev.amount));
        if (amount > 0) {
          growthCapex = roundCents(growthCapex + amount);
          const life = Math.max(1, Math.floor(ev.usefulLifeMonths || this.defaultLifeMonths));
          this.tranches.push({
            initialAmount: amount,
            remainingBalance: amount,
            lifeMonths: life,
            monthsElapsed: 0,
          });
        }
      }
    }

    const capex = roundCents(maintenanceCapex + growthCapex);

    let depreciation = 0;
    for (const tranche of this.tranches) {
      if (tranche.remainingBalance <= 0) continue;
      tranche.monthsElapsed += 1;

      let dep: number;
      if (tranche.monthsElapsed >= tranche.lifeMonths) {
        dep = tranche.remainingBalance;
      } else if (this.method === 'declining_balance') {
        const rate = Math.min(1, 2 / tranche.lifeMonths);
        dep = Math.min(tranche.remainingBalance, roundCents(tranche.remainingBalance * rate));
      } else {
        dep = Math.min(tranche.remainingBalance, roundCents(tranche.initialAmount / tranche.lifeMonths));
      }

      tranche.remainingBalance = roundCents(Math.max(0, tranche.remainingBalance - dep));
      depreciation = roundCents(depreciation + dep);
    }

    this.tranches = this.tranches.filter((t) => t.remainingBalance > 0);
    const endingNetPpe = roundCents(Math.max(0, beginningNetPpe + capex - depreciation));

    return {
      maintenanceCapex,
      growthCapex,
      capex,
      depreciation,
      beginningNetPpe,
      endingNetPpe,
    };
  }
}

interface FacilityState {
  type: DebtFacilityType;
  balance: number;
  drawMonth: number;
  principalAmount: number;
  monthlyRate: number;
  termMonths: number;
  gracePeriodMonths: number;
  amortizationType: DebtAmortizationType;
  amortizingBase: number;
  revolverLimit: number;
  minimumCashBuffer: number;
}

export interface DebtPreRevolverStep {
  interestExpense: number;
  nonRevolverDraw: number;
  nonRevolverRepayment: number;
}

export interface DebtPostRevolverStep {
  revolverDraw: number;
  revolverRepayment: number;
  endingRevolverBalance: number;
  shortTermDebt: number;
  longTermDebt: number;
  totalDebt: number;
}

function computeNonRevolverScheduledPrincipal(state: FacilityState, month: number): number {
  if (state.type === 'revolver' || state.balance <= 0) {
    return 0;
  }
  const monthsSinceDraw = month - state.drawMonth;
  if (monthsSinceDraw <= 0) {
    return 0;
  }

  if (state.type === 'bullet') {
    return monthsSinceDraw >= state.termMonths ? state.balance : 0;
  }

  // term_loan
  if (monthsSinceDraw <= state.gracePeriodMonths) {
    return 0;
  }
  if (monthsSinceDraw >= state.termMonths) {
    return state.balance;
  }

  const amortMonths = Math.max(1, state.termMonths - state.gracePeriodMonths);
  const basePrincipal = state.amortizingBase > 0 ? state.amortizingBase : state.balance;

  if (state.amortizationType === 'annuity') {
    const r = state.monthlyRate;
    const pmt =
      r <= 0
        ? basePrincipal / amortMonths
        : (basePrincipal * (r * Math.pow(1 + r, amortMonths))) /
          (Math.pow(1 + r, amortMonths) - 1);
    const interest = roundCents(state.balance * r);
    const scheduled = roundCents(Math.max(0, pmt - interest));
    return Math.min(state.balance, scheduled);
  }

  return Math.min(state.balance, roundCents(basePrincipal / amortMonths));
}

/**
 * Tracks Term Loans (Straight-Line & Annuity, with optional Grace Period),
 * Bullet facilities, and non-circular Revolving Credit Facilities.
 */
export class DebtScheduleTracker {
  public readonly openingTotalDebt: number;
  private readonly facilities: FacilityState[] = [];

  constructor(facilities?: readonly DebtFacility[]) {
    let openingSum = 0;

    for (const fac of facilities ?? []) {
      const openingBalance = roundCents(Math.max(0, fac.openingBalance ?? 0));
      const drawMonth =
        fac.drawMonth !== undefined ? Math.max(0, Math.floor(fac.drawMonth)) : openingBalance > 0 ? 0 : 1;
      const principalAmount = roundCents(Math.max(0, fac.principalAmount ?? 0));
      const termMonths = Math.max(1, Math.floor(fac.termMonths ?? 36));
      const gracePeriodMonths = Math.max(0, Math.floor(fac.gracePeriodMonths ?? 0));
      const monthlyRate = Math.max(0, fac.annualInterestRatePct) / 100 / 12;

      openingSum = roundCents(openingSum + openingBalance);

      this.facilities.push({
        type: fac.type,
        balance: openingBalance,
        drawMonth,
        principalAmount,
        monthlyRate,
        termMonths,
        gracePeriodMonths,
        amortizationType: fac.amortizationType ?? 'straight_line',
        amortizingBase: openingBalance,
        revolverLimit: roundCents(Math.max(0, fac.revolverLimit ?? 0)),
        minimumCashBuffer: roundCents(Math.max(0, fac.minimumCashBuffer ?? 0)),
      });
    }

    this.openingTotalDebt = openingSum;
  }

  stepNonRevolver(month: number): DebtPreRevolverStep {
    let interestExpense = 0;
    let nonRevolverDraw = 0;
    let nonRevolverRepayment = 0;

    for (const fac of this.facilities) {
      const openingBal = fac.balance;
      const interest = roundCents(openingBal * fac.monthlyRate);
      interestExpense = roundCents(interestExpense + interest);

      if (fac.type === 'revolver') {
        continue;
      }

      let draw = 0;
      if (fac.drawMonth === month && fac.principalAmount > 0) {
        draw = fac.principalAmount;
        fac.balance = roundCents(fac.balance + draw);
        fac.amortizingBase = fac.balance;
        nonRevolverDraw = roundCents(nonRevolverDraw + draw);
      }

      const repayment = computeNonRevolverScheduledPrincipal(fac, month);
      if (repayment > 0) {
        fac.balance = roundCents(Math.max(0, fac.balance - repayment));
        nonRevolverRepayment = roundCents(nonRevolverRepayment + repayment);
      }
    }

    return {
      interestExpense,
      nonRevolverDraw,
      nonRevolverRepayment,
    };
  }

  stepRevolver(preRevolverEndingCash: number, currentMonth: number): DebtPostRevolverStep {
    let cash = preRevolverEndingCash;
    let revolverDraw = 0;
    let revolverRepayment = 0;
    let endingRevolverBalance = 0;

    for (const fac of this.facilities) {
      if (fac.type !== 'revolver') continue;

      const minCash = fac.minimumCashBuffer;
      const limit = fac.revolverLimit;

      if (cash < minCash && fac.balance < limit) {
        const needed = roundCents(minCash - cash);
        const available = roundCents(limit - fac.balance);
        const draw = roundCents(Math.min(needed, available));
        if (draw > 0) {
          fac.balance = roundCents(fac.balance + draw);
          cash = roundCents(cash + draw);
          revolverDraw = roundCents(revolverDraw + draw);
        }
      } else if (cash > minCash && fac.balance > 0) {
        const excess = roundCents(cash - minCash);
        const repay = roundCents(Math.min(excess, fac.balance));
        if (repay > 0) {
          fac.balance = roundCents(Math.max(0, fac.balance - repay));
          cash = roundCents(cash - repay);
          revolverRepayment = roundCents(revolverRepayment + repay);
        }
      }

      endingRevolverBalance = roundCents(endingRevolverBalance + fac.balance);
    }

    const split = this.getDebtSplit(currentMonth);
    return {
      revolverDraw,
      revolverRepayment,
      endingRevolverBalance,
      ...split,
    };
  }

  getDebtSplit(asOfMonth: number): {
    shortTermDebt: number;
    longTermDebt: number;
    totalDebt: number;
  } {
    let totalDebt = 0;
    let shortTermDebt = 0;

    for (const fac of this.facilities) {
      totalDebt = roundCents(totalDebt + fac.balance);
      if (fac.type === 'revolver') {
        shortTermDebt = roundCents(shortTermDebt + fac.balance);
      } else if (fac.balance > 0) {
        const sim: FacilityState = { ...fac };
        for (let k = asOfMonth + 1; k <= asOfMonth + 12; k += 1) {
          if (sim.balance <= 0) break;
          const p = computeNonRevolverScheduledPrincipal(sim, k);
          if (p > 0) {
            shortTermDebt = roundCents(shortTermDebt + p);
            sim.balance = roundCents(Math.max(0, sim.balance - p));
          }
        }
      }
    }

    shortTermDebt = Math.min(totalDebt, shortTermDebt);
    const longTermDebt = roundCents(Math.max(0, totalDebt - shortTermDebt));
    return { shortTermDebt, longTermDebt, totalDebt };
  }
}

interface NolVintage {
  originMonth: number;
  remaining: number;
}

export interface NolTaxStepResult {
  currentTax: number;
  deferredTaxBenefit: number;
  nolGenerated: number;
  nolUtilized: number;
  nolExpired: number;
  nolEndingBalance: number;
  endingDta: number;
  deltaDta: number;
}

/**
 * Tracks FIFO Net Operating Loss (NOL) vintages, statutory utilization caps,
 * vintage expiration (e.g., Indonesia PSAK 46 60-month rule vs US TCJA 80% / indefinite),
 * and Deferred Tax Asset (DTA) balance sheet roll-forward.
 */
export class NolTaxTracker {
  private readonly capPct: number;
  private readonly expiryMonths: number | null;
  private readonly recognizeDta: boolean;
  private readonly taxRate: number;
  public readonly openingNolBalance: number;
  public readonly openingDta: number;

  private vintages: NolVintage[] = [];
  private prevDta: number;

  constructor(config: TaxNolConfig | undefined, taxRate: number) {
    this.taxRate = Math.min(Math.max(taxRate, 0), 1);
    const regime = config?.regime ?? 'custom';

    if (regime === 'indonesia_psak46') {
      this.capPct = Math.min(Math.max(config?.nolUtilizationCapPct ?? 100, 0), 100);
      this.expiryMonths = config?.nolExpiryMonths !== undefined ? config.nolExpiryMonths : 60;
    } else if (regime === 'us_tcja') {
      this.capPct = Math.min(Math.max(config?.nolUtilizationCapPct ?? 80, 0), 100);
      this.expiryMonths = config?.nolExpiryMonths !== undefined ? config.nolExpiryMonths : null;
    } else {
      this.capPct = Math.min(Math.max(config?.nolUtilizationCapPct ?? 100, 0), 100);
      this.expiryMonths = config?.nolExpiryMonths !== undefined ? config.nolExpiryMonths : null;
    }

    this.recognizeDta = Boolean(config?.recognizeDta);
    this.openingNolBalance = roundCents(Math.max(0, config?.openingNolBalance ?? 0));
    if (this.openingNolBalance > 0) {
      this.vintages.push({ originMonth: 0, remaining: this.openingNolBalance });
    }

    this.openingDta = this.recognizeDta ? roundCents(this.openingNolBalance * this.taxRate) : 0;
    this.prevDta = this.openingDta;
  }

  step(month: number, ebt: number): NolTaxStepResult {
    let nolExpired = 0;
    if (this.expiryMonths !== null) {
      for (const v of this.vintages) {
        if (v.remaining > 0 && month - v.originMonth >= this.expiryMonths) {
          nolExpired = roundCents(nolExpired + v.remaining);
          v.remaining = 0;
        }
      }
      this.vintages = this.vintages.filter((v) => v.remaining > 0);
    }

    let nolGenerated = 0;
    let nolUtilized = 0;
    let currentTax = 0;

    if (ebt < 0) {
      nolGenerated = roundCents(-ebt);
      if (nolGenerated > 0) {
        this.vintages.push({ originMonth: month, remaining: nolGenerated });
      }
      currentTax = 0;
    } else if (ebt > 0) {
      let maxUtilizable = roundCents(ebt * (this.capPct / 100));
      for (const v of this.vintages) {
        if (maxUtilizable <= 0) break;
        if (v.remaining <= 0) continue;
        const used = Math.min(v.remaining, maxUtilizable);
        v.remaining = roundCents(v.remaining - used);
        nolUtilized = roundCents(nolUtilized + used);
        maxUtilizable = roundCents(maxUtilizable - used);
      }
      this.vintages = this.vintages.filter((v) => v.remaining > 0);
      currentTax = roundCents(Math.max(0, ebt - nolUtilized) * this.taxRate);
    }

    const nolEndingBalance = roundCents(
      this.vintages.reduce((sum, v) => sum + v.remaining, 0),
    );
    const endingDta = this.recognizeDta ? roundCents(nolEndingBalance * this.taxRate) : 0;
    const deltaDta = roundCents(endingDta - this.prevDta);
    const deferredTaxBenefit = deltaDta;
    this.prevDta = endingDta;

    return {
      currentTax,
      deferredTaxBenefit,
      nolGenerated,
      nolUtilized,
      nolExpired,
      nolEndingBalance,
      endingDta,
      deltaDta,
    };
  }
}
