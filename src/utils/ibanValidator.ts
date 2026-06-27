// Lightweight IBAN checksum validator (without external lib fallback)
export function isValidIBAN(iban: string): boolean {
  if (!iban) return false;
  const clean = iban.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{4,}$/.test(clean)) return false;

  // Move first 4 chars to end
  const rearranged = clean.slice(4) + clean.slice(0, 4);

  // Replace letters with numbers (A=10, B=11, ...)
  const numeric = rearranged.replace(/[A-Z]/g, (c) => (c.charCodeAt(0) - 55).toString());

  // Mod 97
  let remainder = 0;
  for (const chunk of numeric.match(/.{1,7}/g) ?? []) {
    remainder = parseInt(remainder.toString() + chunk, 10) % 97;
  }
  return remainder === 1;
}

// Format IBAN with spaces for display: DE89370400440532013000 => DE89 3704 0044 0532 0130 00
export function formatIBAN(iban: string): string {
  return iban.replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim();
}
