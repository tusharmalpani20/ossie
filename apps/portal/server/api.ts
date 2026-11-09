import { loadEmailConfiguration, type EmailConfiguration } from "./email-delivery";
import { passwordRecoveryRoutes } from "./password-recovery";
import type { CaptureFinishService } from './capture-finish';
import { captureBatchRoutes, type CaptureBatchService } from './capture-batch-routes';
import {projectOverviewRoutes} from './project-overview';
import { scopedSearchRoutes } from './scoped-search';
import {organizationOverviewRoutes} from './organization-overview';
import {demoTextNoteSaveRoutes} from './demo-text-note-save-routes';
import {demoTextNoteRoutes} from './demo-text-note-routes';
import {demoHighlightSaveRoutes} from './demo-highlight-save-routes';
import {demoHighlightRoutes} from './demo-highlight-routes';
import {demoCtaSaveRoutes} from './demo-cta-save-routes';
import { contentDuplicationRoutes, type ContentDuplicateService } from './content-duplication-routes';
import { contentLifecycleRoutes, type ContentLifecycleService } from './content-lifecycle-routes';
import { contentRecoveryRoutes, type ContentRecoveryService } from './content-recovery-routes';
import { documentExportRoutes } from './document-export-routes';
import { documentLinkPreviewRoutes } from './document-link-preview';
import { documentLinkRoutes } from './document-link-routes';
import { publicDocumentLinkRoutes } from './public-document-links';
import { publicLinkRoutes } from './public-links';
import { publicDemoAnalyticsRoutes } from './demo-analytics-routes';
import { demoLinkPreviewRoutes } from './demo-link-preview';
import { publicDocumentAnalyticsRoutes, documentLinkAnalyticsRoutes } from './document-analytics-routes';
import { projectDocumentAnalyticsRoutes, documentAnalyticsSummaryRoutes } from './project-document-analytics-routes';
import { projectAnalyticsRoutes } from './project-analytics-routes';
import { projectLinkTargetRoutes } from './project-link-target-routes';
import { projectSharedLinkRoutes } from './project-shared-link-routes';
import {demoGuideRoutes} from './demo-guide-routes';
import {demoCtaRoutes} from './demo-cta-routes';
import {demoGuideDestinationRoutes} from './demo-guide-destination-routes';
import {demoChapterMoveRoutes} from './demo-chapter-move-routes';
import {demoScreenMoveRoutes} from './demo-screen-move-routes';
import {demoChapterRoutes} from './demo-chapter-routes';
import {demoScreenRoutes} from "./demo-screen-routes";
import { demoScreenReplacementRoutes } from "./demo-screen-replacement-routes";
import { demoScreenCropRoutes } from "./demo-screen-crop-routes";
import { documentGifRoutes } from "./document-gif-routes";
import { documentDividerRoutes } from "./document-divider-routes";
import { documentHeaderRoutes } from "./document-header-routes";
import { documentStepRoutes } from "./document-step-routes";
import { documentCalloutRoutes } from "./document-callout-routes";
import { documentRedactionHistoryRoutes } from "./document-redaction-history-routes";
import { documentAttachmentHistoryRoutes } from "./document-attachment-history-routes";
import { documentRemovalHistoryRoutes } from "./document-removal-history-routes";
import { documentReplacementHistoryRoutes } from "./document-replacement-history-routes";
import { documentAnnotationHistoryRoutes } from "./document-annotation-history-routes";
import { documentAttachmentRoutes } from "./document-attachment-routes";
import { stepScreenshotCaptureTargetRoutes, type StepScreenshotCaptureTargetService } from './step-screenshot-capture-target-routes';
import { stepScreenshotCaptureReturnRoutes, type StepScreenshotCaptureReturnService } from './step-screenshot-capture-return-routes';
import { documentRemovalRoutes } from "./document-removal-routes";
import { documentReplacementRoutes } from "./document-replacement-routes";
import { documentRedactionRoutes } from "./document-redaction-routes";
import { documentAnnotationRoutes } from "./document-annotation-routes";
import { documentRestoreRoutes } from "./document-restore-routes";
import { documentHistoryRoutes } from "./document-history";
import { publicationRoutes } from "./publication-routes";
import { contentPublicationAppearanceRoutes } from "./content-publication-appearance";
import { documentMoveRoutes, type DocumentMoveService } from "./document-move-routes";
import { contentRoutes } from "./contents";
import type { SQL, TransactionSQL } from "bun";
import { ApiError, assertCurrentSession, requiredId, jsonBody, value, audit, authenticatedMutation as mutate, type Session } from "./core";
import { projectMembershipRoutes } from "./project-membership";
import { organizationMemberRoutes } from "./organization-members";
import { organizationAppearanceRoutes } from "./organization-appearance-routes";
import { projectRoutes } from "./projects";
import { invitationAdminRoutes } from "./invitation-admin";
import { projectLifecycleRoutes } from "./project-lifecycle";
import { projectMediaRoutes } from "./project-media";
import { mediaStorageConfig, type MediaStorageOptions } from "./media-storage";
import { extensionRoutes } from "./extension-auth";
import { createHash, randomBytes } from "node:crypto";
import { readPortalSession } from "./portal-session";
import { accountProfileRoutes } from './account-profile';
import { accountPasswordRoutes, lockAccountPassword } from './account-password';

