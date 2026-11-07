// Rules that differ between student and resident accounts. Registration, profile
// verification, and document uploads all consult this module so the account type decides
// which fields are required and which document types are accepted.

const verificationRequirements = {
  student: {
    fields: ['name', 'dateOfBirth', 'contactNo', 'address', 'barangay', 'studentID', 'course', 'yearLevel', 'school'],
    missingMessage: 'Please provide all required personal and student information.',
  },
  resident: {
    // Residents indicate their address through the barangay field; the free-form address
    // remains optional for them.
    fields: ['name', 'barangay', 'contactNo'],
    missingMessage: 'Please provide your barangay and contact number.',
  },
};

const documentTypesByRole = {
  student: ['valid_id', 'certificate_of_indigency', 'grades', 'other'],
  resident: ['valid_id', 'certificate_of_indigency', 'other'],
};

const verificationRequirementsFor = (role) => verificationRequirements[role] || verificationRequirements.student;

const documentTypesFor = (role) => documentTypesByRole[role] || documentTypesByRole.student;

module.exports = { documentTypesFor, verificationRequirementsFor };
