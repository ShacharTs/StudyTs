/** The only place API versions are pinned. Last checked against the changelogs on 2026-10-07; re-check before bumping. */
export const API_VERSIONS = {
  anthropic: { version: '2023-06-01', headerName: 'anthropic-version', changelogUrl: 'https://docs.anthropic.com/en/api/versioning' },
  gemini: { version: 'v1beta', basePath: 'v1beta', changelogUrl: 'https://ai.google.dev/gemini-api/docs/changelog' },
  openAiCompatible: { version: 'v1', changelogUrl: 'https://platform.openai.com/docs/changelog' },
} as const;
