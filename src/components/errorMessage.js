// Extracts a human readable message from worterbuch, axios and plain errors.
export function errorMessage(err) {
  const responseData = err?.response?.data;
  return (
    (typeof responseData === "string" && responseData) ||
    err?.message ||
    "Unknown error"
  );
}
