/** The one response shape used everywhere. See CONTEXT.md "Response envelope". */
export interface PaginationMeta {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ResponseMeta {
  pagination?: PaginationMeta;
  [key: string]: unknown;
}

export interface SuccessEnvelope<T> {
  success: true;
  data: T;
  error: null;
  meta?: ResponseMeta;
}

export interface ErrorEnvelope {
  success: false;
  data: null;
  error: string;
  meta?: ResponseMeta;
}

export type Envelope<T> = SuccessEnvelope<T> | ErrorEnvelope;
