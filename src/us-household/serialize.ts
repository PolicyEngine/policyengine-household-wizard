import { createBlankDraft } from './draft';
import { toAmount } from './amount';
import { toTippedOccupationCode } from './tippedOccupations';
import type {
  USHouseholdDraft,
  USPersonDraft,
  USPersonExpenses,
  USPersonFlags,
  USPersonIncomes,
  USPersonOccupation,
} from './types';

/**
 * Compact URL-safe serialization for the household draft. The format is
 * stable: each app gets the same query-string shape, which lets us deep-link
 * across apps that share the wizard.
 *
 * Format example: `state=CA&county=ALAMEDA_COUNTY_CA&marital=married&year=2026
 *                  &p=adult:35:e50000:se-1200.5,adult:33:e20000:-D,dep:6:S`
 *
 * People are comma-separated. Each person is colon-separated: kind (`adult` or
 * `dep`), age (empty when unset), then one token per set field. A numeric
 * token is its key followed by the number (`e50000`, `se-1200.5`, `e0`). A
 * flag token is its key for `true` (`D`) or `-` and its key for `false` (`-D`).
 *
 * Numeric keys:
 *   - `e`       = employmentIncome
 *   - `s`       = ssiAmount
 *   - `d`       = ssdiAmount
 *   - `se`      = selfEmploymentIncome
 *   - `ss`      = socialSecurityIncome
 *   - `pen`     = pensionIncome
 *   - `penpub`  = publicPensionIncome
 *   - `penpriv` = privatePensionIncome
 *   - `div`     = dividendIncome
 *   - `int`     = taxableInterestIncome
 *   - `rent`    = rentalIncome
 *   - `uc`      = unemploymentCompensation
 *   - `cs`      = childSupportReceived
 *   - `misc`    = miscellaneousIncome
 *   - `tip`     = tipIncome
 *   - `nqdiv`   = nonQualifiedDividendIncome
 *   - `cgst`    = shortTermCapitalGains
 *   - `cglt`    = longTermCapitalGains
 *   - `cash`    = charitableCashDonations
 *   - `mort`    = mortgageInterest
 *   - `retax`   = realEstateTaxes
 *   - `toc`     = tippedOccupationCode
 *
 * Flag keys:
 *   - `D` = isDisabled
 *   - `B` = isBlind
 *   - `S` = isFullTimeStudent
 *   - `P` = isPregnant
 *   - `C` = needsCare
 *
 * A token's key is the longest key it starts with, so `se50` is
 * self-employment income, not SSI. If a key repeats, the last token wins.
 * Unknown tokens are ignored, and so is an amount token with a leading `-`.
 *
 * Numbers are written with `String()` and read with `parseFloat`, so each
 * finite age and numeric person field round-trips exactly, including zero,
 * negatives and fractions (`-0` becomes `0`). Drafts from JSON or forms can
 * carry numeric strings. The encoder reads them with the V1 adapter's parsers,
 * `toAmount` for ages and amounts and `toTippedOccupationCode` for occupation
 * codes, so `'50000'` is written as `e50000` and reads back as a number. Flags
 * are written only for booleans. Anything else is treated as unset. Person ids are
 * reassigned in order (`adult-1`, `dependent-1`, …), and the format omits
 * `label` and `extras`.
 *
 * The `childcare=3000` parameter carries annual household childcare costs,
 * including 0. Other household fields follow the 0.1 rules. The encoder omits
 * empty `state`, `county` and `zip`. The decoder reads `single` and `married`
 * for `marital` and uses `parseInt` for `year`, so whole years round-trip.
 *
 * Compatibility:
 *   - Keys never change meaning. A new field gets a new key made of ASCII
 *     letters, lowercase for amounts, that does not start with a flag letter.
 *   - Version 0.1 wrote only `e`, `s`, `d` and `true` flags, and skipped zero
 *     amounts. Its links decode as before, except that fractions and exponents
 *     are kept: 0.1 read `e50000.75` as 50000. The other differences come from
 *     values outside the types: 0.1 wrote a string age or amount as is, so a
 *     string can spell a token that 0.1 ignored and this version reads.
 *     `ssiAmount: 'e5'` became `se5`, which now reads as self-employment income,
 *     and `age: '30:-D'` now also reads as `isDisabled: false`. Version 0.5.2
 *     also wrote an SSI amount of 0 and `childcare`, which read the same here.
 *   - A 0.1 decoder reads the first letter of each token and ignores every
 *     token added since: none starts with a flag letter, and in `se`, `ss`
 *     and `div` a letter, not a number, follows the amount key. So 0.1 still
 *     reads `e`, `s`, `d` and `true` flags from newer links.
 */

type NumberField = keyof (USPersonIncomes & USPersonExpenses & USPersonOccupation);

/** A new numeric person field fails typecheck until it has a key. */
export const NUMBER_KEYS: Record<NumberField, string> = {
  employmentIncome: 'e',
  ssiAmount: 's',
  ssdiAmount: 'd',
  selfEmploymentIncome: 'se',
  socialSecurityIncome: 'ss',
  pensionIncome: 'pen',
  publicPensionIncome: 'penpub',
  privatePensionIncome: 'penpriv',
  dividendIncome: 'div',
  taxableInterestIncome: 'int',
  rentalIncome: 'rent',
  unemploymentCompensation: 'uc',
  childSupportReceived: 'cs',
  miscellaneousIncome: 'misc',
  tipIncome: 'tip',
  nonQualifiedDividendIncome: 'nqdiv',
  shortTermCapitalGains: 'cgst',
  longTermCapitalGains: 'cglt',
  charitableCashDonations: 'cash',
  mortgageInterest: 'mort',
  realEstateTaxes: 'retax',
  tippedOccupationCode: 'toc',
};

