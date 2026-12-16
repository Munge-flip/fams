export const TRIAL_DAYS = 7;
export const TRIAL_MAX_RESIDENTS = 15;
export const TRIAL_MAX_PROGRAMS = 2;
export const STANDARD_BASE_PRICE = 299;
export const STANDARD_BASE_RESIDENTS = 50;
export const STANDARD_BASE_PROGRAMS = 3;
export const RESIDENT_STEP = 25;
export const RESIDENT_STEP_PRICE = 50;
export const PROGRAM_STEP = 1;
export const PROGRAM_STEP_PRICE = 50;
export const PAYMENT_METHODS = ['GCash', 'Maya', 'Bank Transfer'];

export const formatPeso = (value) => `₱${Number(value || 0).toLocaleString('en-PH')}`;

export const calculateStandardPrice = ({ maxResidents, maxPrograms } = {}) => {
  if (
    !Number.isInteger(maxResidents)
    || maxResidents < STANDARD_BASE_RESIDENTS
    || (maxResidents - STANDARD_BASE_RESIDENTS) % RESIDENT_STEP !== 0
  ) {
    throw new Error(
      `maxResidents must be an integer of at least ${STANDARD_BASE_RESIDENTS} and a multiple of ${RESIDENT_STEP}.`,
    );
  }

  if (
    !Number.isInteger(maxPrograms)
    || maxPrograms < STANDARD_BASE_PROGRAMS
    || (maxPrograms - STANDARD_BASE_PROGRAMS) % PROGRAM_STEP !== 0
  ) {
    throw new Error(`maxPrograms must be an integer of at least ${STANDARD_BASE_PROGRAMS}.`);
  }

  return STANDARD_BASE_PRICE
    + ((maxResidents - STANDARD_BASE_RESIDENTS) / RESIDENT_STEP) * RESIDENT_STEP_PRICE
    + ((maxPrograms - STANDARD_BASE_PROGRAMS) / PROGRAM_STEP) * PROGRAM_STEP_PRICE;
};

export const normalizeMaxResidents = (value) => {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= STANDARD_BASE_RESIDENTS) {
    return STANDARD_BASE_RESIDENTS;
  }
  return STANDARD_BASE_RESIDENTS
    + Math.ceil((parsed - STANDARD_BASE_RESIDENTS) / RESIDENT_STEP) * RESIDENT_STEP;
};

export const normalizeMaxPrograms = (value) => {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= STANDARD_BASE_PROGRAMS) {
    return STANDARD_BASE_PROGRAMS;
  }
  return parsed;
};
