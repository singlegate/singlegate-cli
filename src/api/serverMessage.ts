/** the server's explanation in an error body, with the fields a validation error refused */
export function serverMessage(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const { message, errors } = body as { message?: unknown; errors?: unknown };
  let text: string | undefined;
  if (typeof message === "string") text = message;
  if (Array.isArray(message)) text = message.join("; ");
  const fieldErrors =
    typeof errors === "object" && errors !== null
      ? Object.entries(errors).flatMap(([field, error]) => {
          const detail = (error as { message?: unknown } | null)?.message;
          return typeof detail === "string" ? [`${field}: ${detail}`] : [];
        })
      : [];
  if (fieldErrors.length > 0) {
    return [text, ...fieldErrors].filter(Boolean).join("; ");
  }
  return text;
}
