import type { Session } from './api';

export function AccountProfile({ user, organization }: {
  user: NonNullable<Session['user']>;
  organization: Session['organizations'][number] | undefined;
}) {
  return <section className="workspace-profile" aria-label="My profile">
    <h1>My profile</h1>
    <p>Your account details and role in the current Organization.</p>
    <dl className="workspace-card">
      <div><dt>Name</dt><dd>{user.name}</dd></div>
      <div><dt>Email address</dt><dd>{user.email}</dd></div>
      <div><dt>Current Organization</dt><dd>{organization?.name ?? 'No Organization selected'}</dd></div>
      {organization && <div><dt>Organization role</dt><dd>{organization.role === 'admin' ? 'Admin' : 'Member'}</dd></div>}
    </dl>
  </section>;
}
