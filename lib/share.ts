/** WhatsApp share link with a prefilled message (wa.me works on phones and desktop). */
export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
