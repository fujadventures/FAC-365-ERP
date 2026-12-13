import path from 'node:path';

/**
 * Where this instance keeps its runtime files (database + uploaded employee
 * documents).
 *
 * It defaults to `<repo>/data` so production behaviour is unchanged. Setting
 * ERP_DATA_DIR points a second instance at its own copy, which is how HR
 * workflow repairs are exercised without writing test records into the live
 * employee, payroll and leave data.
 */
export const DATA_DIR = process.env.ERP_DATA_DIR ? path.resolve(process.env.ERP_DATA_DIR) : path.join(process.cwd(), 'data');

export const DB_PATH = path.join(DATA_DIR, 'erp.db');
