import './link-status-badge.css';

export type LinkStatus = 'Active' | 'Expired' | 'Revoked';

export function LinkStatusBadge({ status }: { status: LinkStatus }) {
  return <span className={`link-status-badge link-status-${status.toLowerCase()}`}><span aria-hidden="true" />{status}</span>;
}
