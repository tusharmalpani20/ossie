/** Original membership action marks, colored by the shared control theme. */
export function InviteMemberIcon() {
  return <svg viewBox="0 0 24 24" fill="none" style={{ width: 20, height: 20 }} aria-hidden="true" focusable="false">
    <circle cx="9" cy="7" r="3" stroke="currentColor" strokeWidth="1.8" />
    <path d="M3 20v-2a6 6 0 0 1 12 0v2M19 7v8M15 11h8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>;
}
export function ManageRoleIcon() {
  return <svg viewBox="0 0 24 24" fill="none" style={{ width: 20, height: 20 }} aria-hidden="true" focusable="false">
    <path d="m12 3 8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <circle cx="12" cy="10" r="2" stroke="currentColor" strokeWidth="1.6" />
    <path d="M8.5 16a3.5 3.5 0 0 1 7 0" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>;
}
export function RemoveMemberIcon() {
  return <svg viewBox="0 0 24 24" fill="none" style={{ width: 24, height: 24 }} aria-hidden="true" focusable="false">
    <path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

/** Opposing arrows show ownership moving between people. */
export function TransferOwnershipIcon() {
  return <svg viewBox="0 0 24 24" fill="none" style={{ width: 22, height: 22 }} aria-hidden="true" focusable="false">
    <circle cx="7" cy="6" r="2.5" stroke="currentColor" strokeWidth="1.8" />
    <circle cx="17" cy="18" r="2.5" stroke="currentColor" strokeWidth="1.8" />
    <path d="M2.5 14v-1a4.5 4.5 0 0 1 9 0M12.5 6H21m-3-3 3 3-3 3M11.5 18H3m3-3-3 3 3 3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}
