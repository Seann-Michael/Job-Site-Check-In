/** Shared checks for contact fields. Empty values pass: use them with a required check. */

export function isValidEmail(value: string): boolean {
  const v = value.trim();
  return !v || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
}

export function isValidPhone(value: string): boolean {
  const v = value.trim();
  if (!v) return true;
  if (!/^[+\d\s().x-]+$/i.test(v)) return false;
  const digits = v.replace(/\D/g, "").length;
  return digits >= 7 && digits <= 20;
}

export function isValidWebsite(value: string): boolean {
  const v = value.trim();
  if (!v) return true;
  if (/\s/.test(v)) return false;
  try {
    const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    return url.hostname.includes(".");
  } catch {
    return false;
  }
}

/** The first problem found with a set of contact fields, or null. */
export function contactProblem(contact: {
  phone?: string;
  email?: string;
  website?: string;
}): string | null {
  if (contact.phone && !isValidPhone(contact.phone)) return "Enter a valid phone number";
  if (contact.email && !isValidEmail(contact.email)) return "Enter a valid email address";
  if (contact.website && !isValidWebsite(contact.website)) {
    return "Enter a valid website, such as example.com";
  }
  return null;
}
