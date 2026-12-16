// Seeds the demonstration records used by the Chapter 5 screenshots (Figures 9-26).
// Re-runnable: every seeded user and program is removed before the new batch is inserted,
// so running it twice leaves exactly one copy of each record.
//
// Usage: npm run seed:screenshots
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const Barangay = require('../models/Barangay');
const User = require('../models/User');
const AidProgram = require('../models/AidProgram');
const Application = require('../models/Application');
const Document = require('../models/Document');
const SubscriptionInvoice = require('../models/SubscriptionInvoice');
const { syncSurigaoBarangays } = require('../utils/syncBarangays');

const DEMO_PASSWORD = 'FamsDemo@2026';
const SEED_DOMAIN = '@fams.local';
const CITY = 'Surigao City';
const PROVINCE = 'Surigao del Norte';
const BARANGAY_NAMES = ['Washington', 'Mabuhay', 'Luna', 'Taft'];

const PROGRAM_TITLES = [
  'DSWD AICS Medical & Crisis Cash Assistance',
  'DSWD Food for Work Family Food Pack Distribution',
  'DOLE Integrated Livelihood Program (DILP) Starter Grant',
  'SK Mabuhay EDUaksyon Cash Assistance Program',
  'Barangay Mabuhay Food for Work Relief Pack',
  'DSWD AICS Emergency Assistance',
];

const DAY_MS = 24 * 60 * 60 * 1000;
const daysFromNow = (days) => new Date(Date.now() + days * DAY_MS);

const imageUrl = (filename) => `https://res.cloudinary.com/fams-screenshots/raw/upload/v1/fams-screenshots/${filename}`;
const publicId = (filename) => `fams-screenshots/${filename.replace(/\.pdf$/i, '')}`;

const ensureBarangays = async () => {
  try {
    await syncSurigaoBarangays();
  } catch (error) {
    console.warn(`Barangay PSGC sync skipped: ${error.message}`);
  }

  const subscriptionStates = {
    Washington: {
      plan: 'standard',
      subscriptionStatus: 'active',
      currentPeriodEnd: daysFromNow(28),
      maxResidents: 50,
      maxPrograms: 3,
      monthlyPrice: 299,
    },
    Mabuhay: {
      plan: 'trial',
      subscriptionStatus: 'trialing',
      trialEndsAt: daysFromNow(7),
      currentPeriodEnd: null,
      maxResidents: 15,
      maxPrograms: 2,
      monthlyPrice: 0,
    },
  };

  // Mabuhay is outside the city's 54 PSGC barangays but is part of the presentation data.
  for (const name of BARANGAY_NAMES) {
    await Barangay.updateOne(
      { name },
      {
        $set: {
          city: CITY,
          province: PROVINCE,
          status: 'active',
          ...(subscriptionStates[name] || {}),
        },
      },
      { upsert: true },
    );
  }

  const documents = await Barangay.find({ name: { $in: BARANGAY_NAMES } });
  return new Map(documents.map((barangay) => [barangay.name, barangay]));
};

const seedSubscriptions = async (barangays) => {
  const seededBarangayIds = BARANGAY_NAMES.map((name) => barangays.get(name)._id);

  // Remove old invoices for the seeded tenants before re-inserting so re-runs stay idempotent.
  await SubscriptionInvoice.deleteMany({ barangay: { $in: seededBarangayIds } });

  const washington = barangays.get('Washington');
  const year = new Date().getFullYear();
  const invoices = await SubscriptionInvoice.create([
    {
      invoiceNumber: `INV-${year}-0001`,
      barangay: washington._id,
      plan: 'standard',
      amount: 299,
      maxResidents: 50,
      maxPrograms: 3,
      paymentMethod: 'GCash',
      referenceNo: `GCASH-${year}-0001`,
      status: 'paid',
      periodStart: daysFromNow(-32),
      periodEnd: daysFromNow(-2),
      paidAt: daysFromNow(-32),
    },
    {
      invoiceNumber: `INV-${year}-0002`,
      barangay: washington._id,
      plan: 'standard',
      amount: 299,
      maxResidents: 50,
      maxPrograms: 3,
      paymentMethod: 'Maya',
      referenceNo: `MAYA-${year}-0002`,
      status: 'paid',
      periodStart: daysFromNow(-2),
      periodEnd: daysFromNow(28),
      paidAt: daysFromNow(-2),
    },
  ]);

  return invoices.length;
};

