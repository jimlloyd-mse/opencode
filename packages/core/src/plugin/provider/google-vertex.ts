import { Effect } from "effect"
import { PluginV2 } from "../../plugin"
import { ProviderV2 } from "../../provider"

function resolveProject(options: Record<string, any>) {
  // models.dev advertises GOOGLE_VERTEX_PROJECT for Vertex, while Google SDKs
  // and ADC examples commonly use the broader Google Cloud project aliases.
  return (
    options.project ??
    process.env.GOOGLE_VERTEX_PROJECT ??
    process.env.GOOGLE_CLOUD_PROJECT ??
    process.env.GCP_PROJECT ??
    process.env.GCLOUD_PROJECT
  )
}

function resolveLocation(options: Record<string, any>) {
  return (
    options.location ??
    process.env.GOOGLE_VERTEX_LOCATION ??
    process.env.GOOGLE_CLOUD_LOCATION ??
    process.env.VERTEX_LOCATION ??
    "us-central1"
  )
}

function vertexEndpoint(location: string) {
  return location === "global" ? "aiplatform.googleapis.com" : `${location}-aiplatform.googleapis.com`
}

function replaceVertexVars(value: string, project: string | undefined, location: string) {
  // Vertex OpenAI-compatible endpoints are stored as templates in the catalog;
  // expand them after provider config/env project and location have been resolved.
  return value
    .replaceAll("${GOOGLE_VERTEX_PROJECT}", project ?? "${GOOGLE_VERTEX_PROJECT}")
    .replaceAll("${GOOGLE_VERTEX_LOCATION}", location)
    .replaceAll("${GOOGLE_VERTEX_ENDPOINT}", vertexEndpoint(location))
}

function authFetch(fetchWithRuntimeOptions?: unknown) {
  // Native Vertex SDKs handle ADC internally. OpenAI-compatible Vertex endpoints
  // do not, so inject a Google access token into their fetch path.
  // The credential is obtained once per authFetch() call and reused across all
  // requests; the credential object caches the access token internally and only
  // contacts the token endpoint when the token is near expiry.
  let credentialPromise: Promise<any> | null = null
  const getCredential = () => {
    if (!credentialPromise)
      credentialPromise = import("google-auth-library").then(({ GoogleAuth }) =>
        new GoogleAuth().getApplicationDefault().then((r) => r.credential),
      )
    return credentialPromise
  }
  return async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const credential = await getCredential()
    const token = await credential.getAccessToken()
    const headers = new Headers(init?.headers)
    headers.set("Authorization", `Bearer ${token.token}`)
    return typeof fetchWithRuntimeOptions === "function"
      ? fetchWithRuntimeOptions(input, { ...init, headers })
      : fetch(input, { ...init, headers })
  }
}

export const GoogleVertexPlugin = PluginV2.define({
  id: PluginV2.ID.make("google-vertex"),
  effect: Effect.gen(function* () {
    return {
      "provider.update": Effect.fn(function* (evt) {
        if (evt.provider.id !== ProviderV2.ID.googleVertex) return
        const project = resolveProject(evt.provider.options.aisdk.provider)
        const location = String(resolveLocation(evt.provider.options.aisdk.provider))
        if (project) evt.provider.options.aisdk.provider.project = project
        evt.provider.options.aisdk.provider.location = location
        if (evt.provider.endpoint.type === "aisdk" && evt.provider.endpoint.url) {
          evt.provider.endpoint.url = replaceVertexVars(evt.provider.endpoint.url, project, location)
        }
        if (
          evt.provider.endpoint.type === "aisdk" &&
          evt.provider.endpoint.package.includes("@ai-sdk/openai-compatible")
        ) {
          evt.provider.options.aisdk.provider.fetch = authFetch(evt.provider.options.aisdk.provider.fetch)
        }
      }),
      "aisdk.sdk": Effect.fn(function* (evt) {
        if (evt.model.providerID === ProviderV2.ID.googleVertex && evt.package.includes("@ai-sdk/openai-compatible")) {
          evt.options.fetch = authFetch(evt.options.fetch)
          return
        }
        if (evt.package !== "@ai-sdk/google-vertex") return
        const mod = yield* Effect.promise(() => import("@ai-sdk/google-vertex"))
        const project = resolveProject(evt.options)
        const location = resolveLocation(evt.options)
        const options = { ...evt.options }
        delete options.fetch
        evt.sdk = mod.createVertex({
          ...options,
          project,
          location,
        })
      }),
      "aisdk.language": Effect.fn(function* (evt) {
        if (evt.model.providerID !== ProviderV2.ID.googleVertex) return
        evt.language = evt.sdk.languageModel(String(evt.model.apiID).trim())
      }),
    }
  }),
})

export const GoogleVertexAnthropicPlugin = PluginV2.define({
  id: PluginV2.ID.make("google-vertex-anthropic"),
  effect: Effect.gen(function* () {
    return {
      "provider.update": Effect.fn(function* (evt) {
        if (evt.provider.id !== ProviderV2.ID.make("google-vertex-anthropic")) return
        const project =
          evt.provider.options.aisdk.provider.project ??
          process.env.GOOGLE_CLOUD_PROJECT ??
          process.env.GCP_PROJECT ??
          process.env.GCLOUD_PROJECT
        const location =
          evt.provider.options.aisdk.provider.location ??
          process.env.GOOGLE_CLOUD_LOCATION ??
          process.env.VERTEX_LOCATION ??
          "global"
        if (project) evt.provider.options.aisdk.provider.project = project
        evt.provider.options.aisdk.provider.location = location
      }),
      "aisdk.sdk": Effect.fn(function* (evt) {
        if (evt.package !== "@ai-sdk/google-vertex/anthropic") return
        const mod = yield* Effect.promise(() => import("@ai-sdk/google-vertex/anthropic"))
        // The SDK's internal getAuth() uses reference equality to cache the GoogleAuth
        // instance: `if (!authInstance || options !== authOptions)`. When googleAuthOptions
        // is undefined the SDK evaluates `getAuth(undefined || {})`, producing a fresh {}
        // literal on every request — so the cache never hits and a new GoogleAuth (and a
        // full ADC round-trip) runs on every LLM call. Passing a stable non-undefined
        // reference here makes the equality check succeed on subsequent requests.
        evt.sdk = mod.createVertexAnthropic({
          ...evt.options,
          project:
            typeof evt.options.project === "string"
              ? evt.options.project
              : (process.env.GOOGLE_CLOUD_PROJECT ?? process.env.GCP_PROJECT ?? process.env.GCLOUD_PROJECT),
          location:
            typeof evt.options.location === "string"
              ? evt.options.location
              : (process.env.GOOGLE_CLOUD_LOCATION ?? process.env.VERTEX_LOCATION ?? "global"),
          googleAuthOptions: evt.options.googleAuthOptions ?? {},
        })
      }),
      "aisdk.language": Effect.fn(function* (evt) {
        if (evt.model.providerID !== ProviderV2.ID.make("google-vertex-anthropic")) return
        evt.language = evt.sdk.languageModel(String(evt.model.apiID).trim())
      }),
    }
  }),
})