export const FLAG_KEYS: Record<keyof Required<USPersonFlags>, string> = {
  isDisabled: 'D',
  isBlind: 'B',
  isFullTimeStudent: 'S',
  isPregnant: 'P',
  needsCare: 'C',
};

const NUMBER_ENTRIES = Object.entries(NUMBER_KEYS) as Array<[NumberField, string]>;
const FLAG_ENTRIES = Object.entries(FLAG_KEYS) as Array<[keyof USPersonFlags, string]>;

type TokenKey =
  | { key: string; field: NumberField; isFlag: false }
  | { key: string; field: keyof USPersonFlags; isFlag: true };

const KEYS_LONGEST_FIRST: TokenKey[] = [
  ...NUMBER_ENTRIES.map(([field, key]): TokenKey => ({ key, field, isFlag: false })),
  ...FLAG_ENTRIES.map(([field, key]): TokenKey => ({ key, field, isFlag: true })),
].sort((a, b) => b.key.length - a.key.length);

function formatNumber(value: unknown): string | null {
  const amount = toAmount(value);
  return amount === undefined ? null : String(amount);
}

/**
 * `toAmount` would read a stray string such as '0x65' as 101, a listed code
 * that claims the tip deduction, so strings follow the V1 adapter's parser.
 */
function formatOccupationCode(value: unknown): string | null {
  return formatNumber(typeof value === 'string' ? toTippedOccupationCode(value) : value);
}

function parseNumber(raw: string): number | null {
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? value : null;
}

function serializePerson(person: USPersonDraft): string {
  const segments: string[] = [
    person.kind === 'adult' ? 'adult' : 'dep',
    formatNumber(person.age) ?? '',
  ];
  for (const [field, key] of NUMBER_ENTRIES) {
    const value =
      field === 'tippedOccupationCode'
        ? formatOccupationCode(person[field])
        : formatNumber(person[field]);
    if (value !== null) {
      segments.push(`${key}${value}`);
    }
  }
  for (const [field, key] of FLAG_ENTRIES) {
    if (person[field] === true) {
      segments.push(key);
    } else if (person[field] === false) {
      segments.push(`-${key}`);
    }
  }
  return segments.join(':');
}

function parsePerson(raw: string): USPersonDraft | null {
  const parts = raw.split(':');
  if (parts.length === 0) {
    return null;
  }
  const kindToken = parts[0];
  const kind = kindToken === 'adult' ? 'adult' : kindToken === 'dep' ? 'dependent' : null;
  if (!kind) {
    return null;
  }
  const person: USPersonDraft = {
    id: `${kind === 'adult' ? 'adult' : 'dependent'}-?`,
    kind,
    age: parseNumber(parts[1] ?? ''),
  };
  for (let i = 2; i < parts.length; i += 1) {
    const token = parts[i];
    const negated = token.startsWith('-');
    const body = negated ? token.slice(1) : token;
    const match = KEYS_LONGEST_FIRST.find(({ key }) => body.startsWith(key));
    if (!match) continue;
    if (match.isFlag) {
      person[match.field] = !negated;
    } else if (!negated) {
      const value = parseNumber(body.slice(match.key.length));
      if (value !== null) {
        person[match.field] = value;
      }
    }
  }
  return person;
}

export function serializeDraft(draft: USHouseholdDraft): string {
  const params = new URLSearchParams();
  if (draft.state) params.set('state', draft.state);
  if (draft.county) params.set('county', draft.county);
  if (draft.zip) params.set('zip', draft.zip);
  if (draft.maritalStatus) params.set('marital', draft.maritalStatus);
  params.set('year', String(draft.year));
  const childcare = toAmount(draft.childcareExpenses);
  if (childcare !== undefined) params.set('childcare', String(childcare));
  if (draft.people.length > 0) {
    params.set('p', draft.people.map(serializePerson).join(','));
  }
  return params.toString();
}

export function deserializeDraft(query: string | URLSearchParams): USHouseholdDraft {
  const params = typeof query === 'string' ? new URLSearchParams(query) : query;
  const draft = createBlankDraft();
  const childcare = toAmount(params.get('childcare'));
  if (childcare !== undefined) draft.childcareExpenses = childcare;

  const state = params.get('state');
  if (state) draft.state = state;

  const county = params.get('county');
  if (county) draft.county = county;

  const zip = params.get('zip');
  if (zip) draft.zip = zip;

  const marital = params.get('marital');
  if (marital === 'married' || marital === 'single') {
    draft.maritalStatus = marital;
  }

  const yearRaw = params.get('year');
  if (yearRaw) {
    const year = Number.parseInt(yearRaw, 10);
    if (Number.isFinite(year)) {
      draft.year = year;
    }
  }

  const peopleRaw = params.get('p');
  if (peopleRaw) {
    let adultCount = 0;
    let dependentCount = 0;
    draft.people = peopleRaw
      .split(',')
      .map(parsePerson)
      .filter((person): person is USPersonDraft => person !== null)
      .map((person) => {
        if (person.kind === 'adult') {
          adultCount += 1;
          return { ...person, id: `adult-${adultCount}` };
        }
        dependentCount += 1;
        return { ...person, id: `dependent-${dependentCount}` };
      });
  }

  return draft;
}