const removePreviousSeed = async () => {
  const seededUsers = await User.find({ email: new RegExp(`${SEED_DOMAIN.replace('.', '\\.')}$`) }).select('_id');
  const seededPrograms = await AidProgram.find({ title: { $in: PROGRAM_TITLES } }).select('_id');
  const userIds = seededUsers.map((user) => user._id);
  const programIds = seededPrograms.map((program) => program._id);

  const seededApplications = await Application.find({
    $or: [{ applicant: { $in: userIds } }, { program: { $in: programIds } }],
  }).select('_id');
  const applicationIds = seededApplications.map((application) => application._id);

  await Document.deleteMany({
    $or: [{ application: { $in: applicationIds } }, { uploader: { $in: userIds } }],
  });
  await Application.deleteMany({ _id: { $in: applicationIds } });
  await AidProgram.deleteMany({ _id: { $in: programIds } });
  await User.deleteMany({ _id: { $in: userIds } });

  return { users: userIds.length, programs: programIds.length, applications: applicationIds.length };
};

const accountFields = [
  {
    email: 'admin.washington@fams.local',
    name: 'Hon. Ricardo M. Navarro',
    role: 'admin',
    office: 'Barangay Social Welfare Desk',
    barangay: 'Washington',
  },
  {
    email: 'elena.ramos@fams.local',
    name: 'Elena C. Ramos',
    role: 'resident',
    verificationStatus: 'verified',
    barangay: 'Washington',
    contactNo: '09171002401',
    aidCategory: 'emergency',
    dateOfBirth: '1989-04-18',
    address: 'Purok 3, Barangay Washington, Surigao City',
    household: {
      memberCount: 5,
      dependentsCount: 3,
      currentlyStudyingCount: 1,
      monthlyIncomeRange: '₱10,000–₱19,999',
      primaryIncomeSource: 'Sari-sari store income',
      secondaryIncomeSource: 'Occasional laundry service',
    },
    father: { fullName: 'Rogelio C. Ramos', occupation: 'Fisherman', employmentStatus: 'employed', monthlyIncomeRange: 'Below ₱10,000' },
    mother: { fullName: 'Lourdes C. Ramos', occupation: 'Homemaker', employmentStatus: 'unemployed', monthlyIncomeRange: 'Below ₱10,000' },
    createdAt: '2026-10-02T02:00:00.000Z',
  },
  {
    email: 'marco.villanueva@fams.local',
    name: 'Marco D. Villanueva',
    role: 'resident',
    verificationStatus: 'verified',
    barangay: 'Washington',
    contactNo: '09171002402',
    aidCategory: 'barangay',
    dateOfBirth: '1995-11-07',
    address: 'Purok 5, Barangay Washington, Surigao City',
    household: {
      memberCount: 6,
      dependentsCount: 4,
      currentlyStudyingCount: 2,
      monthlyIncomeRange: 'Below ₱10,000',
      primaryIncomeSource: 'Construction labor',
      secondaryIncomeSource: 'Tricycle driving',
    },
    father: { fullName: 'Danilo P. Villanueva', occupation: 'Carpenter', employmentStatus: 'employed', monthlyIncomeRange: 'Below ₱10,000' },
    mother: { fullName: 'Teresita D. Villanueva', occupation: 'Vendor', employmentStatus: 'employed', monthlyIncomeRange: 'Below ₱10,000' },
    createdAt: '2026-10-04T02:00:00.000Z',
  },
  {
    // The model stores the screenshots' "awaiting verification" state as `pending`.
    email: 'camille.soriano@fams.local',
    name: 'Camille A. Soriano',
    role: 'resident',
    verificationStatus: 'pending',
    barangay: 'Washington',
    contactNo: '09171002403',
    aidCategory: 'scholarship',
    dateOfBirth: '2004-02-22',
    address: 'Purok 1, Barangay Washington, Surigao City',
    createdAt: '2026-11-28T02:00:00.000Z',
  },
  {
    email: 'admin.mabuhay@fams.local',
    name: 'Hon. Christen F. Degorio',
    role: 'admin',
    office: 'Sangguniang Kabataan - Brgy. Mabuhay',
    barangay: 'Mabuhay',
  },
  {
    email: 'joshua.magbanua@fams.local',
    name: 'Joshua L. Magbanua',
    role: 'resident',
    verificationStatus: 'verified',
    barangay: 'Mabuhay',
    contactNo: '09171002404',
    aidCategory: 'scholarship',
    dateOfBirth: '2002-06-30',
    address: 'Purok 2, Barangay Mabuhay, Surigao City',
    household: {
      memberCount: 4,
      dependentsCount: 2,
      currentlyStudyingCount: 1,
      monthlyIncomeRange: '₱10,000–₱19,999',
      primaryIncomeSource: 'School supply store',
      secondaryIncomeSource: 'Freelance tutorial',
    },
    father: { fullName: 'Arnel B. Magbanua', occupation: 'Barangay worker', employmentStatus: 'employed', monthlyIncomeRange: 'Below ₱10,000' },
    mother: { fullName: 'Jocelyn L. Magbanua', occupation: 'Public school teacher', employmentStatus: 'employed', monthlyIncomeRange: '₱10,000–₱19,999' },
    createdAt: '2026-10-08T02:00:00.000Z',
  },
  {
    email: 'andrea.bautista@fams.local',
    name: 'Andrea P. Bautista',
    role: 'resident',
    verificationStatus: 'verified',
    barangay: 'Luna',
    contactNo: '09171002405',
    aidCategory: 'emergency',
    dateOfBirth: '1992-09-14',
    address: 'Purok 4, Barangay Luna, Surigao City',
    household: {
      memberCount: 3,
      dependentsCount: 1,
      currentlyStudyingCount: 0,
      monthlyIncomeRange: '₱20,000–₱29,999',
      primaryIncomeSource: 'Small eatery',
      secondaryIncomeSource: 'Seasonal catering',
    },
    createdAt: '2026-10-12T02:00:00.000Z',
  },
];

