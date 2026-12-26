/**
 * The phone's contacts, one at a time (Contact Picker: Android). Where it isn't there (iPhone, computer)
 * nothing offers it, so no button does nothing. Only the address picked is read.
 */
type Picked = { name?: string[]; email?: string[] };
type ContactsApi = { select: (props: string[], opts: { multiple: boolean }) => Promise<Picked[]> };

const api = (): ContactsApi | null => {
  if (typeof window === 'undefined' || !('ContactsManager' in window)) return null;
  return (navigator as Navigator & { contacts?: ContactsApi }).contacts ?? null;
};

export const canPickContact = (): boolean => !!api();

/** The email picked; '' for a contact without one, null when the picker was closed. */
export async function pickContactEmail(): Promise<string | null> {
  try {
    const picked = (await api()?.select(['name', 'email'], { multiple: false }))?.[0];
    return picked ? (picked.email?.[0]?.trim().toLowerCase() ?? '') : null;
  } catch {
    return null;
  }
}
