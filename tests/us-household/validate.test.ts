import { describe, expect, it } from 'vitest';
import { addPerson, createBlankDraft, updatePerson } from '@/us-household/draft';
import { isComplete, validate } from '@/us-household/validate';

function completeMarried() {
  let draft = createBlankDraft(2026);
  draft.state = 'CA';
  draft.maritalStatus = 'married';
  draft = addPerson(draft, 'adult', { age: 32 });
  draft = addPerson(draft, 'adult', { age: 30 });
  return draft;
}

describe('validate', () => {
  it('reports missing state, marital status, and at least one adult', () => {
    const result = validate(createBlankDraft(2026));
    expect(result.ok).toBe(false);
    const codes = (!result.ok ? result.issues : []).map((issue) => issue.code);
    expect(codes).toContain('state.required');
    expect(codes).toContain('maritalStatus.required');
    expect(codes).toContain('people.adults.required');
  });

  it('flags unknown state codes', () => {
    let draft = completeMarried();
    draft = { ...draft, state: 'ZZ' };
    const result = validate(draft);
    expect(result.ok).toBe(false);
    expect((!result.ok ? result.issues : []).map((i) => i.code)).toContain('state.invalid');
  });

  it('requires two adults when married', () => {
    let draft = completeMarried();
    draft = { ...draft, people: draft.people.slice(0, 1) };
    const result = validate(draft);
    expect(result.ok).toBe(false);
    expect((!result.ok ? result.issues : []).map((i) => i.code)).toContain(
      'people.adults.marriedRequiresTwo',
    );
  });

  it('flags missing ages and out-of-range ages', () => {
    let draft = createBlankDraft(2026);
    draft.state = 'CA';
    draft.maritalStatus = 'single';
    draft = addPerson(draft, 'adult', { age: null });
    draft = addPerson(draft, 'dependent', { age: 200 });

    const result = validate(draft);
    expect(result.ok).toBe(false);
    const codes = (!result.ok ? result.issues : []).map((i) => i.code);
    expect(codes).toContain('person.age.required');
    expect(codes).toContain('person.age.outOfRange');
  });

  it('warns when a dependent is older than 23', () => {
    let draft = createBlankDraft(2026);
    draft.state = 'CA';
    draft.maritalStatus = 'single';
    draft = addPerson(draft, 'adult', { age: 50 });
    draft = addPerson(draft, 'dependent', { age: 25 });

    const result = validate(draft);
    expect(result.ok).toBe(false);
    expect((!result.ok ? result.issues : []).map((i) => i.code)).toContain(
      'person.age.dependentTooOld',
    );
  });

  it('requires county only when requireCounty is set', () => {
    const draft = completeMarried();
    expect(validate(draft).ok).toBe(true);
    expect(validate(draft, { requireCounty: true }).ok).toBe(false);
  });

  it('returns ok for a complete married draft', () => {
    expect(isComplete(completeMarried())).toBe(true);
  });

  it('numbers people within their kind', () => {
    let draft = completeMarried();
    draft = addPerson(draft, 'dependent', { age: null });
    const result = validate(draft);
    expect(!result.ok && result.issues[0].message).toBe('Age is required for dependent 1.');
  });

  describe('SSI', () => {
    function couple(first?: number, second?: number) {
      let draft = createBlankDraft(2026);
      draft.state = 'CA';
      draft.maritalStatus = 'married';
      draft = addPerson(draft, 'adult', { age: 70, ssiAmount: first });
      draft = addPerson(draft, 'adult', { age: 70, ssiAmount: second });
      return draft;
    }

    it('asks for everyone else once anyone receives SSI', () => {
      // The adapter can only send SSI amounts for everyone or no one.
      const result = validate(couple(600, undefined));
      expect(result.ok).toBe(false);
      expect(!result.ok && result.issues).toEqual([
        {
          code: 'person.ssiAmount.requiredWhenAnyReceives',
          path: 'people[1].ssiAmount',
          message:
            'SSI is required for adult 2 because someone in the household receives SSI. ' +
            'Enter 0 if they receive none.',
        },
      ]);
    });

    it('needs nothing more when amounts are complete, all 0, or all blank', () => {
      expect(validate(couple(600, 0)).ok).toBe(true);
      expect(validate(couple(0, undefined)).ok).toBe(true);
      expect(validate(couple(undefined, undefined)).ok).toBe(true);
    });
  });

  it('flags negative expenses and leaves zero and positive ones alone', () => {
    let draft = completeMarried();
    draft = updatePerson(draft, draft.people[0].id, {
      mortgageInterest: -1,
      realEstateTaxes: 0,
      charitableCashDonations: 2000,
    });
    const result = validate(draft);
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual([
      {
        code: 'person.mortgageInterest.negative',
        path: 'people[0].mortgageInterest',
        message: 'Mortgage interest for adult 1 cannot be negative.',
      },
    ]);
  });

  it('flags a tipped occupation code that is not on the Treasury list', () => {
    let draft = completeMarried();
    draft = updatePerson(draft, draft.people[0].id, { tippedOccupationCode: 999 });
    expect(validate(draft).issues).toEqual([
      {
        code: 'person.tippedOccupationCode.invalid',
        path: 'people[0].tippedOccupationCode',
        message: 'Tipped occupation code 999 for adult 1 is not on the Treasury list.',
      },
    ]);
    for (const accepted of [0, 101, 810, undefined]) {
      draft = updatePerson(draft, draft.people[0].id, { tippedOccupationCode: accepted });
      expect(validate(draft).ok).toBe(true);
    }
  });

  it('asks for the occupation of someone with tips, and rejects negative tips', () => {
    let draft = completeMarried();
    draft = updatePerson(draft, draft.people[1].id, { tipIncome: 9000 });
    expect(validate(draft).issues).toEqual([
      {
        code: 'person.tippedOccupationCode.requiredWithTips',
        path: 'people[1].tippedOccupationCode',
        message:
          'Tipped occupation is required for adult 2 because they receive tips. Enter 0 if it is not on the Treasury list.',
      },
    ]);
    draft = updatePerson(draft, draft.people[1].id, { tippedOccupationCode: 0 });
    expect(validate(draft).ok).toBe(true);
    draft = updatePerson(draft, draft.people[1].id, { tipIncome: -1 });
    expect(validate(draft).issues.map((issue) => issue.code)).toEqual([
      'person.tipIncome.negative',
    ]);
  });

  it('skips age requirement when requireAges is false', () => {
    let draft = createBlankDraft(2026);
    draft.state = 'CA';
    draft.maritalStatus = 'single';
    draft = addPerson(draft, 'adult', { age: null });
    expect(validate(draft, { requireAges: false }).ok).toBe(true);
  });
});