const releaseSchedule = (date, timeStart, timeEnd, location, instructions) => ({
  date: new Date(date),
  timeStart,
  timeEnd,
  location,
  instructions,
});

const programFields = [
  {
    title: 'DSWD AICS Medical & Crisis Cash Assistance',
    description: 'Emergency cash support for Washington residents facing medical bills, burial expenses, educational needs, transportation costs, and other crisis situations. Applications are coordinated with the Surigao City City Social Welfare and Development Office (CSWDO) and released after case validation.',
    eligibility: 'Resident of Barangay Washington with a verified crisis case endorsed to the Surigao City CSWDO.',
    slots: 25,
    deadline: '2027-01-15T04:00:00.000Z',
    category: 'emergency',
    assistanceType: 'cash',
    assistanceValue: 3000,
    barangay: 'Washington',
    adminEmail: 'admin.washington@fams.local',
    createdAt: '2026-12-02T02:00:00.000Z',
    releaseDetails: releaseSchedule('2027-01-05T01:00:00.000Z', '09:00', '11:00', 'Barangay Washington Covered Court', 'Bring a valid government ID and the claim stub issued by the barangay social welfare desk.'),
  },
  {
    title: 'DSWD Food for Work Family Food Pack Distribution',
    description: 'Family food packs for solo parents, senior citizens, and vulnerable households in Barangay Washington who participate in the community work program. Each verified household receives one pack containing rice, canned goods, coffee, and essential household items.',
    eligibility: 'Solo parents, senior citizens, and vulnerable resident households of Barangay Washington enrolled in the community work roster.',
    slots: 40,
    deadline: '2027-01-08T04:00:00.000Z',
    category: 'barangay',
    assistanceType: 'food',
    assistanceValue: '1 Family Food Pack (10kg Rice, Canned Goods, Coffee & Essentials)',
    barangay: 'Washington',
    adminEmail: 'admin.washington@fams.local',
    createdAt: '2026-12-04T02:00:00.000Z',
    releaseDetails: releaseSchedule('2027-01-07T00:00:00.000Z', '08:00', '12:00', 'Barangay Washington Covered Court', 'Present the claim stub and a valid ID when claiming the family food pack.'),
  },
  {
    title: 'DOLE Integrated Livelihood Program (DILP) Starter Grant',
    description: 'Livelihood starter grant for disadvantaged workers in Barangay Washington, covering micro-enterprise starter kits, tools, and capital support for small businesses such as sari-sari stores, food vending, and repair services.',
    eligibility: 'Disadvantaged or displaced worker residing in Barangay Washington with a viable microbusiness plan.',
    slots: 15,
    deadline: '2027-01-18T04:00:00.000Z',
    category: 'barangay',
    assistanceType: 'cash',
    assistanceValue: 5000,
    barangay: 'Washington',
    adminEmail: 'admin.washington@fams.local',
    createdAt: '2026-12-06T02:00:00.000Z',
    releaseDetails: releaseSchedule('2027-01-14T01:00:00.000Z', '09:00', '12:00', 'Barangay Washington Hall', 'Attend the livelihood orientation before receiving the starter grant.'),
  },
  {
    title: 'SK Mabuhay EDUaksyon Cash Assistance Program',
    description: 'Educational cash assistance for residents of Barangay Mabuhay under the Sangguniang Kabataan EDUaksyon program. Eligible categories are College Graduates of School Year 2025-2026 with a diploma and school ID, fourth-year graduating students of School Year 2026-2027 with a study load or certificate of enrollment and school ID, and 2026 board passers with a certificate of passing. Bawat Barangay Makikinabang scholars and parent representatives claiming on behalf of a student are excluded.',
    eligibility: 'Resident of Barangay Mabuhay who is a College Graduate SY 2025-2026, fourth-year graduating student SY 2026-2027, or 2026 board passer; Bawat Barangay Makikinabang scholars and parent representatives are excluded.',
    slots: 30,
    deadline: '2026-12-28T04:00:00.000Z',
    category: 'scholarship',
    assistanceType: 'cash',
    assistanceValue: 2000,
    barangay: 'Mabuhay',
    adminEmail: 'admin.mabuhay@fams.local',
    createdAt: '2026-12-08T02:00:00.000Z',
    releaseDetails: releaseSchedule('2027-01-09T05:00:00.000Z', '13:00', '16:00', 'Mabuhay Barangay Hall', 'Bring the original diploma, enrolment proof, or certificate of passing together with a valid ID.'),
  },
  {
    title: 'Barangay Mabuhay Food for Work Relief Pack',
    description: 'Relief packs for Mabuhay households participating in the barangay food-for-work roster. Each pack contains rice, canned goods, and noodles for vulnerable families identified by the barangay social welfare desk.',
    eligibility: 'Resident household of Barangay Mabuhay listed in the barangay food-for-work roster.',
    slots: 35,
    deadline: '2027-01-10T04:00:00.000Z',
    category: 'barangay',
    assistanceType: 'food',
    assistanceValue: '1 Family Food Pack (10kg Rice, Canned Goods & Noodles)',
    barangay: 'Mabuhay',
    adminEmail: 'admin.mabuhay@fams.local',
    createdAt: '2026-12-10T02:00:00.000Z',
    releaseDetails: releaseSchedule('2027-01-11T00:00:00.000Z', '08:00', '12:00', 'Mabuhay Covered Court', 'Claim the relief pack in person and present a valid ID.'),
  },
  {
    title: 'DSWD AICS Emergency Assistance',
    description: 'Emergency assistance for Luna residents in crisis, including hospitalization support, burial aid, and transportation assistance coordinated with the Surigao City CSWDO.',
    eligibility: 'Resident of Barangay Luna with a validated emergency or crisis case.',
    slots: 20,
    deadline: '2027-01-12T04:00:00.000Z',
    category: 'emergency',
    assistanceType: 'cash',
    assistanceValue: 2500,
    barangay: 'Luna',
    adminEmail: null,
    createdAt: '2026-12-12T02:00:00.000Z',
    releaseDetails: releaseSchedule('2027-01-13T01:00:00.000Z', '09:00', '11:00', 'Luna Barangay Hall', 'Bring a valid ID and the CSWDO referral slip.'),
  },
];

