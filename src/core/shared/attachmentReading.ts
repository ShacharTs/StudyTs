export const ATTACHMENT_READ_FAILED = 'ATTACHMENT_READ_FAILED';
export const ATTACHMENT_DRAFT_RULE = 'Continue without attachment grounding only if the user explicitly requests a labeled draft.';
export const ATTACHMENT_SOURCE_RULE =
  'When a request is based on an attachment, verify its extracted content before using it. If extraction fails or is unverified, report the attachment error and stop. Canvas, Spaces, notebooks, and unrelated course material cannot substitute for the attachment. Create slide-based lessons or videos only from verified slide content. ' + ATTACHMENT_DRAFT_RULE;
