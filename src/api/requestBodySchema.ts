import { currentApiUrl } from "../auth/session";
import { OPENAPI_DOCUMENT_PATH } from "../constants/api";
import { CliError, EXIT } from "../errors";
import type { ApiOperation } from "./types";

/** what the CLI reads of the API's OpenAPI document: each path's operations, with their names and bodies */
interface OpenApiDocument {
  paths?: Record<
    string,
    Record<
      string,
      {
        operationId?: string;
        requestBody?: {
          content?: { "application/json"?: { schema?: unknown } };
        };
      }
    >
  >;
}

/**
 * the JSON Schema of a route's body, read from the API's own OpenAPI document as it is now, so it is the shape the
 * API checks a body against. The document is public: no sign-in is needed
 */
export async function requestBodySchema(
  operation: ApiOperation,
): Promise<unknown> {
  const url = `${currentApiUrl()}${OPENAPI_DOCUMENT_PATH}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new CliError(
      `Could not read the API's schema from ${url}: status ${response.status}.`,
      EXIT.failure,
    );
  }
  const document = (await response.json()) as OpenApiDocument;
  for (const operations of Object.values(document.paths ?? {})) {
    for (const candidate of Object.values(operations)) {
      const schema =
        candidate.requestBody?.content?.["application/json"]?.schema;
      if (candidate.operationId === operation && schema !== undefined) {
        return schema;
      }
    }
  }
  throw new CliError(
    `The API's schema at ${url} describes no body for ${operation}.`,
    EXIT.failure,
  );
}