const applicationFields = [
  {
    applicantEmail: 'elena.ramos@fams.local',
    programTitle: 'DSWD AICS Medical & Crisis Cash Assistance',
    status: 'released',
    submittedAt: '2026-11-03T02:00:00.000Z',
    updatedAt: '2027-01-05T03:00:00.000Z',
    remarks: 'Verified Certificate of Indigency and valid ID. Cash assistance released at Barangay Washington Hall.',
    releaseDetails: releaseSchedule('2027-01-05T01:00:00.000Z', '09:00', '11:00', 'Barangay Washington Covered Court', 'Bring a valid government ID and the claim stub.'),
    documents: [
      { docType: 'valid_id', filename: 'PhilSys_ID_Ramos.pdf' },
      { docType: 'certificate_of_indigency', filename: 'Barangay_Indigency_2026.pdf' },
    ],
  },
  {
    applicantEmail: 'marco.villanueva@fams.local',
    programTitle: 'DSWD Food for Work Family Food Pack Distribution',
    status: 'approved',
    submittedAt: '2026-11-12T02:00:00.000Z',
    updatedAt: '2026-12-20T02:00:00.000Z',
    remarks: 'Approved for Batch 1 Family Food Pack distribution. Bring valid ID on release day.',
    releaseDetails: releaseSchedule('2027-01-07T00:00:00.000Z', '08:00', '12:00', 'Barangay Washington Covered Court', 'Present the claim stub and a valid ID.'),
    documents: [
      { docType: 'valid_id', filename: 'PhilSys_ID_Villanueva.pdf' },
      { docType: 'certificate_of_indigency', filename: 'Barangay_Indigency_Villanueva_2026.pdf' },
    ],
  },
  {
    applicantEmail: 'elena.ramos@fams.local',
    programTitle: 'DOLE Integrated Livelihood Program (DILP) Starter Grant',
    status: 'under_review',
    submittedAt: '2026-12-01T02:00:00.000Z',
    updatedAt: '2026-12-15T02:00:00.000Z',
    remarks: 'Documents received; validating household livelihood profile with barangay focal person.',
    documents: [
      { docType: 'valid_id', filename: 'PhilSys_ID_Ramos.pdf' },
      { docType: 'other', filename: 'DILP_Microbusiness_Plan_Ramos.pdf' },
    ],
  },
  {
    applicantEmail: 'marco.villanueva@fams.local',
    programTitle: 'DSWD AICS Medical & Crisis Cash Assistance',
    status: 'submitted',
    submittedAt: '2026-12-10T02:00:00.000Z',
    updatedAt: '2026-12-10T02:00:00.000Z',
    remarks: '',
    documents: [
      { docType: 'valid_id', filename: 'PhilSys_ID_Villanueva.pdf' },
    ],
  },
  {
    applicantEmail: 'marco.villanueva@fams.local',
    programTitle: 'DOLE Integrated Livelihood Program (DILP) Starter Grant',
    status: 'denied',
    submittedAt: '2026-11-20T02:00:00.000Z',
    updatedAt: '2026-12-02T02:00:00.000Z',
    remarks: 'Applicant household already availed of an active livelihood grant this semester.',
    documents: [
      { docType: 'certificate_of_indigency', filename: 'Barangay_Indigency_Villanueva_2026.pdf' },
    ],
  },
  {
    applicantEmail: 'joshua.magbanua@fams.local',
    programTitle: 'SK Mabuhay EDUaksyon Cash Assistance Program',
    status: 'approved',
    submittedAt: '2026-11-15T02:00:00.000Z',
    updatedAt: '2026-12-22T02:00:00.000Z',
    remarks: 'Verified SY 2025–2026 graduate requirements and residency in Brgy. Mabuhay. Scheduled for payout at Mabuhay Barangay Hall.',
    releaseDetails: releaseSchedule('2027-01-09T05:00:00.000Z', '13:00', '16:00', 'Mabuhay Barangay Hall', 'Bring the original diploma, school ID, and barangay residency certificate.'),
    documents: [
      { docType: 'valid_id', filename: 'PhilSys_ID_Magbanua.pdf' },
      { docType: 'certificate_of_indigency', filename: 'Barangay_Indigency_Magbanua_2026.pdf' },
    ],
  },
  {
    applicantEmail: 'joshua.magbanua@fams.local',
    programTitle: 'Barangay Mabuhay Food for Work Relief Pack',
    status: 'submitted',
    submittedAt: '2026-12-08T02:00:00.000Z',
    updatedAt: '2026-12-08T02:00:00.000Z',
    remarks: '',
    documents: [
      { docType: 'valid_id', filename: 'PhilSys_ID_Magbanua.pdf' },
    ],
  },
];