describe.each([
  ['socialSecurityIncome', 'Social Security'],
  ['ssdiAmount', 'SSDI'],
] as const)('%s', (field, label) => {
  it.each([-5000, '-5000', -0.01])('rejects %j', (amount) => {
    const draft = completeMarried();
    Object.assign(draft.people[0], { age: 67, [field]: amount });
    expect(validate(draft)).toEqual({
      ok: false,
      issues: [{
        code: `person.${field}.negative`,
        path: `people[0].${field}`,
        message: `${label} for adult 1 cannot be negative.`,
      }],
    });
  });

  it.each([0, 5000, undefined])('accepts %j', (amount) => {
    const draft = completeMarried();
    draft.people[0][field] = amount;
    expect(validate(draft).ok).toBe(true);
  });
});

it.each([[0, 'adult 1'], [2, 'dependent 1']] as const)(
  'reports both negative benefits at people[%i] for %s',
  (index, label) => {
    const draft = addPerson(completeMarried(), 'dependent', { age: 10 });
    draft.people[index].socialSecurityIncome = -5000;
    draft.people[index].ssdiAmount = -5000;
    expect(validate(draft).issues).toEqual([
      {
        code: 'person.socialSecurityIncome.negative',
        path: `people[${index}].socialSecurityIncome`,
        message: `Social Security for ${label} cannot be negative.`,
      },
      {
        code: 'person.ssdiAmount.negative',
        path: `people[${index}].ssdiAmount`,
        message: `SSDI for ${label} cannot be negative.`,
      },
    ]);
  },
);
