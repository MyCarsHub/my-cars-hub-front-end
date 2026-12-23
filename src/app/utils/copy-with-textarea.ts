/** Cópia do navegador antigo, sem a API de área de transferência. Lança quando ele recusa. */
export function copyWithTextarea(doc: Document, text: string): void {
  const ta = doc.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  doc.body.appendChild(ta);
  ta.select();
  const ok = doc.execCommand('copy');
  doc.body.removeChild(ta);
  if (!ok) throw new Error('copy failed');
}
