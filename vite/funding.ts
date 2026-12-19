/**
 * `__OPENPENCIL_DONATION_URL__`: disabled for IkunD desktop builds so no upstream donation
 * prompts or external sponsorship links are embedded.
 */
export function donationDefine(_root: string): Record<string, string> {
  return { __OPENPENCIL_DONATION_URL__: JSON.stringify(null) }
}
