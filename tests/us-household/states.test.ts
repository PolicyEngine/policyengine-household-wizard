import { describe, expect, it } from 'vitest';
import { getStateFromZip, getStateName, isUSStateCode, US_STATES } from '@/us-household/states';

describe('US_STATES', () => {
  it('includes all 50 states plus DC', () => {
    expect(US_STATES).toHaveLength(51);
    expect(US_STATES.find((s) => s.code === 'DC')).toBeDefined();
  });

  it('codes are unique and uppercase', () => {
    const codes = US_STATES.map((s) => s.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes.every((c) => c === c.toUpperCase())).toBe(true);
  });
});

describe('isUSStateCode', () => {
  it('returns true for known codes', () => {
    expect(isUSStateCode('CA')).toBe(true);
    expect(isUSStateCode('DC')).toBe(true);
  });
  it('returns false for unknown values', () => {
    expect(isUSStateCode('XX')).toBe(false);
    expect(isUSStateCode(null)).toBe(false);
    expect(isUSStateCode(42)).toBe(false);
  });
});

describe('getStateName', () => {
  it('returns the full state name', () => {
    expect(getStateName('CA')).toBe('California');
    expect(getStateName('DC')).toBe('District of Columbia');
  });
  it('returns null for unknown or empty', () => {
    expect(getStateName('XX')).toBeNull();
    expect(getStateName('')).toBeNull();
    expect(getStateName(null)).toBeNull();
  });
});

describe('getStateFromZip', () => {
  it('maps well-known ZIPs to their states', () => {
    expect(getStateFromZip('94703')).toBe('CA'); // Berkeley
    expect(getStateFromZip('10001')).toBe('NY'); // Manhattan
    expect(getStateFromZip('20500')).toBe('DC'); // White House
    expect(getStateFromZip('60601')).toBe('IL'); // Chicago Loop
    expect(getStateFromZip('99501')).toBe('AK'); // Anchorage
  });
  it('handles 9-digit ZIPs by using the first five digits', () => {
    expect(getStateFromZip('94703-1234')).toBe('CA');
  });
  it('puts 201xx in Virginia, between two DC blocks', () => {
    expect(getStateFromZip('20001')).toBe('DC');
    expect(getStateFromZip('20099')).toBe('DC');
    expect(getStateFromZip('20100')).toBe('VA');
    expect(getStateFromZip('20147')).toBe('VA'); // Ashburn
    expect(getStateFromZip('20147-1234')).toBe('VA');
    expect(getStateFromZip('20199')).toBe('VA');
    expect(getStateFromZip('20200')).toBe('DC');
    expect(getStateFromZip('20500')).toBe('DC');
  });
  it('puts 569xx, DC government ZIPs, in DC', () => {
    expect(getStateFromZip('56801')).toBe('MN');
    expect(getStateFromZip('56899')).toBe('MN');
    expect(getStateFromZip('56900')).toBe('DC');
    expect(getStateFromZip('56901')).toBe('DC');
    expect(getStateFromZip('56999')).toBe('DC');
    expect(getStateFromZip('57000')).toBe('SD');
  });
  it('puts 885xx in Texas', () => {
    expect(getStateFromZip('88499')).toBe('NM');
    expect(getStateFromZip('88500')).toBe('TX');
    expect(getStateFromZip('88510')).toBe('TX'); // El Paso
    expect(getStateFromZip('88599')).toBe('TX');
    expect(getStateFromZip('88600')).toBeNull();
  });
  it('maps single ZIPs that differ from the range around them', () => {
    expect(getStateFromZip('00501')).toBe('NY'); // Holtsville
    expect(getStateFromZip('00544')).toBe('NY'); // Holtsville
    expect(getStateFromZip('06390')).toBe('NY'); // Fishers Island
    expect(getStateFromZip('06390-1234')).toBe('NY');
    expect(getStateFromZip('06389')).toBe('CT');
    expect(getStateFromZip('73960')).toBe('TX'); // Texhoma
    expect(getStateFromZip('73959')).toBe('OK');
    expect(getStateFromZip('83414')).toBe('WY'); // Alta
    expect(getStateFromZip('83413')).toBe('ID');
  });
  it('returns null for short or invalid inputs', () => {
    expect(getStateFromZip('')).toBeNull();
    expect(getStateFromZip('1')).toBeNull();
    expect(getStateFromZip('501')).toBeNull();
    expect(getStateFromZip('544')).toBeNull();
    expect(getStateFromZip(null)).toBeNull();
  });
});
