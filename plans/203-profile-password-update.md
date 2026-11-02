# Password update and session revocation

Historical note: this plan originally used a 12-character minimum. The current
account password policy, updated on 2026-11-02, is 8–128 characters for signup
and password changes; see `docs/product-spec.md`.

The user explicitly approved a Security card with current/new/confirmation
password fields and Update password. Existing shared PasswordInput, Field and
Button provide reveal, labels, invalid borders and accessible descriptions.
Passwords exist only in component memory, never URLs/browser storage. Dirty
passwords share the profile discard guard; pending updates block leaving and
duplicate submit. Confirmed success clears credentials. Unknown responses clear
credentials and explain that the new password may already be active rather than
automatically replaying. Password reset/email changes remain deferred.

POST `/api/account/password` requires an authenticated same-origin JSON request,
the current password, a different12–128-character new password and matching
confirmation. Argon2id is unchanged from signup. The atomic transaction retains
the current portal session and revokes other portal/extension sessions and all
unconsumed extension approvals. The card states this consequence before submit.
Audit stores only revocation counts, never passwords/hashes or private identity.

The per-account password advisory lock precedes sorted session locks, User and
approval locks. All existing-account session creation (sign-in/extension exchange)
shares that advisory fence. Sign-in rechecks the freshly locked password hash and
identity before insertion; exchange rereads its grant after waiting. Final
database-clock session checks roll back expired requests even after lock waits or
hashing. Independent read-only review found no extra lock inversion and requested
fresh sign-in identity, which is included. Existing signup creates a new User.

Verification: password/profile/API/extension suites50 tests/793 assertions passed; final password-boundary rerun7 tests/57 assertions passed. The real HTTP suites cover invalid inputs, method/body/credential boundaries, wrong current password, old/new sign-in, other portal/extension revocation and approval replay, atomic audit rollback, late expiry, concurrent password updates and a deterministic queued old-password sign-in race. `bun run check` passed after final UI changes. Root verified desktop and390px Security layouts, empty-submit first-invalid focus, linked multi-field summary, password/autocomplete/aria-invalid attributes and reachable mobile actions. No real password was entered or changed in the manually signed-in browser; successful mutation/clearing is API-tested and source-reviewed, not claimed as a native credential-entry journey. Temporary test tabs closed and user server left running.
