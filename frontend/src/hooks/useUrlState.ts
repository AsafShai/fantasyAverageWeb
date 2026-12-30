import { useCallback, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';

export interface UrlParam<T> {
  parse: (raw: string) => T | undefined;
  serialize: (value: T) => string;
  default: T;
}

export type UrlSchema<V> = { [K in keyof V]: UrlParam<V[K]> };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** A day of the calendar: not 2026-02-31, which `Date` reads as March 3. */
const isCalendarDay = (raw: string) => {
  const time = ISO_DATE.test(raw) ? Date.parse(`${raw}T00:00:00Z`) : NaN;
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(raw);
};

export function stringParam(defaultValue = ''): UrlParam<string> {
  return { parse: (raw) => raw, serialize: (value) => value, default: defaultValue };
}

export function enumParam<T extends string>(
  allowed: readonly T[],
  defaultValue: T,
): UrlParam<T> {
  return {
    parse: (raw) => (allowed.includes(raw as T) ? (raw as T) : undefined),
    serialize: (value) => value,
    default: defaultValue,
  };
}

export function csvParam<T extends string>(
  allowed: readonly T[],
  defaultValue: T[] = [],
): UrlParam<T[]> {
  return {
    parse: (raw) => {
      const items = raw
        .split(',')
        .map((part) => part.trim())
        .filter((part): part is T => allowed.includes(part as T));
      return items.length > 0 ? items : undefined;
    },
    serialize: (value) => value.join(','),
    default: defaultValue,
  };
}

export function boolParam(defaultValue: boolean): UrlParam<boolean> {
  return {
    parse: (raw) => (raw === '1' ? true : raw === '0' ? false : undefined),
    serialize: (value) => (value ? '1' : '0'),
    default: defaultValue,
  };
}

export function intParam(defaultValue: number, allowed?: readonly number[]): UrlParam<number> {
  return {
    parse: (raw) => {
      if (raw.trim() === '') return undefined;
      const parsed = Number(raw);
      if (!Number.isInteger(parsed)) return undefined;
      if (allowed && !allowed.includes(parsed)) return undefined;
      return parsed;
    },
    serialize: (value) => String(value),
    default: defaultValue,
  };
}

export function isoDateParam(defaultValue = ''): UrlParam<string> {
  return {
    parse: (raw) => (isCalendarDay(raw) ? raw : undefined),
    serialize: (value) => value,
    default: defaultValue,
  };
}

export function useUrlState<V extends Record<string, unknown>>(
  schema: UrlSchema<V>,
): [V, (patch: Partial<V>) => void, ReadonlySet<string>] {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const query = searchParams.toString();

  const values = useMemo(() => {
    const params = new URLSearchParams(query);
    const parsed = {} as V;
    for (const key of Object.keys(schema) as (keyof V & string)[]) {
      const param = schema[key];
      const raw = params.get(key);
      const value = raw === null ? undefined : param.parse(raw);
      parsed[key] = value === undefined ? param.default : value;
    }
    return parsed;
  }, [query, schema]);

  const [initialKeys] = useState<ReadonlySet<string>>(
    () => new Set([...new URLSearchParams(query).keys()].filter((key) => key in schema)),
  );

  const setValues = useCallback(
    (patch: Partial<V>) => {
      const next = new URLSearchParams(searchParams);
      for (const key of Object.keys(patch) as (keyof V & string)[]) {
        const param = schema[key];
        const value = patch[key] as V[keyof V & string];
        const raw = param.serialize(value);
        if (raw === '' || raw === param.serialize(param.default)) next.delete(key);
        else next.set(key, raw);
      }
      if (next.toString() === searchParams.toString()) return;
      // Keep the history entry's state: an open bottom sheet lives there
      // (mobile redesign), and a filter change must not close it.
      setSearchParams(next, { replace: true, state: location.state });
    },
    [schema, searchParams, setSearchParams, location.state],
  );

  return [values, setValues, initialKeys];
}
