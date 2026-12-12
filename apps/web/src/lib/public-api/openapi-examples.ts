import { z } from "zod/v4";

type Json = unknown;
type Schema = Record<string, unknown>;

const NAMED: [RegExp, Json][] = [
  [/login/i, "player_login"],
  [/nick|display|name/i, "Example"],
  [/url|uri|link/i, "https://example.com"],
  [/uid/i, "Tp9Ozi0W0DMRwv1MJHTtD6cTgw0"],
  [/id$/i, "3f1c2a9e-8d4b-4c4e-9b7a-1f2e3d4c5b6a"],
];

function string(schema: Schema, key: string): string {
  if (schema.format === "date-time") return "2026-12-12T12:00:00.000Z";
  if (schema.format === "uri") return "https://example.com";
  const named = NAMED.find(([re]) => re.test(key));
  let value = typeof named?.[1] === "string" ? named[1] : "string";
  const min = typeof schema.minLength === "number" ? schema.minLength : 0;
  while (value.length < min) value += "x";
  return value;
}

// Builds a plausible value from a JSON schema; the contract stays the single source
export function exampleFromSchema(
  schema: Schema,
  key = "",
  depth = 0,
  defs: Schema = {},
): Json {
  if (depth > 8) return null;
  if (typeof schema.$ref === "string") {
    const target = defs[schema.$ref.replace(/^#\/\$defs\//, "")];
    return target
      ? exampleFromSchema(target as Schema, key, depth + 1, defs)
      : null;
  }
  if ("example" in schema) return schema.example;
  if (Array.isArray(schema.examples) && schema.examples.length) {
    return schema.examples[0];
  }
  if ("const" in schema) return schema.const;
  if (Array.isArray(schema.enum)) return schema.enum[0];
  const union = (schema.anyOf ?? schema.oneOf) as Schema[] | undefined;
  if (union) {
    const option = union.find((s) => s.type !== "null") ?? union[0];
    return exampleFromSchema(option, key, depth + 1, defs);
  }
  if (Array.isArray(schema.allOf)) {
    return Object.assign(
      {},
      ...(schema.allOf as Schema[]).map((s) =>
        exampleFromSchema(s, key, depth + 1, defs),
      ),
    );
  }
  switch (schema.type) {
    case "string":
      return string(schema, key);
    case "integer":
    case "number": {
      const min = Number(schema.minimum);
      const max = Number(schema.maximum);
      let value = Number.isFinite(min) && min > 0 ? min : 0;
      if (Number.isFinite(max) && max < value) value = max;
      return value;
    }
    case "boolean":
      return false;
    case "array": {
      const items = (schema.items ?? {}) as Schema;
      return [exampleFromSchema(items, key, depth + 1, defs)];
    }
    case "object": {
      const props = (schema.properties ?? {}) as Record<string, Schema>;
      if (Object.keys(props).length === 0) {
        const extra = schema.additionalProperties;
        return extra && typeof extra === "object"
          ? {
              example: exampleFromSchema(extra as Schema, key, depth + 1, defs),
            }
          : {};
      }
      return Object.fromEntries(
        Object.entries(props).map(([name, value]) => [
          name,
          exampleFromSchema(value, name, depth + 1, defs),
        ]),
      );
    }
    default:
      return null;
  }
}

// An example for a zod schema, as the client sees it (the response before parsing)
export function exampleFor(schema: z.ZodType): Json {
  const json = z.toJSONSchema(schema, {
    io: "input",
    unrepresentable: "any",
    reused: "inline",
  }) as Schema;
  return exampleFromSchema(json, "", 0, (json.$defs ?? {}) as Schema);
}
