export const formalReviewResourceKey='owner_formal_review_resources_v1';
export const compositionReviewResourceKey='owner_composition_review_resources_v1';
/** Additional exact consumer; ordinary receivers retain their own binding. */
export const formalResourceAdmission=`EXISTS(SELECT 1 FROM events a JOIN operations o ON o.id=json_extract(NEW.data,'$.originalOperation') JOIN claims c ON c.operation=o.id AND c.generation=o.generation JOIN events s ON s.object=o.id AND s.kind='formal_review_stage_prepared' JOIN blobs b ON b.hash=json_extract(s.data,'$.sha256') AND CAST(b.bytes AS TEXT)=json_extract(s.data,'$.value') WHERE a.kind='member_resource_claim_admitted' AND a.object=NEW.object AND a.id=(SELECT MAX(id) FROM events) AND json_extract(a.data,'$.requestSha256')=json_extract(NEW.data,'$.requestSha256') AND json_extract(a.data,'$.operation')=o.id AND o.status='running' AND json_type(o.result,'$.formalReview')='object' AND json_extract(o.result,'$.formalReview.controllerReturned') IS NOT 1 AND json_extract(a.data,'$.formalStageKey')=json_extract(s.data,'$.value.stage.key') AND json_extract(a.data,'$.formalStageSha256')=json_extract(s.data,'$.value.planSha256') AND json_extract(a.data,'$.formalAuthorityIntent')=json_extract(s.data,'$.value.stage.authorityIntent') AND EXISTS(SELECT 1 FROM json_each(s.data,'$.value.resourceRequests') WHERE value=json_extract(NEW.data,'$.requestSha256')))`;
export const compositionReviewResourceAdmission=`EXISTS(SELECT 1 FROM events a
  JOIN operations o ON o.id=json_extract(NEW.data,'$.originalOperation')
  JOIN claims c ON c.operation=o.id AND c.generation=o.generation
  JOIN events s ON s.object=o.id AND s.kind='composition_review_registered'
  JOIN events p ON p.object=NEW.object AND p.kind='resource_request_prepared'
  WHERE a.kind='member_resource_claim_admitted' AND a.object=NEW.object AND a.id=(SELECT MAX(id) FROM events)
    AND o.status='complete' AND o.packet=json_extract(s.data,'$.packet') AND o.packet=json_extract(p.data,'$.packet')
    AND json_extract(a.data,'$.operation')=o.id AND json_extract(p.data,'$.operation')=o.id
    AND json_extract(a.data,'$.requestSha256')=json_extract(NEW.data,'$.requestSha256')
    AND json_extract(p.data,'$.requestSha256')=json_extract(NEW.data,'$.requestSha256')
    AND json_extract(a.data,'$.formalStageKey')='ordered-composition-review'
    AND json_extract(a.data,'$.formalStageSha256')=json_extract(s.data,'$.planSha256')
    AND json_extract(a.data,'$.formalAuthorityIntent')=json_extract(s.data,'$.authorityIntent')
    AND json_extract(p.data,'$.authorityIntent')=json_extract(s.data,'$.authorityIntent')
    AND EXISTS(SELECT 1 FROM json_each(s.data,'$.resourceRequests') WHERE value=json_extract(NEW.data,'$.requestSha256'))
    AND NOT EXISTS(SELECT 1 FROM events WHERE object=o.id AND kind IN ('composition_review_returned','composition_review_stopped')))`;
