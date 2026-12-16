/**
 * Builds the starting "Run Feature" payload from a feature's declared input.
 *
 * Feature input is stored as a loose Record<string, unknown>, and products describe it in
 * several ways. Each is handled:
 *   - JSON Schema: { type: 'object', properties: { amount: { type: 'number' } } }
 *   - field specs: { amount: { type: 'number', required: true, default: 10 } }
 *   - type names:  { amount: 'number' }
 *   - example values: { amount: 10 }
 * A field's default, example or first enum value wins over a placeholder for its type.
 */

const TYPE_NAMES = new Set(['string', 'number', 'integer', 'boolean', 'object', 'array', 'null', 'date', 'datetime', 'any']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function placeholderFor(type: string, key: string): unknown {
  switch (type.toLowerCase()) {
    case 'number':
    case 'integer':
      return 0;
    case 'boolean':
      return false;
    case 'array':
      return [];
    case 'object':
      return {};
    case 'null':
      return null;
    case 'date':
    case 'datetime':
      return new Date().toISOString();
    default:
      return key ? `<${key}>` : '';
  }
}

function isFieldSpec(value: Record<string, unknown>): boolean {
  return typeof value.type === 'string' || Array.isArray(value.type) || 'properties' in value || 'items' in value
    || 'default' in value || 'example' in value || 'examples' in value || 'enum' in value;
}

function sampleFromSpec(spec: unknown, key: string, depth: number): unknown {
  if (depth > 8) return null;
  if (typeof spec === 'string') {
    return TYPE_NAMES.has(spec.toLowerCase()) ? placeholderFor(spec, key) : spec;
  }
  if (Array.isArray(spec)) {
    return spec.length ? [sampleFromSpec(spec[0], key, depth + 1)] : [];
  }
  if (!isPlainObject(spec)) return spec;
  if (!isFieldSpec(spec)) return sampleFromFields(spec, depth + 1);

  if ('default' in spec) return spec.default;
  if ('example' in spec) return spec.example;
  if (Array.isArray(spec.examples) && spec.examples.length) return spec.examples[0];
  if (Array.isArray(spec.enum) && spec.enum.length) return spec.enum[0];

  const type = Array.isArray(spec.type) ? String(spec.type.find((t) => t !== 'null') ?? 'string') : String(spec.type ?? '');
  if (isPlainObject(spec.properties)) return sampleFromFields(spec.properties, depth + 1);
  if (type === 'array' || 'items' in spec) {
    return spec.items === undefined ? [] : [sampleFromSpec(spec.items, key, depth + 1)];
  }
  return placeholderFor(type || 'string', key);
}

function sampleFromFields(fields: Record<string, unknown>, depth: number): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, spec] of Object.entries(fields)) out[key] = sampleFromSpec(spec, key, depth);
  return out;
}

export function featureInputSample(input: unknown): Record<string, unknown> {
  if (!isPlainObject(input)) return {};
  // A whole JSON Schema object rather than a map of fields.
  if (input.type === 'object' && isPlainObject(input.properties)) return sampleFromFields(input.properties, 0);
  return sampleFromFields(input, 0);
}

export function featureInputSampleJson(input: unknown): string {
  return JSON.stringify(featureInputSample(input), null, 2);
}

/** The payload every feature used to open with, whatever its input. Saved tab state holding it is ignored. */
export const LEGACY_HARDCODED_FEATURE_INPUT = '{\n  "orderId": "ORD-EXAMPLE",\n  "amount": 99.99,\n  "currency": "USD"\n}';
