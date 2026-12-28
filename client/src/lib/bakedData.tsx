import { toJsonLd } from './structured-data'

/*
 * Data a prerendered page bakes into its static HTML, so the app's first render can show what the
 * static page shows instead of a skeleton (the year in review, `.context/public-website.md`). The page
 * renders `<BakedData>` while prerendering; `main.tsx` calls `captureBakedData()` before React replaces
 * the static DOM, and the page reads its value back with `bakedData(key)`, as react-query's initial data.
 */

const BAKED_DATA_ATTR = 'data-baked'

const captured = new Map<string, unknown>()

/**
 * `value` as JSON in a `<script type="application/json">`. Serialized like the JSON-LD (`toJsonLd`):
 * `<`, `>`, `&` and the JS line terminators become `\uXXXX` escapes, so story text holding
 * `</script>` cannot end the element in the static HTML, and the parsed value is unchanged.
 */
export function BakedData({ id, value }: { id: string; value: unknown }) {
  return <script type="application/json" {...{ [BAKED_DATA_ATTR]: id }} dangerouslySetInnerHTML={{ __html: toJsonLd(value) }} />
}

/** Reads every baked value from the static page; call once, before the app first renders. Text that is not JSON is skipped. */
export function captureBakedData(doc: Document = document): void {
  for (const script of Array.from(doc.querySelectorAll(`script[type="application/json"][${BAKED_DATA_ATTR}]`))) {
    const key = script.getAttribute(BAKED_DATA_ATTR)
    if (!key) continue
    try {
      captured.set(key, JSON.parse(script.textContent ?? ''))
    } catch {
      // A broken value only costs the page its head start: it loads as usual
    }
  }
}

/** The value the static page baked under `key`, if any. Unchecked: the caller validates its shape. */
export function bakedData(key: string): unknown {
  return captured.get(key)
}

/** Tests only. */
export function _resetBakedData(): void {
  captured.clear()
}
