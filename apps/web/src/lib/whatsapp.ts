export interface WhatsappMessageInput {
  readonly ownerName: string;
  readonly merchantName: string;
  readonly branchNote: string | null;
  readonly stars: number;
  readonly issues: readonly string[];
  readonly details: string;
}

export function buildWhatsappMessage({ ownerName, merchantName, branchNote, stars, issues, details }: WhatsappMessageInput): string {
  const place = branchNote ? `${merchantName} (${branchNote})` : merchantName;
  const lines = [
    `Hi ${ownerName}, I visited ${place} just now and rated it ${stars}★.`,
    `• Issue(s): ${issues.length > 0 ? issues.join(', ') : 'Not specified'}`,
  ];
  if (details) lines.push(`• Details: ${details}`);
  lines.push('Please let me know how you can make this right.');
  return lines.join('\n');
}

export function whatsappUrl(number: string, message: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
