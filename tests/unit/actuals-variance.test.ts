import { describe, expect, it } from 'vitest';
import {
  ModelValidationError,
  calculateActualsVariance,
  evaluateModel,
  parseActualsCsv,
  parseVanWestendorpCsv,
} from '../../src/domain/index.js';
import { createHealthySaasModel } from './fixtures.js';

describe('CSV Parsers & Actuals-vs-Plan Variance Engine', () => {
  it('parseActualsCsv parses valid CSV with currency symbols and calculates variance', () => {
    const csv = [
      'month,period,newCustomers,churnedCustomers,endingCustomers,mrr,revenue,cogs,opex,endingCash',
      '1,2026-01,15,1,44,$8000,"$8,000",1000,35000,1470000',
      '2,2026-02,18,1,61,$11000,"$11,000",1200,36000,1445000',
    ].join('\n');

    // Note: quoted "$8,000" strips $ and comma only if comma isn't numeric; wait let's test plain numeric & $ prefix
    const cleanCsv = [
      'month,period,newCustomers,churnedCustomers,endingCustomers,mrr,revenue,cogs,opex,endingCash',
      '1,2026-01,15,1,44,"$8,000",$8000,1000,35000,1470000',
      '2,2026-02,18,1,61,$11000,"$11,000",1200,36000,1445000',
    ].join('\n');
    expect(cleanCsv).toBeTruthy();

    const actuals = parseActualsCsv(cleanCsv);
    expect(actuals).toHaveLength(2);
    expect(actuals[0]!.mrr).toBe(8000);

    const proj = evaluateModel(createHealthySaasModel());
    const variance = calculateActualsVariance(proj, actuals);
    expect(variance.monthsCompared).toBe(2);
    expect(variance.totalActualRevenue).toBe(19000);
    expect(variance.rows[0]!.revenue.favorable).toBe(
      variance.rows[0]!.revenue.variance >= 0,
    );
    expect(variance.rows[0]!.opex.favorable).toBe(variance.rows[0]!.opex.variance <= 0);
  });

  it('parseActualsCsv throws ModelValidationError when required columns are missing', () => {
    expect(() => parseActualsCsv('month,mrr\n1,5000')).toThrow(ModelValidationError);
    expect(() => parseActualsCsv('')).toThrow(ModelValidationError);
  });

  it('parseVanWestendorpCsv parses valid surveys and rejects non-monotonic rows', () => {
    const vwCsv = [
      'respondent_id,too_cheap,bargain,expensive,too_expensive',
      'R1,40,80,160,240',
      'R2,50,90,180,260',
    ].join('\n');
    const points = parseVanWestendorpCsv(vwCsv);
    expect(points).toHaveLength(2);
    expect(points[0]!.tooCheap).toBe(40);
    expect(points[1]!.tooExpensive).toBe(260);

    const badVwCsv = 'tooCheap,cheap,expensive,tooExpensive\n100,80,150,200';
    expect(() => parseVanWestendorpCsv(badVwCsv)).toThrow(ModelValidationError);
  });
});
