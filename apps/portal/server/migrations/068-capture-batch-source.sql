-- Existing-target Finish retains one whole batch source for actor-scoped inverses.
-- New-content/legacy receipts have NULL; Project purge strips the private payload.
ALTER TABLE capture_finish_operations ADD COLUMN batch_source jsonb;
ALTER TABLE capture_finish_operations ADD CONSTRAINT capture_finish_batch_source CHECK (COALESCE(
 batch_source IS NULL OR (project_id IS NOT NULL AND content_id IS NOT NULL AND session_id IS NOT NULL
 AND jsonb_typeof(batch_source)='object' AND octet_length(batch_source::text)<=2097152
 AND batch_source->>'actorId'=actor_id::text AND batch_source->>'contentId'=content_id::text
 AND batch_source->>'captureSessionId'=session_id::text AND batch_source->>'operationId'=operation_id)
,false));
