// Tenant identity is the barangay reference. Users are loaded with `barangay` populated
// while programs store a bare ObjectId, so every query filter resolves the reference
// through this helper instead of assuming one shape.
const barangayIdOf = (userOrProgram) => {
  const barangay = userOrProgram?.barangay;
  if (!barangay) return null;

  return String(barangay._id || barangay);
};

module.exports = { barangayIdOf };