const run = async () => {
  if (!process.env.MONGO_URI || !process.env.MONGO_URI.trim()) {
    throw new Error('MONGO_URI is not configured. Set it in .env before running this seed.');
  }

  await mongoose.connect(process.env.MONGO_URI);

  const removed = await removePreviousSeed();
  const barangays = await ensureBarangays();
  const subscriptionInvoices = await seedSubscriptions(barangays);

  const password = await bcrypt.hash(DEMO_PASSWORD, 12);

  const users = await User.create(accountFields.map((account) => ({
    ...account,
    password,
    barangay: barangays.get(account.barangay)._id,
  })));
  const usersByEmail = new Map(users.map((user) => [user.email, user]));

  const programs = await AidProgram.create(programFields.map((program) => {
    const { adminEmail, ...fields } = program;
    const barangay = barangays.get(program.barangay);
    return {
      ...fields,
      createdBy: adminEmail ? usersByEmail.get(adminEmail)._id : undefined,
      barangay: barangay._id,
      barangayName: barangay.name,
      status: 'active',
    };
  }));
  const programsByTitle = new Map(programs.map((program) => [program.title, program]));

  const applications = await Application.create(applicationFields.map((application) => {
    const applicant = usersByEmail.get(application.applicantEmail);
    return {
      applicant: applicant._id,
      program: programsByTitle.get(application.programTitle)._id,
      status: application.status,
      submittedAt: new Date(application.submittedAt),
      updatedAt: new Date(application.updatedAt),
      remarks: application.remarks,
      releaseDetails: application.releaseDetails,
      personalInfo: {
        fullName: applicant.name,
        address: applicant.address || `${CITY}, ${PROVINCE}`,
        contactNo: applicant.contactNo,
        birthdate: applicant.dateOfBirth ? new Date(applicant.dateOfBirth) : undefined,
      },
      documents: [],
    };
  }));

  const documentsByApplication = new Map();
  for (let index = 0; index < applicationFields.length; index += 1) {
    const definition = applicationFields[index];
    const application = applications[index];
    const applicant = usersByEmail.get(definition.applicantEmail);
    const createdDocuments = await Document.create(definition.documents.map((document) => ({
      application: application._id,
      uploader: applicant._id,
      docType: document.docType,
      fileURL: imageUrl(document.filename),
      publicID: publicId(document.filename),
      uploadedAt: new Date(definition.submittedAt),
    })));
    documentsByApplication.set(String(application._id), createdDocuments.map((document) => document._id));
  }

  for (const application of applications) {
    application.documents = documentsByApplication.get(String(application._id)) || [];
    await application.save();
  }

  console.log([
    `Removed previous seed: ${removed.users} users, ${removed.programs} programs, ${removed.applications} applications`,
    `Barangays ready: ${BARANGAY_NAMES.join(', ')}`,
    `Subscription invoices seeded: ${subscriptionInvoices}`,
    `Users seeded: ${users.length}`,
    `Programs seeded: ${programs.length}`,
    `Applications seeded: ${applications.length}`,
    `Documents seeded: ${[...documentsByApplication.values()].reduce((total, ids) => total + ids.length, 0)}`,
    `Demo password: ${DEMO_PASSWORD}`,
  ].join('\n'));
};

run()
  .catch((error) => {
    console.error(`Screenshot seed failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
