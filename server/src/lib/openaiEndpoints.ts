/**
 * Where the OpenAI clients send their requests (`.context/llm-analysis.md`, "Using another
 * provider"): the chat models' and embeddings' base URLs, whether the chat models go to OpenAI
 * (the only server that offers flex processing), and the rules that keep a key from leaving for a
 * host it was not meant for. Pure: config.ts reads the variables and hands them in.
 *
 * No error here ever shows a variable's value, only its name and at most the URL's host, since a
 * malformed value may carry a key.
 */

/** OpenAI's own API host, where the SDK goes when it is given no base URL. */
const OPENAI_API_HOST = 'api.openai.com'

/** The variables this module reads, as config.ts passes them in. */
export interface OpenAiEndpointEnv {
  OPENAI_BASE_URL?: string
  OPENAI_API_BASE?: string
  OPENAI_EMBEDDINGS_BASE_URL?: string
  OPENAI_EMBEDDINGS_API_KEY?: string
}

export interface OpenAiEndpoints {
  /** The chat models' server; undefined is OpenAI's own API (the client is built without one). */
  chatBaseUrl: string | undefined
  /** Whether the chat models go to api.openai.com, unset or named: flex is offered only there. */
  chatAtOpenAi: boolean
  /** Embeddings' server; by default the chat models' one; undefined is OpenAI's own API. */
  embeddingBaseUrl: string | undefined
}

/**
 * Whether a host is reached without leaving this machine or its private network, the only hosts
 * plain http may go to: localhost and loopback, the RFC 1918 ranges, `.local`, `.localhost` and
 * `.internal` names (`host.docker.internal`), and single-label names such as a Docker Compose
 * service (`ollama`). `hostname` is a URL's, already normalized by the URL parser.
 */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  if (host === 'localhost' || host === '[::1]') return true
  if (['.localhost', '.local', '.internal'].some(suffix => host.endsWith(suffix))) return true
  const v4 = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(host)
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])]
    return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
  }
  return !host.includes('.') && !host.startsWith('[')
}

/**
 * Parse the base URL of an OpenAI-compatible server. Unset, empty or blank → undefined. Otherwise
 * it must be an absolute https URL, or http to a private host (`isPrivateHost`), with no user name
 * or password in it (those belong in the key variable); anything else throws at startup. Returned
 * trimmed and without trailing slashes, so `https://api.openai.com/v1/` is the SDK's own default.
 */
export function parseBaseUrl(value: string | undefined, varName: string): string | undefined {
  const text = value?.trim() ?? ''
  if (text === '') return undefined
  let url: URL
  try {
    url = new URL(text)
  } catch {
    throw new Error(`${varName} is not an absolute URL; expected one such as http://localhost:11434/v1 (value not shown)`)
  }
  // Before anything that names the host: a URL carrying a key must not reach a log.
  if (url.username || url.password) throw new Error(`${varName} carries a user name or password; put the key in its key variable instead (value not shown)`)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(`${varName} is not an http or https URL (value not shown)`)
  if (url.protocol === 'http:' && !isPrivateHost(url.hostname)) {
    throw new Error(
      `${varName} sends requests to ${url.host} over plain http, which would carry the key unencrypted: use https, or http only to this machine or a private network`,
    )
  }
  return text.replace(/\/+$/, '')
}

const hostOf = (baseUrl: string | undefined): string => (baseUrl === undefined ? OPENAI_API_HOST : new URL(baseUrl).hostname)

/**
 * The chat models go to OPENAI_BASE_URL, else OPENAI_API_BASE (which LangChain reads ahead of
 * OPENAI_BASE_URL; parsed the same way, so neither bypasses the rules), else OpenAI. Embeddings go to
 * OPENAI_EMBEDDINGS_BASE_URL, else where the chat models go. Embeddings on another host than the
 * chat models need OPENAI_EMBEDDINGS_API_KEY, or startup is refused: the SDK would otherwise send
 * them OPENAI_API_KEY, the chat server's key.
 */
export function resolveOpenAiEndpoints(env: OpenAiEndpointEnv): OpenAiEndpoints {
  const chatBaseUrl = env.OPENAI_BASE_URL?.trim() ? parseBaseUrl(env.OPENAI_BASE_URL, 'OPENAI_BASE_URL') : parseBaseUrl(env.OPENAI_API_BASE, 'OPENAI_API_BASE')
  const embeddingBaseUrl = parseBaseUrl(env.OPENAI_EMBEDDINGS_BASE_URL, 'OPENAI_EMBEDDINGS_BASE_URL') ?? chatBaseUrl
  const chatHost = hostOf(chatBaseUrl)
  const embeddingHost = hostOf(embeddingBaseUrl)
  if (embeddingHost !== chatHost && !env.OPENAI_EMBEDDINGS_API_KEY?.trim()) {
    throw new Error(
      `OPENAI_EMBEDDINGS_BASE_URL sends embeddings to ${embeddingHost} and the chat models go to ${chatHost}: set OPENAI_EMBEDDINGS_API_KEY to that server's key (any placeholder, such as "local", for one that needs none), so that OPENAI_API_KEY is not sent there`,
    )
  }
  return { chatBaseUrl, chatAtOpenAi: chatHost === OPENAI_API_HOST, embeddingBaseUrl }
}
