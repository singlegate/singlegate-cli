import type { Readable, Writable } from "openapi-typescript-helpers";
import type { operations } from "./schema.gen";

/** the name of one of the API's routes: its operationId in the OpenAPI document */
export type ApiOperation = keyof operations;

/**
 * what a route answers with the status, as the API sends it (dates are ISO strings) and as the client returns it
 * (Readable, the client's own view of a response)
 */
export type ApiResponseBody<
  Operation extends ApiOperation,
  Status extends keyof operations[Operation]["responses"],
> = operations[Operation]["responses"][Status] extends {
  content: { "application/json": infer Body };
}
  ? Readable<Body>
  : never;

/**
 * what a caller sends a route, before the API's defaults apply, as the client takes it (Writable, the client's own
 * view of a body)
 */
export type ApiRequestBody<Operation extends ApiOperation> =
  operations[Operation] extends {
    requestBody?: { content: { "application/json": infer Body } };
  }
    ? Writable<Body>
    : never;
