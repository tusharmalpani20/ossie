import {validateCaptureDestination,type CaptureDestination} from './capture-destination';
import {validateCaptureDestinationReview,type CaptureDestinationReview} from './capture-destination-review';
import {exact,id,position} from './capture-review-fields';
export type CaptureFinishDestinationReview={captureSessionId:string;captureRevision:number;confirmedCount:number;
 destination:Extract<CaptureDestination,{type:'existing'}>;review:CaptureDestinationReview};
export type CaptureFinishReviewScope={captureSessionId:string;projectId:string;destination:Extract<CaptureDestination,{type:'existing'}>};
/** Fresh fences may change; original capture/Project/Content/kind/gap cannot. Does not grant Finish authority. */
export function validateCaptureFinishDestinationReview(value:unknown,scope:CaptureFinishReviewScope):CaptureFinishDestinationReview|null{
 if(!scope||!id(scope.captureSessionId)||!id(scope.projectId))return null;
 const row=exact(value,['captureSessionId','captureRevision','confirmedCount','destination','review']);
 if(!row||row.captureSessionId!==scope.captureSessionId||!position(row.captureRevision,1000000000)
  ||typeof row.confirmedCount!=='number'||!Number.isSafeInteger(row.confirmedCount)||row.confirmedCount<0||row.confirmedCount>200)return null;
 let original:CaptureDestination,destination:CaptureDestination;
 try{original=validateCaptureDestination(scope.destination);destination=validateCaptureDestination(row.destination);}catch{return null;}
 if(original.type!=='existing'||destination.type!=='existing'||original.kind!==destination.kind||original.contentId!==destination.contentId
  ||JSON.stringify(original.placement)!==JSON.stringify(destination.placement))return null;
 const review=validateCaptureDestinationReview(row.review,{projectId:scope.projectId,destination});
 if(!review)return null;
 return {captureSessionId:scope.captureSessionId,captureRevision:row.captureRevision,confirmedCount:row.confirmedCount,destination,review};
}
