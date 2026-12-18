import type {
  Destination,
  Metadata,
  RouterTransformationRequestData,
  RudderRecordV2,
} from '../../../types';

export type XAudienceDestinationConfig = {
  // JSON string of { [account name]: account id }
  accountId: string;
  audienceId: string;
  enableHash?: boolean;
};

export type XAudienceDestination = Destination<XAudienceDestinationConfig> & {
  config?: XAudienceDestinationConfig;
};

export type XAudienceMetadata = Metadata & { secret?: Record<string, string> };

export type XAudienceFields = Record<string, string>;

export type XAudienceUser = Record<string, unknown[]>;

export type XAudienceMessage = Omit<RudderRecordV2, 'fields'> & {
  fields: XAudienceFields;
  // Present only on events the processor has already transformed
  statusCode?: number;
};

export type XAudienceEvent = RouterTransformationRequestData<
  XAudienceMessage,
  XAudienceDestination,
  undefined,
  XAudienceMetadata
>;

type XAudienceOperationParams = {
  effective_at?: string;
  expires_at?: string;
  users: XAudienceUser[];
};

export type XAudienceOperation = {
  operation_type: 'Update' | 'Delete';
  params: XAudienceOperationParams;
};

export type TransformedEvent = {
  message: XAudienceOperation;
  metadata: XAudienceMetadata;
  destination: XAudienceDestination;
};

export type OperationObject = {
  payload: XAudienceOperation;
  metadataList: XAudienceMetadata[];
};