const cookieName = "ossie_session";
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const randomCredential = () => randomBytes(32).toString("base64url");
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
function cookie(request: Request, credential: string, clear = false, publicOrigin?: string) {
  const secure = new URL(publicOrigin || request.url).protocol === "https:";
  return `${cookieName}=${credential}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${clear ? 0 : 2592000}${secure ? "; Secure" : ""}`;
}
export function createApi(db: SQL, publicOrigin?: string, storageOptions?: MediaStorageOptions, documentMoves?: (DocumentMoveService & Partial<ContentLifecycleService> & Partial<ContentRecoveryService> & Partial<ContentDuplicateService> & Partial<CaptureBatchService> & Partial<CaptureFinishService> & Partial<StepScreenshotCaptureTargetService> & Partial<StepScreenshotCaptureReturnService>) | null, emailConfiguration: EmailConfiguration = loadEmailConfiguration({})) {
  const configuredOrigin = publicOrigin ? new URL(publicOrigin).origin : undefined;
  const emailConfig = { ...emailConfiguration, publicOrigin: configuredOrigin || emailConfiguration.publicOrigin };
  const storage = mediaStorageConfig(storageOptions);
  async function state(auth: Session | null, queryDb: SQL | TransactionSQL = db) {
    if (!auth) return { user: null, organizations: [], activeOrganizationId: null };
    const organizations = await queryDb`SELECT o.id::text,o.name,o.slug,m.role,o.internal_theme AS "internalTheme",o.internal_font_pair AS "internalFontPair",o.publication_theme AS "publicationTheme"
      FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=${auth.user_id} ORDER BY o.created_at,o.id`;
    const activeOrganizationId = organizations.some((o: { id: string }) => o.id === auth.active_organization_id) ? auth.active_organization_id : null;
    return { user: { id: auth.user_id, name: auth.name, email: auth.email }, organizations, activeOrganizationId };
  }
  const authenticatedMutation = <T>(auth: Session, work: (tx: TransactionSQL) => Promise<T>) => mutate(db, auth, work);
  async function invitation(token: string) {
    if (!tokenPattern.test(token)) throw new ApiError(404, "This invitation is unavailable.");
    const rows = await db`SELECT i.id::text,i.organization_id::text,i.role,i.recipient_email,o.name FROM invitations i JOIN organizations o ON o.id=i.organization_id
      WHERE i.credential_digest=${digest(token)} AND i.revoked_at IS NULL AND i.accepted_at IS NULL AND i.expires_at>now()`;
    if (!rows[0]) throw new ApiError(404, "This invitation is unavailable.");
    return rows[0];
  }
  return async function handle(request: Request, clientAddress?: unknown): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const respond = (data: unknown, status = 200, headers?: HeadersInit) => Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
    try {
      const demoAnalyticsResponse = await publicDemoAnalyticsRoutes(db, request, configuredOrigin);
      if (demoAnalyticsResponse) return demoAnalyticsResponse;
      const publicAnalyticsResponse = await publicDocumentAnalyticsRoutes(db, request, configuredOrigin);
      if (publicAnalyticsResponse) return publicAnalyticsResponse;
      const neutralPublicLinkResponse = await publicLinkRoutes(db, storage, request);
      if (neutralPublicLinkResponse) return neutralPublicLinkResponse;
      const publicLinkResponse = await publicDocumentLinkRoutes(db, storage, request, configuredOrigin);
      if (publicLinkResponse) return publicLinkResponse;
      const recoveryResponse = await passwordRecoveryRoutes(db, request, emailConfig, typeof clientAddress === "string" ? clientAddress : undefined);
      if (recoveryResponse) return recoveryResponse;
      const auth = await readPortalSession(db, request);
      const appearanceResponse = await organizationAppearanceRoutes(db, request, auth, configuredOrigin);
      if (appearanceResponse) return appearanceResponse;
      const analyticsResponse = await documentLinkAnalyticsRoutes(db, request, auth);
      if (analyticsResponse) return analyticsResponse;
      const linkTargetsResponse = await projectLinkTargetRoutes(db, request, auth);
      if (linkTargetsResponse) return linkTargetsResponse;
      const sharedLinksResponse = await projectSharedLinkRoutes(db, request, auth, configuredOrigin);
      if (sharedLinksResponse) return sharedLinksResponse;
      const allProjectAnalyticsResponse = await projectAnalyticsRoutes(db, request, auth);
      if (allProjectAnalyticsResponse) return allProjectAnalyticsResponse;
      const projectAnalyticsResponse = await projectDocumentAnalyticsRoutes(db, request, auth);
      if (projectAnalyticsResponse) return projectAnalyticsResponse;
      const documentSummaryResponse = await documentAnalyticsSummaryRoutes(db, request, auth);
      if (documentSummaryResponse) return documentSummaryResponse;
      const exportResponse = await documentExportRoutes(db, storage, request, auth, configuredOrigin);
      if (exportResponse) return exportResponse;
      const previewResponse = await documentLinkPreviewRoutes(db, storage, request, auth);
      if (previewResponse) return previewResponse;
      const demoPreviewResponse = await demoLinkPreviewRoutes(db, storage, request, auth);
      if (demoPreviewResponse) return demoPreviewResponse;
      const linkResponse = await documentLinkRoutes(db, request, auth, configuredOrigin);
      if (linkResponse) return linkResponse;
      const extensionResponse = await extensionRoutes(db, storage, request, auth, configuredOrigin, documentMoves);
      if (extensionResponse) return extensionResponse;
      const contentDuplicationResponse = await contentDuplicationRoutes(request,auth,documentMoves,configuredOrigin);
      if(contentDuplicationResponse)return contentDuplicationResponse;
      const contentLifecycleResponse = await contentLifecycleRoutes(request,auth,documentMoves,configuredOrigin);
      if(contentLifecycleResponse)return contentLifecycleResponse;
      const contentRecoveryResponse = await contentRecoveryRoutes(request,auth,documentMoves);
      if(contentRecoveryResponse)return contentRecoveryResponse;
      const calloutResponse = await documentCalloutRoutes(request,auth,documentMoves,configuredOrigin);
      if(calloutResponse)return calloutResponse;
      const guideDestinationResponse=await demoGuideDestinationRoutes(request,auth,documentMoves,configuredOrigin);
      if(guideDestinationResponse)return guideDestinationResponse;
      const demoChapterMoveResponse=await demoChapterMoveRoutes(request,auth,documentMoves,configuredOrigin);
      if(demoChapterMoveResponse)return demoChapterMoveResponse;
      const demoScreenMoveResponse=await demoScreenMoveRoutes(request,auth,documentMoves,configuredOrigin);
      if(demoScreenMoveResponse)return demoScreenMoveResponse;
      const demoGuideResponse=await demoGuideRoutes(request,auth,documentMoves,configuredOrigin);
      if(demoGuideResponse)return demoGuideResponse;
      const demoHighlightSaveResponse=await demoHighlightSaveRoutes(request,auth,documentMoves,configuredOrigin);
      if(demoHighlightSaveResponse)return demoHighlightSaveResponse;
      const demoCtaSaveResponse=await demoCtaSaveRoutes(request,auth,documentMoves,configuredOrigin);
      if(demoCtaSaveResponse)return demoCtaSaveResponse;
      const demoTextNoteSaveResponse=await demoTextNoteSaveRoutes(request,auth,documentMoves,configuredOrigin);
      if(demoTextNoteSaveResponse)return demoTextNoteSaveResponse;
      const demoTextNoteResponse=await demoTextNoteRoutes(request,auth,documentMoves,configuredOrigin);
      if(demoTextNoteResponse)return demoTextNoteResponse;
      const demoHighlightResponse=await demoHighlightRoutes(request,auth,documentMoves,configuredOrigin);
      if(demoHighlightResponse)return demoHighlightResponse;
      const demoCtaResponse=await demoCtaRoutes(request,auth,documentMoves,configuredOrigin);
      if(demoCtaResponse)return demoCtaResponse;
      const demoChapterResponse=await demoChapterRoutes(request,auth,documentMoves,configuredOrigin);
      if(demoChapterResponse)return demoChapterResponse;
      const demoReplacementResponse = await demoScreenReplacementRoutes(request, auth, documentMoves, configuredOrigin);
      if (demoReplacementResponse) return demoReplacementResponse;
      const demoCropResponse = await demoScreenCropRoutes(request, auth, documentMoves, configuredOrigin);
      if (demoCropResponse) return demoCropResponse;
      const demoScreenResponse=await demoScreenRoutes(request,auth,documentMoves,configuredOrigin);
      if(demoScreenResponse)return demoScreenResponse;
      const gifResponse = await documentGifRoutes(request,auth,documentMoves,configuredOrigin);
      if(gifResponse)return gifResponse;
      const dividerResponse = await documentDividerRoutes(request,auth,documentMoves,configuredOrigin);
      if(dividerResponse)return dividerResponse;
      const headerResponse = await documentHeaderRoutes(request,auth,documentMoves,configuredOrigin);
      if(headerResponse)return headerResponse;
      const captureBatchResponse = await captureBatchRoutes(request,auth,documentMoves,configuredOrigin);
      if (captureBatchResponse) return captureBatchResponse;
      const stepResponse = await documentStepRoutes(request,auth,documentMoves,configuredOrigin);
      if(stepResponse)return stepResponse;
      const redactionHistoryResponse = await documentRedactionHistoryRoutes(request,auth,documentMoves,configuredOrigin);
      if(redactionHistoryResponse)return redactionHistoryResponse;
      const attachmentHistoryResponse = await documentAttachmentHistoryRoutes(request,auth,documentMoves,configuredOrigin);
      if(attachmentHistoryResponse)return attachmentHistoryResponse;
      const removalHistoryResponse = await documentRemovalHistoryRoutes(request,auth,documentMoves,configuredOrigin);
      if(removalHistoryResponse)return removalHistoryResponse;
      const replacementHistoryResponse = await documentReplacementHistoryRoutes(request,auth,documentMoves,configuredOrigin);
      if(replacementHistoryResponse)return replacementHistoryResponse;
      const annotationHistoryResponse = await documentAnnotationHistoryRoutes(request,auth,documentMoves,configuredOrigin);
      if(annotationHistoryResponse)return annotationHistoryResponse;
      const screenshotCaptureTargetResponse = await stepScreenshotCaptureTargetRoutes(request, auth, documentMoves);
      if (screenshotCaptureTargetResponse) return screenshotCaptureTargetResponse;
      const screenshotCaptureReturnResponse = await stepScreenshotCaptureReturnRoutes(request, auth, documentMoves);
      if (screenshotCaptureReturnResponse) return screenshotCaptureReturnResponse;
      const attachmentResponse = await documentAttachmentRoutes(request,auth,documentMoves,configuredOrigin);
      if(attachmentResponse)return attachmentResponse;
      const removalResponse = await documentRemovalRoutes(request,auth,documentMoves,configuredOrigin);
      if(removalResponse)return removalResponse;
      const replacementResponse = await documentReplacementRoutes(request,auth,documentMoves,configuredOrigin);
      if(replacementResponse)return replacementResponse;
      const redactionResponse = await documentRedactionRoutes(request,auth,documentMoves,configuredOrigin);
      if(redactionResponse)return redactionResponse;
      const annotationResponse = await documentAnnotationRoutes(request,auth,documentMoves,configuredOrigin);
      if(annotationResponse)return annotationResponse;
      const moveResponse = await documentMoveRoutes(request,auth,documentMoves,configuredOrigin);
      if (moveResponse) return moveResponse;
      const restoreResponse = await documentRestoreRoutes(request, auth, documentMoves, configuredOrigin);
      if (restoreResponse) return restoreResponse;
      const historyResponse = await documentHistoryRoutes(db, request, auth);
      if (historyResponse) return historyResponse;
      const publicationAppearanceResponse = await contentPublicationAppearanceRoutes(db, request, auth);
      if (publicationAppearanceResponse) return publicationAppearanceResponse;
      const publicationResponse = await publicationRoutes(db, storage, request, auth, configuredOrigin);
      if (publicationResponse) return publicationResponse;
      const contentResponse = await contentRoutes(db, request, auth, configuredOrigin);
      if (contentResponse) return contentResponse;
      const mediaResponse = await projectMediaRoutes(db, storage, request, auth, configuredOrigin);
      if (mediaResponse) return mediaResponse;
      const lifecycleResponse = await projectLifecycleRoutes(db, request, auth, configuredOrigin);
      if (lifecycleResponse) return lifecycleResponse;
      const invitationAdminResponse = await invitationAdminRoutes(db, request, auth, configuredOrigin, emailConfig);
      if (invitationAdminResponse) return invitationAdminResponse;
      const organizationMemberResponse = await organizationMemberRoutes(db, request, auth, configuredOrigin);
      if (organizationMemberResponse) return organizationMemberResponse;
      const membershipResponse = await projectMembershipRoutes(db, request, auth, configuredOrigin);
      if (membershipResponse) return membershipResponse;
      const searchResponse = await scopedSearchRoutes(db, request, auth);
      if (searchResponse) return searchResponse;
      const overviewResponse = await organizationOverviewRoutes(db, request, auth);
      if (overviewResponse) return overviewResponse;
      const projectOverviewResponse = await projectOverviewRoutes(db, request, auth);
      if (projectOverviewResponse) return projectOverviewResponse;
      const projectResponse = await projectRoutes(db, request, auth, configuredOrigin);
      if (projectResponse) return projectResponse;
      const profileResponse = await accountProfileRoutes(db, request, auth, configuredOrigin);
      if (profileResponse) return profileResponse;
      const passwordResponse = await accountPasswordRoutes(db, request, auth, configuredOrigin);
      if (passwordResponse) return passwordResponse;
      if (request.method === "GET" && path === "/api/session") {
        if (!auth) return respond(await state(null));
        return respond(await authenticatedMutation(auth, async tx => {
          // Refresh context after the lock wait; the initial authentication snapshot
          // may precede an Organization switch or a self-membership mutation.
          const sessions = await tx`SELECT active_organization_id::text FROM sessions WHERE id=${auth.id}`;
          return await state({ ...auth, active_organization_id: sessions[0].active_organization_id }, tx);
        }));
      }
      if (request.method === "GET" && /^\/api\/invitations\/[^/]+$/.test(path)) {
        const invite = await invitation(path.split("/")[3]!);
        if (!auth) return respond({ available: true });
        if (invite.recipient_email && invite.recipient_email !== auth.email.toLowerCase()) throw new ApiError(403, "Sign in with the email address that received this invitation.");
        const membership = await db`SELECT id FROM organization_memberships WHERE user_id=${auth.user_id} AND organization_id=${invite.organization_id}`;
        return respond({ available: true, organization: { id: invite.organization_id, name: invite.name }, role: invite.role, alreadyMember: !!membership[0] });
      }
      if (request.method !== "POST") throw new ApiError(404, "This endpoint is unavailable.");
      const body = await jsonBody(request, configuredOrigin);
      if (path === "/api/auth/signup" || path === "/api/auth/signin") {
        const email = value(body, "email").trim().toLowerCase();
        const password = value(body, "password");
        if (path.endsWith("signup")) {
          const name = value(body, "name").trim();
          const fields: Record<string, string> = {};
          if (!name || name.length > 120) fields.name = "Enter a name of 1–120 characters.";
          if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fields.email = "Enter a valid email address.";
          if (password.length < 8 || password.length > 128) fields.password = "Use a password of 8–128 characters.";
          if (password !== value(body, "confirmation")) fields.confirmation = "The passwords do not match.";
          if (Object.keys(fields).length) throw new ApiError(422, "Check the highlighted fields.", fields);
          const passwordHash = await Bun.password.hash(password, { algorithm: "argon2id" });
          const credential = randomCredential();
          let userId: string;
          try {
            userId = await db.begin(async tx => {
              const users = await tx`INSERT INTO users(name,email,password_hash) VALUES (${name},${email},${passwordHash}) RETURNING id::text`;
              const id = users[0].id;
              const sessions = await tx`INSERT INTO sessions(user_id,credential_digest) VALUES (${id},${digest(credential)}) RETURNING id::text`;
              await audit(tx, id, null, id, "user.created");
              await audit(tx, id, null, sessions[0].id, "session.created");
              return id;
            });
          } catch (error) {
            if ((error as { errno?: string }).errno === "23505") throw new ApiError(409, "An account with this email already exists. Sign in to continue.", { email: "This email is already registered." });
            throw error;
          }
          return respond(await state({ id: "", user_id: userId, name, email, active_organization_id: null }), 201, { "Set-Cookie": cookie(request, credential, false, configuredOrigin) });
        }
        const users = email.length <= 254 && password.length <= 128 ? await db`SELECT id::text,name,email,password_hash FROM users WHERE email=${email}` : [];
        // Verify a fixed dummy hash as well, so an unknown account still performs password work.
        const hash = users[0]?.password_hash || await dummyPasswordHash;
        const valid = await Bun.password.verify(password.slice(0, 128), hash);
        if (!users[0] || !valid) throw new ApiError(401, "The email or password is incorrect.");
        const user = users[0];
        const credential = randomCredential();
        const signed = await db.begin(async tx => {
          // Fence session creation against password changes, then recheck the
          // locked hash: the initial verification may precede a password update.
          await lockAccountPassword(tx, user.id);
          const current = (await tx`SELECT id::text,name,email,password_hash FROM users WHERE id=${user.id} FOR UPDATE`)[0];
          if (!current || !await Bun.password.verify(password, current.password_hash)) throw new ApiError(401, "The email or password is incorrect.");
          const rows = await tx`INSERT INTO sessions(user_id,credential_digest) VALUES (${current.id},${digest(credential)}) RETURNING id::text`;
          await audit(tx, current.id, null, rows[0].id, "session.created");
          return { id: rows[0].id, user_id: current.id, name: current.name, email: current.email, active_organization_id: null };
        });
        return respond(await state(signed), 200, { "Set-Cookie": cookie(request, credential, false, configuredOrigin) });
      }
      if (!auth) throw new ApiError(401, "Sign in to continue.");
      if (path === "/api/auth/signout") {
        await authenticatedMutation(auth, async tx => {
          const deleted = await tx`DELETE FROM sessions WHERE id=${auth.id} RETURNING id::text`;
          if (deleted[0]) await audit(tx, auth.user_id, null, auth.id, "session.revoked");
        });
        return respond({ ok: true }, 200, { "Set-Cookie": cookie(request, "", true, configuredOrigin) });
      }
      if (path === "/api/organizations") {
        const name = value(body, "name").trim();
        const slug = value(body, "slug").trim().toLowerCase();
        const fields: Record<string, string> = {};
        if (!name || name.length > 120) fields.name = "Enter an Organization name of 1–120 characters.";
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 2 || slug.length > 63) fields.slug = "Use 2–63 lowercase letters, numbers, and single hyphens.";
        if (Object.keys(fields).length) throw new ApiError(422, "Check the highlighted fields.", fields);
        try {
          auth.active_organization_id = await authenticatedMutation(auth, async tx => {
            const rows = await tx`INSERT INTO organizations(name,slug,
              internal_appearance_actor_id,internal_appearance_actor_name,
              publication_appearance_actor_id,publication_appearance_actor_name)
              VALUES (${name},${slug},${auth.user_id},${auth.name},${auth.user_id},${auth.name}) RETURNING id::text`;
            const id = rows[0].id;
            await tx`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${id},${auth.user_id},'admin')`;
            await tx`UPDATE sessions SET active_organization_id=${id} WHERE id=${auth.id}`;
            await audit(tx, auth.user_id, id, id, "organization.created", { name, slug });
            await audit(tx, auth.user_id, id, id, "membership.created", { userId: auth.user_id, role: "admin" });
            return id;
          });
        } catch (error) {
          if ((error as { errno?: string }).errno === "23505") throw new ApiError(409, "This Organization URL is already in use.", { slug: "Choose another URL slug." });
          throw error;
        }
        return respond(await state(auth), 201);
      }
      if (path === "/api/organizations/select") {
        const organizationId = requiredId(value(body, "organizationId"));
        await authenticatedMutation(auth, async tx => {
          await tx`SELECT id FROM organizations WHERE id=${organizationId} FOR UPDATE`;
          await assertCurrentSession(tx, auth);
          const memberships = await tx`SELECT id FROM organization_memberships WHERE organization_id=${organizationId} AND user_id=${auth.user_id} FOR UPDATE`;
          if (!memberships[0]) throw new ApiError(403, "This Organization is unavailable.");
          await tx`UPDATE sessions SET active_organization_id=${organizationId} WHERE id=${auth.id}`;
        });
        auth.active_organization_id = organizationId;
        return respond(await state(auth));
      }
      if (/^\/api\/invitations\/[^/]+\/accept$/.test(path)) {
        const token = path.split("/")[3]!;
        if (!tokenPattern.test(token)) throw new ApiError(404, "This invitation is unavailable.");
        auth.active_organization_id = await authenticatedMutation(auth, async tx => {
          const scope = await tx`SELECT organization_id::text FROM invitations WHERE credential_digest=${digest(token)}`;
          if (!scope[0]) throw new ApiError(404, "This invitation is unavailable.");
          // Revocation and membership changes acquire this lock before their dependent rows.
          await tx`SELECT id FROM organizations WHERE id=${scope[0].organization_id} FOR UPDATE`;
          await assertCurrentSession(tx, auth);
          const locked = await tx`SELECT id::text FROM invitations WHERE credential_digest=${digest(token)} FOR UPDATE`;
          if (!locked[0]) throw new ApiError(404, "This invitation is unavailable.");
          // Check expiry after acquiring the row lock; waiting must not extend credential validity.
          const rows = await tx`SELECT id::text,organization_id::text,role,recipient_email FROM invitations WHERE id=${locked[0].id}
            AND revoked_at IS NULL AND accepted_at IS NULL AND expires_at>clock_timestamp()`;
          const invite = rows[0];
          if (!invite) throw new ApiError(404, "This invitation is unavailable.");
          const account = (await tx`SELECT email FROM users WHERE id=${auth.user_id} FOR UPDATE`)[0];
          if (invite.recipient_email && invite.recipient_email !== account?.email?.toLowerCase()) throw new ApiError(403, "Sign in with the email address that received this invitation.");
          const created = await tx`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${invite.organization_id},${auth.user_id},${invite.role})
            ON CONFLICT(organization_id,user_id) DO NOTHING RETURNING id::text`;
          // An existing member's role never changes, but their explicit acceptance consumes the single-use credential.
          await tx`UPDATE invitations SET accepted_at=now(),accepted_by=${auth.user_id} WHERE id=${invite.id}`;
          await tx`UPDATE sessions SET active_organization_id=${invite.organization_id} WHERE id=${auth.id}`;
          if (created[0]) await audit(tx, auth.user_id, invite.organization_id, created[0].id, "membership.created", { userId: auth.user_id, role: invite.role });
          await audit(tx, auth.user_id, invite.organization_id, invite.id, "invitation.accepted", { alreadyMember: !created[0] });
          return invite.organization_id;
        });
        return respond(await state(auth));
      }
      throw new ApiError(404, "This endpoint is unavailable.");
    } catch (error) {
      if (error instanceof ApiError) return respond({ error: error.message, ...(error.fields ? { fields: error.fields } : {}), ...error.data }, error.status);
      // Never log request bodies, raw credentials, SQL parameters, or database connection strings.
      return respond({ error: "Ossie could not complete this request. Try again." }, 503);
    }
  };
}
const dummyPasswordHash = Bun.password.hash("ossie-dummy-password-for-timing", { algorithm: "argon2id" });
