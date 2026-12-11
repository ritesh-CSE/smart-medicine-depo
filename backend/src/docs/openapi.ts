/**
 * OpenAPI 3 document served at /api/docs.
 * Each phase adds the paths for the endpoints it implements.
 */
const secured = [{ bearerAuth: [] }];
const ok = (description: string) => ({ 200: { description } });
const jsonBody = (properties: Record<string, unknown>, required: string[] = []) => ({
  required: true,
  content: { 'application/json': { schema: { type: 'object', properties, required } } },
});
const errors = {
  400: { description: 'Validation error', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
  401: { description: 'Missing, invalid or expired token' },
  403: { description: 'Authenticated but not allowed (role check)' },
};
const pageParams = [
  { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
  { name: 'pageSize', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
];


const q = (name: string, schema: Record<string, unknown>, description?: string, required = false) => ({ name, in: 'query', required, schema, ...(description ? { description } : {}) });
const idPath = { name: 'id', in: 'path', required: true, schema: { type: 'integer' } };
const stockProps = {
  quantity: { type: 'integer', minimum: 0 },
  price: { type: 'number', minimum: 0 },
  batchNumber: { type: 'string', nullable: true },
  expiryDate: { type: 'string', format: 'date', nullable: true },
  isAvailable: { type: 'boolean' },
  lowStockThreshold: { type: 'integer', minimum: 0 },
};
const facilityProps = {
  name: { type: 'string' }, address: { type: 'string' }, city: { type: 'string' }, state: { type: 'string' }, pincode: { type: 'string' },
  latitude: { type: 'number' }, longitude: { type: 'number' }, phone: { type: 'string' }, email: { type: 'string', nullable: true },
  openingHours: { type: 'string', nullable: true }, is24x7: { type: 'boolean' },
};

const medicinePaths = {
  '/medicines': {
    get: {
      tags: ['Medicines'],
      summary: 'Browse the medicine catalogue',
      parameters: [...pageParams, q('q', { type: 'string' }), q('categoryId', { type: 'integer' }), q('isRare', { type: 'boolean' }), q('requiresPrescription', { type: 'boolean' }), q('includeInactive', { type: 'boolean' }, 'Admins only')],
      responses: ok('Paginated medicines'),
    },
    post: { tags: ['Medicines'], summary: 'Add a medicine (ADMIN)', security: secured, requestBody: jsonBody({ name: {}, genericName: {}, brandName: {}, categoryId: {}, dosageForm: {}, strength: {}, manufacturer: {}, requiresPrescription: {}, isRare: {}, description: {} }, ['name', 'genericName', 'brandName', 'categoryId', 'dosageForm', 'strength', 'manufacturer', 'requiresPrescription']), responses: { 201: { description: 'Created' }, ...errors } },
  },
  '/medicines/categories': { get: { tags: ['Medicines'], summary: 'Medicine categories with active medicine counts', responses: ok('Categories') } },
  '/medicines/suggest': { get: { tags: ['Medicines'], summary: 'Typeahead suggestions ranked by match quality', parameters: [q('q', { type: 'string' }, undefined, true), q('limit', { type: 'integer', maximum: 15 }), q('rareOnly', { type: 'boolean' })], responses: ok('Suggestions') } },
  '/medicines/{id}': {
    get: { tags: ['Medicines'], summary: 'Medicine detail, availability summary and same-generic products (information only, not substitution advice)', parameters: [idPath], responses: { ...ok('Medicine'), 404: { description: 'Not found' } } },
    put: { tags: ['Medicines'], summary: 'Update a medicine (ADMIN)', security: secured, parameters: [idPath], requestBody: jsonBody({}), responses: { ...ok('Updated'), ...errors } },
  },
};

const pharmacyPaths = {
  '/pharmacies': {
    get: { tags: ['Pharmacies'], summary: 'Approved pharmacies, with distance when lat/lng are given', parameters: [...pageParams, q('q', { type: 'string' }), q('city', { type: 'string' }), q('lat', { type: 'number' }), q('lng', { type: 'number' })], responses: ok('Paginated pharmacies') },
    post: { tags: ['Pharmacies'], summary: 'Register a pharmacy (PHARMACY_OWNER); starts PENDING approval', security: secured, requestBody: jsonBody({ ...facilityProps, licenseNumber: { type: 'string' } }, ['name', 'address', 'city', 'state', 'pincode', 'latitude', 'longitude', 'phone', 'licenseNumber']), responses: { 201: { description: 'Created (PENDING)' }, ...errors } },
  },
  '/pharmacies/mine': { get: { tags: ['Pharmacies'], summary: "Caller's pharmacies with stock summary (PHARMACY_OWNER)", security: secured, responses: { ...ok('Pharmacies'), 401: errors[401], 403: errors[403] } } },
  '/pharmacies/{id}': {
    get: { tags: ['Pharmacies'], summary: 'Pharmacy profile and listed medicines with stock status', parameters: [idPath], responses: { ...ok('Pharmacy'), 404: { description: 'Not found or not approved' } } },
    put: { tags: ['Pharmacies'], summary: 'Update pharmacy (owner or ADMIN). Changing coordinates clears locationVerified; editing a rejected pharmacy resubmits it', security: secured, parameters: [idPath], requestBody: jsonBody(facilityProps), responses: { ...ok('Updated'), ...errors } },
  },
};

const inventoryPaths = {
  '/inventory/search': {
    get: {
      tags: ['Inventory'],
      summary: 'Search medicine availability across approved pharmacies',
      description: 'Ranking (relevance): stock status, text match quality, distance, freshness. Stale rows are UNVERIFIED_STALE and never report a confirmed quantity.',
      parameters: [
        ...pageParams,
        q('q', { type: 'string', minLength: 2 }, 'Name, generic or brand (case-insensitive, partial). Either q or medicineId is required'),
        q('medicineId', { type: 'integer' }),
        q('categoryId', { type: 'integer' }),
        q('status', { type: 'string' }, 'Comma-separated: IN_STOCK,LOW_STOCK,OUT_OF_STOCK,UNVERIFIED_STALE'),
        q('inStockOnly', { type: 'boolean' }),
        q('includeStale', { type: 'boolean' }),
        q('rareOnly', { type: 'boolean' }),
        q('minPrice', { type: 'number' }),
        q('maxPrice', { type: 'number' }),
        q('lat', { type: 'number' }),
        q('lng', { type: 'number' }),
        q('radiusKm', { type: 'number', maximum: 200 }),
        q('sort', { type: 'string', enum: ['relevance', 'price_asc', 'price_desc', 'distance', 'freshness'] }),
      ],
      responses: { ...ok('Results with meta.facets and meta.freshness'), 400: errors[400] },
    },
  },
  '/inventory': { post: { tags: ['Inventory'], summary: 'List a medicine at a pharmacy (owner or ADMIN)', security: secured, requestBody: jsonBody({ pharmacyId: { type: 'integer' }, medicineId: { type: 'integer' }, ...stockProps }, ['pharmacyId', 'medicineId', 'quantity', 'price']), responses: { 201: { description: 'Created' }, ...errors, 409: { description: 'Already listed' } } } },
  '/inventory/mine': { get: { tags: ['Inventory'], summary: 'Inventory of one of your pharmacies', security: secured, parameters: [q('pharmacyId', { type: 'integer' }, undefined, true)], responses: { ...ok('Inventory'), ...errors } } },
  '/inventory/{id}': { put: { tags: ['Inventory'], summary: 'Update stock (row-locked transaction, writes history, notifies on status changes)', security: secured, parameters: [idPath], requestBody: jsonBody({ ...stockProps, note: { type: 'string' } }), responses: { ...ok('Updated'), ...errors } } },
  '/inventory/{id}/verify': { post: { tags: ['Inventory'], summary: 'Confirm current figures are still correct', security: secured, parameters: [idPath], responses: { ...ok('Verified'), ...errors } } },
  '/inventory/history': { get: { tags: ['Inventory'], summary: 'Inventory change log', security: secured, parameters: [...pageParams, q('pharmacyId', { type: 'integer' }, undefined, true), q('inventoryId', { type: 'integer' }), q('medicineId', { type: 'integer' })], responses: { ...ok('History'), ...errors } } },
  '/inventory/analytics': { get: { tags: ['Inventory'], summary: 'Stock summary, demand series (synthetic demo data flagged), top medicines, search interest', security: secured, parameters: [q('pharmacyId', { type: 'integer' }, undefined, true), q('days', { type: 'integer', minimum: 7, maximum: 180 })], responses: { ...ok('Analytics'), ...errors } } },
};

const locatorPaths = {
  '/locator/nearby': {
    get: {
      tags: ['Locator'],
      summary: 'Approved pharmacies, hospitals and blood banks within a radius (bounding-box prefilter + Haversine)',
      parameters: [q('lat', { type: 'number' }, undefined, true), q('lng', { type: 'number' }, undefined, true), q('radiusKm', { type: 'number', maximum: 100 }), q('types', { type: 'string' }, 'Comma-separated: pharmacy,hospital,blood_bank'), q('limit', { type: 'integer', maximum: 200 })],
      responses: { ...ok('Facilities sorted by straight-line distance'), 400: errors[400] },
    },
  },
  '/locator/rare/medicines': { get: { tags: ['Locator'], summary: 'Rare medicines with the number of approved pharmacies reporting them available', responses: ok('Rare medicines') } },
  '/locator/rare/{id}': {
    get: {
      tags: ['Locator'],
      summary: 'Where one exact medicine is reported, nearest available first. Never returns substitutes.',
      parameters: [idPath, q('lat', { type: 'number' }), q('lng', { type: 'number' })],
      responses: { ...ok('Results, summary with distance bands, guidance'), 404: { description: 'Not found' } },
    },
  },
};

const bloodGroupEnum = { type: 'string', enum: ['A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG'] };
const emergencyPaths = {
  '/blood/search': {
    get: {
      tags: ['Blood'],
      summary: 'Approved blood banks reporting the exact blood group (facility-reported units; no donor data exists)',
      parameters: [q('bloodGroup', bloodGroupEnum, undefined, true), q('lat', { type: 'number' }), q('lng', { type: 'number' }), q('radiusKm', { type: 'number' }), q('availableOnly', { type: 'boolean' }), q('sort', { type: 'string', enum: ['relevance', 'distance', 'units', 'freshness'] })],
      responses: { ...ok('Results with meta.disclaimer'), 400: errors[400] },
    },
  },
  '/blood-banks': { post: { tags: ['Blood'], summary: 'Register a blood bank (BLOOD_BANK_OPERATOR, HOSPITAL_OPERATOR); starts PENDING', security: secured, requestBody: jsonBody({ ...facilityProps, licenseNumber: { type: 'string' }, hospitalId: { type: 'integer', nullable: true } }), responses: { 201: { description: 'Created' }, ...errors } } },
  '/blood-banks/{id}': {
    get: { tags: ['Blood'], summary: 'Blood bank profile with all eight groups', parameters: [idPath], responses: { ...ok('Blood bank'), 404: { description: 'Not found' } } },
    put: { tags: ['Blood'], summary: 'Edit blood bank profile (operator or ADMIN)', security: secured, parameters: [idPath], requestBody: jsonBody(facilityProps), responses: { ...ok('Updated'), ...errors } },
  },
  '/blood-banks/{id}/inventory/{bloodGroup}': {
    put: { tags: ['Blood'], summary: 'Report units for one group (row-locked, history + audit)', security: secured, parameters: [idPath, { name: 'bloodGroup', in: 'path', required: true, schema: bloodGroupEnum }], requestBody: jsonBody({ units: { type: 'integer', minimum: 0 }, note: { type: 'string' } }, ['units']), responses: { ...ok('Updated'), ...errors } },
  },
  '/blood-banks/{id}/verify': { post: { tags: ['Blood'], summary: 'Confirm all reported groups are current', security: secured, parameters: [idPath], responses: { ...ok('Verified'), ...errors } } },
  '/blood-banks/{id}/history': { get: { tags: ['Blood'], summary: 'Blood inventory change log', security: secured, parameters: [idPath, ...pageParams, q('bloodGroup', bloodGroupEnum)], responses: { ...ok('History'), ...errors } } },
  '/beds/categories': { get: { tags: ['Beds'], summary: 'Bed categories', responses: ok('Categories') } },
  '/beds/search': {
    get: {
      tags: ['Beds'],
      summary: 'Hospital-reported bed availability (does not guarantee admission)',
      parameters: [q('categoryId', { type: 'integer' }), q('lat', { type: 'number' }), q('lng', { type: 'number' }), q('radiusKm', { type: 'number' }), q('emergencyOnly', { type: 'boolean' }), q('availableOnly', { type: 'boolean' }), q('sort', { type: 'string', enum: ['relevance', 'distance', 'available', 'freshness'] })],
      responses: { ...ok('Results with meta.disclaimer'), 400: errors[400] },
    },
  },
  '/hospitals': { post: { tags: ['Beds'], summary: 'Register a hospital (HOSPITAL_OPERATOR); starts PENDING', security: secured, requestBody: jsonBody({ ...facilityProps, registrationNumber: { type: 'string' }, emergencyPhone: { type: 'string' }, hasEmergencyDept: { type: 'boolean' } }), responses: { 201: { description: 'Created' }, ...errors } } },
  '/hospitals/{id}': {
    get: { tags: ['Beds'], summary: 'Hospital profile with bed availability', parameters: [idPath], responses: { ...ok('Hospital'), 404: { description: 'Not found' } } },
    put: { tags: ['Beds'], summary: 'Edit hospital profile (operator or ADMIN)', security: secured, parameters: [idPath], requestBody: jsonBody(facilityProps), responses: { ...ok('Updated'), ...errors } },
  },
  '/hospitals/{id}/beds/{categoryId}': {
    put: { tags: ['Beds'], summary: 'Report beds for one category; available = total - occupied (server-computed, CHECK-enforced)', security: secured, parameters: [idPath, { name: 'categoryId', in: 'path', required: true, schema: { type: 'integer' } }], requestBody: jsonBody({ totalBeds: { type: 'integer' }, occupiedBeds: { type: 'integer' }, note: { type: 'string' } }, ['totalBeds', 'occupiedBeds']), responses: { ...ok('Updated'), ...errors } },
  },
  '/hospitals/{id}/verify': { post: { tags: ['Beds'], summary: 'Confirm all bed counts are current', security: secured, parameters: [idPath], responses: { ...ok('Verified'), ...errors } } },
  '/hospitals/{id}/history': { get: { tags: ['Beds'], summary: 'Bed change log', security: secured, parameters: [idPath, ...pageParams], responses: { ...ok('History'), ...errors } } },
};

const facilityTypeParams = [
  { name: 'type', in: 'path', required: true, schema: { type: 'string', enum: ['pharmacy', 'hospital', 'blood_bank'] } },
  idPath,
];
const riskEnum = { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] };
const predictionPaths = {
  '/predictions/model': { get: { tags: ['Predictions'], summary: 'ML model status and hold-out metrics vs baseline (PHARMACY_OWNER, ADMIN); reports unavailability instead of failing', security: secured, responses: ok('Model status') } },
  '/predictions': {
    get: { tags: ['Predictions'], summary: 'Latest shortage estimate per medicine (owners: own pharmacies, pharmacyId required)', security: secured, parameters: [...pageParams, q('pharmacyId', { type: 'integer' }), q('riskLevel', riskEnum)], responses: { ...ok('Estimates with meta.counts and meta.disclaimer'), ...errors } },
  },
  '/predictions/{id}': { get: { tags: ['Predictions'], summary: 'One estimate with contributing factors and similar demand patterns', security: secured, parameters: [idPath], responses: { ...ok('Estimate'), ...errors } } },
  '/predictions/pharmacies/{id}/run': { post: { tags: ['Predictions'], summary: 'Estimate shortage risk for every medicine the pharmacy lists (calls the ML service)', security: secured, parameters: [idPath], responses: { 201: { description: 'Counts by risk level, skipped items' }, 503: { description: 'ML service unavailable; nothing stored' }, ...errors } } },
  '/predictions/run': { post: { tags: ['Predictions'], summary: 'Estimate one medicine at one pharmacy, with KNN similar demand patterns', security: secured, requestBody: jsonBody({ pharmacyId: { type: 'integer' }, medicineId: { type: 'integer' } }, ['pharmacyId', 'medicineId']), responses: { 201: { description: 'Stored estimate' }, 422: { description: 'Not enough demand history' }, 503: { description: 'ML service unavailable' }, ...errors } } },
  '/predictions/run-all': { post: { tags: ['Predictions'], summary: 'ADMIN: estimate for every approved pharmacy', security: secured, responses: { 201: { description: 'Totals' }, ...errors } } },
  '/predictions/overview': { get: { tags: ['Predictions'], summary: 'ADMIN: risk counts, highest-risk listings, medicines at risk in most pharmacies', security: secured, responses: { ...ok('Overview'), ...errors } } },
};

const adminOpsPaths = {
  '/admin/facilities': {
    get: { tags: ['Admin'], summary: 'Facilities of one type for review, with owner and pending counts', security: secured, parameters: [...pageParams, q('type', { type: 'string', enum: ['pharmacy', 'hospital', 'blood_bank'] }), q('status', { type: 'string', enum: ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'] }), q('search', { type: 'string' })], responses: { ...ok('Facilities'), ...errors } },
  },
  '/admin/facilities/{type}/{id}': { get: { tags: ['Admin'], summary: 'Facility detail with allowed review transitions', security: secured, parameters: facilityTypeParams, responses: { ...ok('Facility'), ...errors } } },
  '/admin/facilities/{type}/{id}/status': {
    patch: { tags: ['Admin'], summary: 'Approve, reject or suspend (reason required except to approve); owner notified in-app', security: secured, parameters: facilityTypeParams, requestBody: jsonBody({ status: { type: 'string', enum: ['APPROVED', 'REJECTED', 'SUSPENDED'] }, reason: { type: 'string' } }, ['status']), responses: { ...ok('Updated facility'), 409: { description: 'Transition not allowed' }, ...errors } },
  },
  '/admin/facilities/{type}/{id}/location': {
    patch: { tags: ['Admin'], summary: 'Mark the map position as verified or unverified', security: secured, parameters: facilityTypeParams, requestBody: jsonBody({ verified: { type: 'boolean' } }, ['verified']), responses: { ...ok('Updated facility'), ...errors } },
  },
  '/admin/audit-logs': {
    get: { tags: ['Admin'], summary: 'Read-only audit log with filters', security: secured, parameters: [...pageParams, q('action', { type: 'string' }), q('entityType', { type: 'string' }), q('entityId', { type: 'string' }), q('actorId', { type: 'integer' }), q('from', { type: 'string', format: 'date-time' }), q('to', { type: 'string', format: 'date-time' })], responses: { ...ok('Audit entries'), ...errors } },
  },
  '/admin/audit-logs/facets': { get: { tags: ['Admin'], summary: 'Distinct actions and entity types', security: secured, responses: { ...ok('Facets'), ...errors } } },
  '/admin/notifications/broadcast': {
    post: { tags: ['Admin'], summary: 'In-app notice to active users, optionally by role (no email/SMS)', security: secured, requestBody: jsonBody({ title: { type: 'string' }, message: { type: 'string' }, roles: { type: 'array', items: { type: 'string' } }, link: { type: 'string', description: 'In-app path' } }, ['title', 'message']), responses: { 201: { description: 'Recipient count' }, ...errors } },
  },
};

const authPaths = {
  '/auth/register': {
    post: {
      tags: ['Auth'],
      summary: 'Create an account (roles: USER, PHARMACY_OWNER, HOSPITAL_OPERATOR, BLOOD_BANK_OPERATOR)',
      requestBody: jsonBody(
        {
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          password: { type: 'string', description: '8-72 chars, upper, lower and digit' },
          phone: { type: 'string' },
          role: { type: 'string', enum: ['USER', 'PHARMACY_OWNER', 'HOSPITAL_OPERATOR', 'BLOOD_BANK_OPERATOR'] },
        },
        ['name', 'email', 'password'],
      ),
      responses: { 201: { description: 'Account created; returns JWT and user' }, 400: errors[400], 409: { description: 'Email already registered' } },
    },
  },
  '/auth/login': {
    post: {
      tags: ['Auth'],
      summary: 'Log in and receive a JWT',
      requestBody: jsonBody({ email: { type: 'string' }, password: { type: 'string' } }, ['email', 'password']),
      responses: { ...ok('JWT and user'), 401: { description: 'Invalid email or password' }, 403: { description: 'Account disabled' } },
    },
  },
  '/auth/me': {
    get: { tags: ['Auth'], summary: 'Current user profile', security: secured, responses: { ...ok('User'), 401: errors[401] } },
    put: {
      tags: ['Auth'],
      summary: 'Update name / phone',
      security: secured,
      requestBody: jsonBody({ name: { type: 'string' }, phone: { type: 'string', nullable: true } }),
      responses: { ...ok('Updated user'), 400: errors[400], 401: errors[401] },
    },
  },
  '/auth/password': {
    put: {
      tags: ['Auth'],
      summary: 'Change password',
      security: secured,
      requestBody: jsonBody({ currentPassword: { type: 'string' }, newPassword: { type: 'string' } }, ['currentPassword', 'newPassword']),
      responses: { ...ok('Password changed'), 400: errors[400], 401: errors[401] },
    },
  },
  '/users/me/favorites': {
    get: { tags: ['Users'], summary: 'Saved pharmacies', security: secured, responses: { ...ok('Favourites'), 401: errors[401] } },
    post: {
      tags: ['Users'],
      summary: 'Save an approved pharmacy',
      security: secured,
      requestBody: jsonBody({ pharmacyId: { type: 'integer' } }, ['pharmacyId']),
      responses: { 201: { description: 'Saved' }, 404: { description: 'Pharmacy not found or not approved' } },
    },
  },
  '/users/me/favorites/{pharmacyId}': {
    delete: {
      tags: ['Users'],
      summary: 'Remove a saved pharmacy',
      security: secured,
      parameters: [{ name: 'pharmacyId', in: 'path', required: true, schema: { type: 'integer' } }],
      responses: { ...ok('Removed'), 404: { description: 'Not a favourite' } },
    },
  },
  '/users/me/searches': {
    get: {
      tags: ['Users'],
      summary: 'Recent medicine searches of the current user',
      security: secured,
      parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer', maximum: 50 } }],
      responses: ok('Search history'),
    },
  },
  '/notifications': {
    get: {
      tags: ['Notifications'],
      summary: 'In-app notifications (meta.unreadCount included)',
      security: secured,
      parameters: [...pageParams, { name: 'unreadOnly', in: 'query', schema: { type: 'boolean' } }],
      responses: ok('Notifications'),
    },
  },
  '/notifications/read-all': { patch: { tags: ['Notifications'], summary: 'Mark all as read', security: secured, responses: ok('Count updated') } },
  '/notifications/{id}/read': {
    patch: {
      tags: ['Notifications'],
      summary: 'Mark one as read',
      security: secured,
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
      responses: { ...ok('Marked'), 404: { description: 'Not found (or not yours)' } },
    },
  },
  '/pharmacies/mine': {
    get: { tags: ['Pharmacies'], summary: "Caller's pharmacies with stock summary (PHARMACY_OWNER)", security: secured, responses: { ...ok('Pharmacies'), 403: errors[403] } },
  },
  '/hospitals/mine': {
    get: { tags: ['Hospitals'], summary: "Caller's hospitals, beds and blood banks (HOSPITAL_OPERATOR)", security: secured, responses: { ...ok('Hospitals'), 403: errors[403] } },
  },
  '/blood-banks/mine': {
    get: { tags: ['Blood banks'], summary: "Caller's blood banks with units per group", security: secured, responses: { ...ok('Blood banks'), 403: errors[403] } },
  },
  '/admin/dashboard': {
    get: { tags: ['Admin'], summary: 'Platform statistics (ADMIN)', security: secured, responses: { ...ok('Statistics'), 403: errors[403] } },
  },
  '/admin/users': {
    get: {
      tags: ['Admin'],
      summary: 'List users (ADMIN)',
      security: secured,
      parameters: [
        ...pageParams,
        { name: 'search', in: 'query', schema: { type: 'string' } },
        { name: 'role', in: 'query', schema: { type: 'string' } },
        { name: 'status', in: 'query', schema: { type: 'string', enum: ['active', 'inactive'] } },
      ],
      responses: { ...ok('Users'), 403: errors[403] },
    },
  },
  '/admin/users/{id}/status': {
    patch: {
      tags: ['Admin'],
      summary: 'Activate / deactivate a user (ADMIN, not self)',
      security: secured,
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
      requestBody: jsonBody({ isActive: { type: 'boolean' }, reason: { type: 'string' } }, ['isActive']),
      responses: { ...ok('Updated user'), 400: errors[400], 403: errors[403], 404: { description: 'User not found' } },
    },
  },
};
export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'Smart Medicine Availability & Emergency Locator API',
    version: '0.1.0',
    description:
      'REST API for medicine, blood and emergency-bed availability discovery. ' +
      'Availability data is reported by facilities and must be confirmed directly with them. ' +
      'This is an information system, not a medical diagnosis or treatment system.',
  },
  servers: [{ url: '/api' }],
  components: {
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            properties: {
              code: { type: 'string' },
              message: { type: 'string' },
              details: {},
            },
          },
        },
      },
    },
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  paths: {
    ...authPaths,
    ...medicinePaths,
    ...pharmacyPaths,
    ...inventoryPaths,
    ...locatorPaths,
    ...emergencyPaths,
    ...predictionPaths,
    ...adminOpsPaths,
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Health check for the API, database and ML service',
        responses: {
          200: { description: 'API and database are reachable' },
          503: { description: 'Database is unreachable' },
        },
      },
    },
    '/public/stats': {
      get: {
        tags: ['Public'],
        summary: 'Aggregate platform counts for the landing page',
        responses: { 200: { description: 'Counts of medicines and approved facilities' } },
      },
    },
  },
};
