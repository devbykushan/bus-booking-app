import { Pool } from 'pg';
import dotenv from 'dotenv';
import path from 'path';
import crypto from 'crypto';

// Load environment variables from backend/.env or root .env
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

const connectionString = process.env.DATABASE_URL;

let pool: Pool;

export function getPool(): Pool {
  if (!pool) {
    if (!connectionString) {
      throw new Error('DATABASE_URL is not defined in environment variables.');
    }
    pool = new Pool({
      connectionString,
      ssl: {
        rejectUnauthorized: false,
      },
      max: 10,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 30000,
      keepAlive: true,
    });

    pool.on('error', (err) => {
      // Idle client disconnected by Neon serverless compute suspend - ignore safely
      console.warn('Neon PostgreSQL idle client warning:', err.message);
    });
  }
  return pool;
}

/**
 * Resilient query helper that automatically retries once if a serverless connection was suspended
 */
export async function dbQuery(text: string, params?: any[]) {
  const p = getPool();
  try {
    return await p.query(text, params);
  } catch (err: any) {
    if (err && err.message && (err.message.includes('Connection terminated') || err.message.includes('closed') || err.message.includes('timeout'))) {
      console.warn('Re-executing query after Neon compute resume...');
      return await p.query(text, params);
    }
    throw err;
  }
}


// ─── Password Hashing & Verification (PBKDF2 with salt) ────────────────────────

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, combinedHash: string): boolean {
  if (!combinedHash || !combinedHash.includes(':')) return false;
  const [salt, originalHash] = combinedHash.split(':');
  if (!salt || !originalHash) return false;
  const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(originalHash, 'hex'));
  } catch {
    return false;
  }
}

export async function initDb(): Promise<void> {
  const p = getPool();
  await initializeSchema(p);
  await seedData(p);
  await seedUsers(p);
  await seedReviews(p);
  try {
    await p.query(`UPDATE bookings SET "qrCodeData" = CONCAT('PNR:', "pnr") WHERE "qrCodeData" LIKE '%dewminasuperline.lk%'`);
    await p.query(`
      UPDATE seats s
      SET "price" = r."priceStarting"
      FROM routes r
      WHERE s."routeId" = r."id" AND (s."price" = 3430 OR s."price" = 1800 OR s."price" > r."priceStarting" * 1.5);
    `);
    await p.query(`
      UPDATE bookings b
      SET "baseFare" = r."priceStarting",
          "taxAmount" = ROUND(r."priceStarting" * 0.10, 2),
          "totalFare" = ROUND(r."priceStarting" * 1.10, 2)
      FROM routes r
      WHERE b."routeId" = r."id" AND b."baseFare" > (r."priceStarting" * 1.5);
    `);
  } catch (_) {}
}

export async function initializeSchema(p: Pool): Promise<void> {
  await p.query(`
    CREATE TABLE IF NOT EXISTS users (
      "id" TEXT PRIMARY KEY,
      "name" TEXT NOT NULL,
      "email" TEXT UNIQUE NOT NULL,
      "password" TEXT NOT NULL,
      "role" TEXT NOT NULL DEFAULT 'passenger',
      "phone" TEXT,
      "avatarUrl" TEXT,
      "permissions" TEXT NOT NULL DEFAULT '[]',
      "createdAt" TEXT NOT NULL
    );

    ALTER TABLE users ADD COLUMN IF NOT EXISTS "permissions" TEXT NOT NULL DEFAULT '[]';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS "emergencyContactName" TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS "emergencyContactPhone" TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS "notifyWhatsapp" BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS "notifySms" BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS "avatarUrl" TEXT;

    CREATE TABLE IF NOT EXISTS saved_passengers (
      "id" TEXT PRIMARY KEY,
      "userId" TEXT NOT NULL REFERENCES users("id") ON DELETE CASCADE,
      "name" TEXT NOT NULL,
      "nic" TEXT,
      "phone" TEXT,
      "gender" TEXT,
      "createdAt" TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_saved_passengers_user ON saved_passengers("userId");

    CREATE INDEX IF NOT EXISTS idx_users_email ON users(LOWER("email"));

    CREATE TABLE IF NOT EXISTS otps (
      "email" TEXT PRIMARY KEY,
      "otp" TEXT NOT NULL,
      "expiresAt" BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS timetables (
      "id" TEXT PRIMARY KEY,
      "busNumber" TEXT NOT NULL,
      "operatorId" TEXT NOT NULL,
      "operatorName" TEXT NOT NULL,
      "busType" TEXT NOT NULL,
      "price" DOUBLE PRECISION NOT NULL,
      "anchorDate" TEXT NOT NULL,
      "pattern" TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS timetable_overrides (
      "id" TEXT PRIMARY KEY,
      "timetableId" TEXT NOT NULL REFERENCES timetables("id") ON DELETE CASCADE,
      "busNumber" TEXT NOT NULL,
      "date" TEXT NOT NULL,
      "outTime" TEXT,
      "inTime" TEXT,
      "isOff" BOOLEAN NOT NULL DEFAULT FALSE,
      "price" DOUBLE PRECISION,
      "busType" TEXT,
      "note" TEXT,
      "updatedBy" TEXT,
      "updatedAt" TEXT NOT NULL,
      UNIQUE("timetableId", "date")
    );
    CREATE INDEX IF NOT EXISTS idx_tt_overrides_tt_date ON timetable_overrides("timetableId", "date");

    CREATE TABLE IF NOT EXISTS routes (
      "id" TEXT PRIMARY KEY,
      "operatorId" TEXT NOT NULL,
      "operatorName" TEXT NOT NULL,
      "operatorRating" DOUBLE PRECISION NOT NULL DEFAULT 4.8,
      "busNumber" TEXT NOT NULL,
      "busType" TEXT NOT NULL,
      "origin" TEXT NOT NULL,
      "destination" TEXT NOT NULL,
      "departureDate" TEXT NOT NULL,
      "departureTime" TEXT NOT NULL,
      "arrivalTime" TEXT NOT NULL,
      "duration" TEXT NOT NULL,
      "priceStarting" DOUBLE PRECISION NOT NULL,
      "hasUpperDeck" INTEGER NOT NULL DEFAULT 0,
      "amenities" TEXT NOT NULL DEFAULT '[]',
      "gpsLat" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "gpsLng" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "gpsSpeedKmH" INTEGER NOT NULL DEFAULT 0,
      "gpsCurrentStop" TEXT NOT NULL DEFAULT '',
      "gpsNextStop" TEXT NOT NULL DEFAULT '',
      "gpsEtaMinutes" INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS seats (
      "id" TEXT PRIMARY KEY,
      "routeId" TEXT NOT NULL,
      "number" TEXT NOT NULL,
      "deck" TEXT NOT NULL DEFAULT 'lower',
      "row" INTEGER NOT NULL,
      "col" INTEGER NOT NULL,
      "price" DOUBLE PRECISION NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'available',
      "isSleeper" INTEGER NOT NULL DEFAULT 0,
      "isFemaleOnly" INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY ("routeId") REFERENCES routes("id") ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS boarding_points (
      "id" TEXT PRIMARY KEY,
      "routeId" TEXT NOT NULL,
      "type" TEXT NOT NULL DEFAULT 'boarding',
      "name" TEXT NOT NULL,
      "time" TEXT NOT NULL,
      "landmark" TEXT NOT NULL DEFAULT '',
      "lat" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "lng" DOUBLE PRECISION NOT NULL DEFAULT 0,
      FOREIGN KEY ("routeId") REFERENCES routes("id") ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bookings (
      "id" TEXT PRIMARY KEY,
      "pnr" TEXT UNIQUE NOT NULL,
      "routeId" TEXT NOT NULL,
      "operatorName" TEXT NOT NULL,
      "busNumber" TEXT NOT NULL,
      "busType" TEXT NOT NULL,
      "origin" TEXT NOT NULL,
      "destination" TEXT NOT NULL,
      "departureDate" TEXT NOT NULL,
      "departureTime" TEXT NOT NULL,
      "boardingPointId" TEXT NOT NULL,
      "dropPointId" TEXT NOT NULL,
      "seatIds" TEXT NOT NULL DEFAULT '[]',
      "passengerName" TEXT NOT NULL,
      "passengerEmail" TEXT NOT NULL,
      "passengerPhone" TEXT NOT NULL,
      "passengerGender" TEXT NOT NULL DEFAULT 'other',
      "passengerAge" INTEGER NOT NULL DEFAULT 0,
      "baseFare" DOUBLE PRECISION NOT NULL,
      "taxAmount" DOUBLE PRECISION NOT NULL,
      "insuranceAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "discountAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "totalFare" DOUBLE PRECISION NOT NULL,
      "promoCodeApplied" TEXT,
      "paymentMethod" TEXT NOT NULL DEFAULT 'card',
      "paymentStatus" TEXT NOT NULL DEFAULT 'paid',
      "bookingStatus" TEXT NOT NULL DEFAULT 'confirmed',
      "qrCodeData" TEXT NOT NULL,
      "createdAt" TEXT NOT NULL,
      FOREIGN KEY ("routeId") REFERENCES routes("id")
    );

    ALTER TABLE bookings ADD COLUMN IF NOT EXISTS "roundTripGroupId" TEXT;
    ALTER TABLE bookings ADD COLUMN IF NOT EXISTS "legType" TEXT;
    ALTER TABLE bookings ADD COLUMN IF NOT EXISTS "linkedPnr" TEXT;

    CREATE TABLE IF NOT EXISTS payment_slips (
      "id" TEXT PRIMARY KEY,
      "bookingId" TEXT NOT NULL,
      "pnr" TEXT NOT NULL,
      "imageData" TEXT NOT NULL,
      "imageMime" TEXT NOT NULL DEFAULT 'image/jpeg',
      "amount" DOUBLE PRECISION NOT NULL,
      "passengerName" TEXT NOT NULL DEFAULT '',
      "passengerPhone" TEXT NOT NULL DEFAULT '',
      "uploadedAt" TEXT NOT NULL,
      "reviewedAt" TEXT,
      "reviewedBy" TEXT,
      "status" TEXT NOT NULL DEFAULT 'pending'
    );

    CREATE TABLE IF NOT EXISTS whatsapp_auth (
      "id" TEXT PRIMARY KEY,
      "data" TEXT NOT NULL,
      "updatedAt" TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS promo_codes (
      "id" TEXT PRIMARY KEY,
      "code" TEXT UNIQUE NOT NULL,
      "discountPercent" DOUBLE PRECISION NOT NULL,
      "maxDiscount" DOUBLE PRECISION,
      "validUntil" TEXT,
      "usageCount" INTEGER NOT NULL DEFAULT 0,
      "maxUsage" INTEGER,
      "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
      "createdAt" TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS website_analytics (
      "id" SERIAL PRIMARY KEY,
      "source" TEXT NOT NULL,
      "referrer" TEXT,
      "isMobile" BOOLEAN DEFAULT TRUE,
      "screenWidth" INTEGER,
      "city" TEXT,
      "ipHash" TEXT,
      "path" TEXT DEFAULT '/',
      "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_website_analytics_created ON website_analytics("createdAt");

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      "id" SERIAL PRIMARY KEY,
      "userId" TEXT,
      "endpoint" TEXT UNIQUE NOT NULL,
      "p256dh" TEXT NOT NULL,
      "auth" TEXT NOT NULL,
      "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_push_sub_user ON push_subscriptions("userId");
    CREATE INDEX IF NOT EXISTS idx_push_sub_endpoint ON push_subscriptions("endpoint");

    CREATE TABLE IF NOT EXISTS reviews (
      "id" TEXT PRIMARY KEY,
      "userId" TEXT,
      "passengerName" TEXT NOT NULL,
      "routeId" TEXT,
      "pnr" TEXT,
      "rating" INTEGER NOT NULL CHECK ("rating" >= 1 AND "rating" <= 5),
      "comment" TEXT,
      "tags" TEXT NOT NULL DEFAULT '[]',
      "busNumber" TEXT,
      "status" TEXT NOT NULL DEFAULT 'approved',
      "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_reviews_status ON reviews("status");
    CREATE INDEX IF NOT EXISTS idx_reviews_created ON reviews("createdAt" DESC);

    UPDATE routes 
    SET "busType" = 'Normal Service', "priceStarting" = 1157 
    WHERE "busType" LIKE '%Normal Service%' OR "busType" LIKE '%58 Seats%' OR "busType" LIKE '%54 Seats%' OR "busNumber" LIKE '%Route 98%' OR "busNumber" LIKE '%ND-3223%';

    UPDATE routes 
    SET "busType" = 'Super Luxury' 
    WHERE "busType" LIKE '%Super Luxury%';

    UPDATE seats 
    SET "price" = 1157 
    WHERE "routeId" IN (
      SELECT "id" FROM routes 
      WHERE "busType" LIKE '%Normal%' OR "busNumber" LIKE '%Route 98%' OR "busNumber" LIKE '%ND-3223%'
    );

    UPDATE routes 
    SET "duration" = '7h 45m' 
    WHERE "duration" = '6h 30m' OR "duration" LIKE '%6h 30%';
  `);
}

// ─── Seat generator helper ────────────────────────────────────────────────────

export function buildSeats(
  routeId: string,
  busType: string,
  hasUpperDeck: boolean,
  routePrice?: number
): { id: string; routeId: string; number: string; deck: string; row: number; col: number; price: number; status: string; isSleeper: number; isFemaleOnly: number }[] {
  const seats: ReturnType<typeof buildSeats> = [];
  const basePrice = routePrice || (busType.includes('Normal Service') ? 1157 : busType.includes('Sleeper') ? 3000 : busType.includes('Super Luxury') ? 2670 : 1500);

  if (busType.includes('49 Seats') || busType.includes('Super Luxury')) {
    const femaleSeats = ['15', '19', '20', '23'];
    for (let r = 1; r <= 11; r++) {
      const leftWindowNum = ((r - 1) * 4 + 3).toString();
      const leftAisleNum = ((r - 1) * 4 + 4).toString();
      const rightAisleNum = ((r - 1) * 4 + 2).toString();
      const rightWindowNum = ((r - 1) * 4 + 1).toString();

      seats.push(
        { id: `${routeId}-${leftWindowNum}`, routeId, number: leftWindowNum, deck: 'lower', row: r, col: 1, price: basePrice, status: 'available', isSleeper: 0, isFemaleOnly: femaleSeats.includes(leftWindowNum) ? 1 : 0 },
        { id: `${routeId}-${leftAisleNum}`, routeId, number: leftAisleNum, deck: 'lower', row: r, col: 2, price: basePrice, status: 'available', isSleeper: 0, isFemaleOnly: femaleSeats.includes(leftAisleNum) ? 1 : 0 },
        { id: `${routeId}-${rightAisleNum}`, routeId, number: rightAisleNum, deck: 'lower', row: r, col: 4, price: basePrice, status: 'available', isSleeper: 0, isFemaleOnly: femaleSeats.includes(rightAisleNum) ? 1 : 0 },
        { id: `${routeId}-${rightWindowNum}`, routeId, number: rightWindowNum, deck: 'lower', row: r, col: 5, price: basePrice, status: 'available', isSleeper: 0, isFemaleOnly: femaleSeats.includes(rightWindowNum) ? 1 : 0 }
      );
    }
    const backSeats = [
      { num: '47', col: 1 },
      { num: '48', col: 2 },
      { num: '49', col: 3 },
      { num: '46', col: 4 },
      { num: '45', col: 5 },
    ];
    backSeats.forEach(s => {
      seats.push({ id: `${routeId}-${s.num}`, routeId, number: s.num, deck: 'lower', row: 12, col: s.col, price: basePrice, status: 'available', isSleeper: 0, isFemaleOnly: 0 });
    });
    return seats;
  }

  if (busType.includes('58 Seats') || busType.includes('Normal Service') || busType.includes('54 Seats 3*2') || busType.includes('Ashok Leyland') || busType.includes('3*2')) {
    const femaleSeats = ['2', '3', '7', '8'];

    // Row 0: Top Left Seat #1
    seats.push({
      id: `${routeId}-1`, routeId, number: '1', deck: 'lower', row: 0, col: 1, price: basePrice, status: 'available', isSleeper: 0, isFemaleOnly: 0
    });

    // Rows 1 to 9: 2 left (cols 1,2) and 3 right (cols 4,5,6)
    let currentNum = 2;
    for (let r = 1; r <= 9; r++) {
      [1, 2, 4, 5, 6].forEach((c) => {
        const numStr = currentNum.toString();
        seats.push({
          id: `${routeId}-${numStr}`,
          routeId,
          number: numStr,
          deck: 'lower',
          row: r,
          col: c,
          price: basePrice,
          status: 'available',
          isSleeper: 0,
          isFemaleOnly: 0,
        });
        currentNum++;
      });
    }

    // Rows 10 & 11: 3 right seats only (cols 4,5,6)
    for (let r = 10; r <= 11; r++) {
      [4, 5, 6].forEach((c) => {
        const numStr = currentNum.toString();
        seats.push({
          id: `${routeId}-${numStr}`,
          routeId,
          number: numStr,
          deck: 'lower',
          row: r,
          col: c,
          price: basePrice,
          status: 'available',
          isSleeper: 0,
          isFemaleOnly: 0,
        });
        currentNum++;
      });
    }

    // Row 12: 6 rear seats (cols 1,2,3,4,5,6)
    [1, 2, 3, 4, 5, 6].forEach((c) => {
      const numStr = currentNum.toString();
      seats.push({
        id: `${routeId}-${numStr}`,
        routeId,
        number: numStr,
        deck: 'lower',
        row: 12,
        col: c,
        price: basePrice,
        status: 'available',
        isSleeper: 0,
        isFemaleOnly: 0,
      });
      currentNum++;
    });

    return seats;
  }

  if (busType.includes('Ashok Leyland (54 Seats')) {
    for (let r = 1; r <= 13; r++) {
      for (const c of [1, 2, 4, 5]) {
        const seatNum = `${r}${String.fromCharCode(64 + (c > 3 ? c - 1 : c))}`;
        seats.push({ id: `${routeId}-${seatNum}`, routeId, number: seatNum, deck: 'lower', row: r, col: c, price: basePrice, status: 'available', isSleeper: 0, isFemaleOnly: 0 });
      }
    }
    for (const c of [1, 2]) {
      const seatNum = `14${String.fromCharCode(64 + c)}`;
      seats.push({ id: `${routeId}-${seatNum}`, routeId, number: seatNum, deck: 'lower', row: 14, col: c, price: basePrice, status: 'available', isSleeper: 0, isFemaleOnly: 0 });
    }
    return seats;
  }

  if (busType.includes('Yutong')) {
    for (let r = 1; r <= 12; r++) {
      for (const c of [1, 2, 4, 5]) {
        const seatNum = `Y${r}${String.fromCharCode(64 + (c > 3 ? c - 1 : c))}`;
        seats.push({ id: `${routeId}-${seatNum}`, routeId, number: seatNum, deck: 'lower', row: r, col: c, price: basePrice, status: 'available', isSleeper: 0, isFemaleOnly: 0 });
      }
    }
    if (busType.includes('51 Seats')) {
      for (const c of [1, 2, 3]) {
        const seatNum = `Y13${String.fromCharCode(64 + c)}`;
        seats.push({ id: `${routeId}-${seatNum}`, routeId, number: seatNum, deck: 'lower', row: 13, col: c, price: basePrice, status: 'available', isSleeper: 0, isFemaleOnly: 0 });
      }
    }
    return seats;
  }

  // 1. Lanka Ashok Leyland 57-Seat 3*2 Model (Classic Sri Lanka Leyland Intercity)
  if (busType.includes('3*2') || busType.includes('Leyland')) {
    const totalRows = 11;
    for (let r = 1; r <= totalRows; r++) {
      const cols = [1, 2, 3, 5, 6];
      for (const c of cols) {
        const isFemaleOnly = 0;
        const seatLetter = String.fromCharCode(64 + (c > 4 ? c - 1 : c));
        const seatNum = `${r}${seatLetter}`;
        const isBooked = 'available';

        seats.push({
          id: `${routeId}-${seatNum}`,
          routeId,
          number: seatNum,
          deck: 'lower',
          row: r,
          col: c,
          price: basePrice,
          status: isBooked,
          isSleeper: 0,
          isFemaleOnly,
        });
      }
    }
    for (const c of [1, 2]) {
      const seatNum = `12${String.fromCharCode(64 + c)}`;
      seats.push({
        id: `${routeId}-${seatNum}`,
        routeId,
        number: seatNum,
        deck: 'lower',
        row: 12,
        col: c,
        price: basePrice,
        status: 'available',
        isSleeper: 0,
        isFemaleOnly: 0,
      });
    }
    return seats;
  }

  // 2. Lanka Ashok Leyland 57-Seat 2*2 Model
  if (busType.includes('2*2')) {
    const totalRows = 14;
    for (let r = 1; r <= totalRows; r++) {
      for (const c of [1, 2, 4, 5]) {
        const isFemaleOnly = 0;
        const seatLetter = String.fromCharCode(64 + (c > 3 ? c - 1 : c));
        const seatNum = `${r}${seatLetter}`;
        const isBooked = 'available';

        seats.push({
          id: `${routeId}-${seatNum}`,
          routeId,
          number: seatNum,
          deck: 'lower',
          row: r,
          col: c,
          price: basePrice,
          status: isBooked,
          isSleeper: 0,
          isFemaleOnly,
        });
      }
    }
    seats.push({
      id: `${routeId}-15A`,
      routeId,
      number: '15A',
      deck: 'lower',
      row: 15,
      col: 1,
      price: basePrice,
      status: 'available',
      isSleeper: 0,
      isFemaleOnly: 0,
    });
    return seats;
  }

  // 3. Default Sleeper or Volvo Multi-Axle layouts
  const totalRows = busType.includes('Sleeper') ? 6 : 10;

  for (const deck of hasUpperDeck ? ['lower', 'upper'] : ['lower']) {
    for (let r = 1; r <= totalRows; r++) {
      const cols = busType.includes('Sleeper') ? [1, 2, 4] : [1, 2, 4, 5];
      for (const c of cols) {
        const isLower = deck === 'lower';
        const isFemaleOnly = 0;
        const prefix = deck === 'lower' ? 'L' : 'U';
        const seatNum = `${prefix}${r}${String.fromCharCode(64 + c)}`;
        const isBooked = 'available';

        seats.push({
          id: `${routeId}-${seatNum}`,
          routeId,
          number: seatNum,
          deck,
          row: r,
          col: c,
          price: deck === 'upper' ? basePrice + 400 : basePrice,
          status: isBooked,
          isSleeper: busType.includes('Sleeper') ? 1 : 0,
          isFemaleOnly,
        });
      }
    }
  }

  return seats;
}

// ─── Seed data ────────────────────────────────────────────────────────────────

export async function seedData(p: Pool): Promise<void> {
  const tCountRes = await p.query('SELECT COUNT(*) as c FROM timetables');
  const tCount = parseInt(tCountRes.rows[0].c, 10);

  if (tCount === 0) {
    console.log('📅 Seeding timetables table with initial rotation data...');
    const ROTATION = [
      { out: '10.55 PM', in: null },        // Day 1
      { out: '11.35 PM', in: '12.40 PM' },  // Day 2
      { out: '12.00 AM', in: '01.40 PM' },  // Day 3
      { out: null,       in: '02.20 PM' },  // Day 4
      { out: null,       in: null },        // Day 5 (OFF)
      { out: '05.00 AM', in: '04.10 PM' },  // Day 6
      { out: null,       in: null },        // Day 7 (OFF)
      { out: '06.00 AM', in: '05.10 PM' },  // Day 8
      { out: '07.10 AM', in: '06.00 PM' },  // Day 9
      { out: '08.10 AM', in: '06.50 PM' },  // Day 10
      { out: null,       in: null },        // Day 11 (OFF)
      { out: '09.20 AM', in: '07.50 PM' },  // Day 12
      { out: '10.20 AM', in: '09.30 PM' },  // Day 13
      { out: '11.40 AM', in: '10.30 PM' },  // Day 14
      { out: '12.20 PM', in: '11.30 PM' },  // Day 15
      { out: '01.15 PM', in: null },        // Day 16
      { out: '02.20 PM', in: '12.40 AM' },  // Day 17
      { out: null,       in: '01.40 PM' },  // Day 18
      { out: null,       in: null },        // Day 19 (OFF)
      { out: null,       in: null },        // Day 20 (OFF)
      { out: null,       in: null },        // Day 21 (OFF)
    ];

    await p.query(`
      INSERT INTO timetables ("id", "busNumber", "operatorId", "operatorName", "busType", "price", "anchorDate", "pattern")
      VALUES 
      ($1, $2, $3, $4, $5, $6, $7, $8),
      ($9, $10, $11, $12, $13, $14, $15, $16)
    `, [
      'tt-nd2903', 'ND-2903', 'op-dewmina', 'Dewmina Super Line', 'Normal Service (58 Seats 3*2)', 1157.00, '2026-09-06T00:00:00Z', JSON.stringify(ROTATION),
      'tt-nd3223', 'ND-3223', 'op-dewmina', 'Dewmina Super Line', 'Normal Service (58 Seats 3*2)', 1157.00, '2026-09-09T00:00:00Z', JSON.stringify(ROTATION)
    ]);
  }

  const countRes = await p.query('SELECT COUNT(*) as c FROM routes');
  const count = parseInt(countRes.rows[0].c, 10);

  if (count > 0) {
    const checkRes = await p.query('SELECT id FROM routes WHERE id = $1', ['route-100']);
    if (checkRes.rows.length > 0) {
      console.log('🔄 Cleaning up old dummy routes to seed timetable calendar...');
      await p.query('DELETE FROM bookings');
      await p.query('DELETE FROM seats');
      await p.query('DELETE FROM boarding_points');
      await p.query('DELETE FROM routes');
    }
  }

  console.log('📅 Ensuring upcoming rolling timetable trips exist...');
  await generateTripsFromTimetables(p);
  lastEnsuredRollingDate = getColomboTodayStr();

  // Backfill arrival times on any existing generated routes that still have 'N/A'
  try {
    const naRoutes = await p.query(
      'SELECT "id", "departureTime", "busType" FROM routes WHERE "arrivalTime" = $1',
      ['N/A']
    );
    for (const r of naRoutes.rows) {
      const isNormal = String(r.busType || '').toLowerCase().includes('normal') || String(r.busType || '').toLowerCase().includes('leyland');
      const durationMinutes = isNormal ? 7 * 60 + 45 : 5 * 60 + 30;
      const calcArr = computeArrivalTime(r.departureTime, durationMinutes);
      if (calcArr !== 'N/A') {
        await p.query('UPDATE routes SET "arrivalTime" = $1 WHERE "id" = $2', [calcArr, r.id]);
        await p.query('UPDATE boarding_points SET "time" = $1 WHERE "routeId" = $2 AND "type" = $3 AND "time" = $4', [calcArr, r.id, 'drop', 'N/A']);
      }
    }
  } catch (err) {
    console.warn('[Timetables] Failed arrivalTime backfill:', err);
  }
}

export function getColomboTodayStr(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function parseUtcDateMs(dateInput: string): number {
  const datePart = String(dateInput || '').split('T')[0];
  const [y, m, d] = datePart.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return Date.UTC(2026, 0, 1);
  return Date.UTC(y, m - 1, d);
}

export function computeDayTurn(
  pattern: Array<{ out: string | null; in: string | null }>,
  anchorDate: string,
  dateStr: string,
  override?: any
) {
  const len = Array.isArray(pattern) ? pattern.length : 0;
  const diffDays = Math.round((parseUtcDateMs(dateStr) - parseUtcDateMs(anchorDate)) / 86400000);
  const turnIndex = len > 0 ? ((diffDays % len) + len) % len : 0;
  const masterTurn = len > 0 ? pattern[turnIndex] || { out: null, in: null } : { out: null, in: null };

  const masterOut = masterTurn.out || null;
  const masterIn = masterTurn.in || null;

  if (override) {
    const isOff = Boolean(override.isOff);
    const out = isOff ? null : (override.outTime || null);
    const inTime = isOff ? null : (override.inTime || null);
    return {
      cycleDay: turnIndex + 1,
      out,
      in: inTime,
      masterOut,
      masterIn,
      isOverridden: true,
      isOff: isOff || (!out && !inTime),
      overridePrice: override.price !== null && override.price !== undefined ? Number(override.price) : null,
      overrideBusType: override.busType || null,
      note: override.note || null,
      updatedBy: override.updatedBy || null,
      updatedAt: override.updatedAt || null,
    };
  }

  return {
    cycleDay: turnIndex + 1,
    out: masterOut,
    in: masterIn,
    masterOut,
    masterIn,
    isOverridden: false,
    isOff: !masterOut && !masterIn,
    overridePrice: null,
    overrideBusType: null,
    note: null,
    updatedBy: null,
    updatedAt: null,
  };
}

function computeArrivalTime(departureTime: string, durationMinutes: number): string {
  const match = String(departureTime || '').trim().match(/(\d{1,2})[:.](\d{2})\s*(am|pm)?/i);
  if (!match) return 'N/A';
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const meridian = match[3]?.toLowerCase();
  if (meridian === 'pm' && hours < 12) hours += 12;
  if (meridian === 'am' && hours === 12) hours = 0;

  const totalMins = (hours * 60 + minutes + durationMinutes) % (24 * 60);
  const arrHours24 = Math.floor(totalMins / 60);
  const arrMins = totalMins % 60;
  const arrMeridian = arrHours24 >= 12 ? 'PM' : 'AM';
  const arrHours12 = arrHours24 % 12 === 0 ? 12 : arrHours24 % 12;
  return `${String(arrHours12).padStart(2, '0')}:${String(arrMins).padStart(2, '0')} ${arrMeridian}`;
}

function buildRouteEntryForDirection(
  tt: any,
  dateStr: string,
  direction: 'OUT' | 'IN',
  departureTime: string,
  price: number,
  busType: string
) {
  const isOut = direction === 'OUT';
  const routeId = `route-${tt.busNumber}-${direction}-${dateStr}`;
  const origin = isOut ? 'Monaragala' : 'Colombo';
  const destination = isOut ? 'Colombo' : 'Monaragala';
  const isNormal = busType.toLowerCase().includes('normal') || busType.toLowerCase().includes('leyland');
  const durationMinutes = isNormal ? 7 * 60 + 45 : 5 * 60 + 30;
  const arrivalTime = computeArrivalTime(departureTime, durationMinutes);

  const route = {
    id: routeId,
    operatorId: tt.operatorId,
    operatorName: tt.operatorName,
    operatorRating: 4.8,
    busNumber: tt.busNumber,
    busType,
    origin,
    destination,
    departureDate: dateStr,
    departureTime,
    arrivalTime,
    duration: isNormal ? '7h 45m' : '5h 30m',
    priceStarting: price,
    hasUpperDeck: 0,
    amenities: JSON.stringify([isNormal ? 'Normal Service' : 'Super Luxury', 'Live GPS Tracking']),
    gpsLat: isOut ? 6.8722 : 6.9344,
    gpsLng: isOut ? 81.3507 : 79.8530,
    gpsSpeedKmH: 0,
    gpsCurrentStop: origin,
    gpsNextStop: '',
    gpsEtaMinutes: 0,
  };

  const boardingPoints = [
    {
      id: `bp-${routeId}-1`,
      routeId,
      type: 'boarding',
      name: isOut ? 'Monaragala Main Bus Station' : 'Colombo Fort Central Bus Stand',
      time: departureTime,
      landmark: '',
      lat: isOut ? 6.8722 : 6.9344,
      lng: isOut ? 81.3507 : 79.8530,
    },
    {
      id: `dp-${routeId}-1`,
      routeId,
      type: 'drop',
      name: isOut ? 'Colombo Fort Central Bus Stand' : 'Monaragala Main Bus Station',
      time: arrivalTime,
      landmark: '',
      lat: isOut ? 6.9344 : 6.8722,
      lng: isOut ? 79.8530 : 81.3507,
    },
  ];

  return { route, boardingPoints };
}

let lastEnsuredRollingDate: string | null = null;
let rollingSyncPromise: Promise<void> | null = null;

/**
 * Ensures the rolling 60-day timetable window from today (Asia/Colombo) is always populated,
 * even if the backend process remains up across midnight without restarting.
 */
export async function ensureRollingTrips(p: Pool): Promise<void> {
  const todayStr = getColomboTodayStr();
  if (lastEnsuredRollingDate === todayStr) return;

  if (!rollingSyncPromise) {
    rollingSyncPromise = (async () => {
      try {
        await generateTripsFromTimetables(p, { startDate: todayStr, days: 60 });
        lastEnsuredRollingDate = todayStr;
      } catch (err) {
        console.warn('[Timetables] Failed rolling trip auto-sync:', err);
      } finally {
        rollingSyncPromise = null;
      }
    })();
  }

  return rollingSyncPromise;
}

export async function generateTripsFromTimetables(
  p: Pool,
  options?: { startDate?: string; days?: number; timetableId?: string }
): Promise<{ generatedCount: number }> {
  const timetablesRes = options?.timetableId
    ? await p.query('SELECT * FROM timetables WHERE id = $1', [options.timetableId])
    : await p.query('SELECT * FROM timetables');
  const timetables = timetablesRes.rows;
  if (timetables.length === 0) return { generatedCount: 0 };

  const startStr = options?.startDate || getColomboTodayStr();
  const days = options?.days ?? 60;
  const startMs = parseUtcDateMs(startStr);
  const endDateStr = new Date(startMs + (days - 1) * 86400000).toISOString().split('T')[0];

  const [overridesRes, existingRoutesRes] = await Promise.all([
    p.query('SELECT * FROM timetable_overrides WHERE "date" >= $1 AND "date" <= $2', [startStr, endDateStr]),
    p.query('SELECT "id" FROM routes WHERE "departureDate" >= $1 AND "departureDate" <= $2', [startStr, endDateStr]),
  ]);

  const overrideMap = new Map<string, any>();
  for (const ov of overridesRes.rows) {
    overrideMap.set(`${ov.timetableId}::${ov.date}`, ov);
  }
  const existingRouteIds = new Set<string>(existingRoutesRes.rows.map((r: any) => r.id));

  const routes: any[] = [];
  const allSeats: any[] = [];
  const boardingPoints: any[] = [];

  for (let i = 0; i < days; i++) {
    const currentDate = new Date(startMs + i * 86400000);
    const dateStr = currentDate.toISOString().split('T')[0];

    for (const tt of timetables) {
      const pattern = typeof tt.pattern === 'string' ? JSON.parse(tt.pattern) : tt.pattern;
      if (!Array.isArray(pattern) || pattern.length === 0) continue;

      const ov = overrideMap.get(`${tt.id}::${dateStr}`);
      const turn = computeDayTurn(pattern, tt.anchorDate, dateStr, ov);
      const effectivePrice = turn.overridePrice ?? Number(tt.price);
      const effectiveBusType = turn.overrideBusType ?? tt.busType;

      if (turn.out) {
        const { route, boardingPoints: bps } = buildRouteEntryForDirection(
          tt, dateStr, 'OUT', turn.out, effectivePrice, effectiveBusType
        );
        if (!existingRouteIds.has(route.id)) {
          routes.push(route);
          boardingPoints.push(...bps);
        }
      }

      if (turn.in) {
        const { route, boardingPoints: bps } = buildRouteEntryForDirection(
          tt, dateStr, 'IN', turn.in, effectivePrice, effectiveBusType
        );
        if (!existingRouteIds.has(route.id)) {
          routes.push(route);
          boardingPoints.push(...bps);
        }
      }
    }
  }

  if (routes.length === 0) return { generatedCount: 0 };

  const client = await p.connect();
  try {
    await client.query('BEGIN');
    
    // Insert Routes
    for (const route of routes) {
      await client.query(`
        INSERT INTO routes (
          "id", "operatorId", "operatorName", "operatorRating", "busNumber", "busType",
          "origin", "destination", "departureDate", "departureTime", "arrivalTime", "duration", "priceStarting",
          "hasUpperDeck", "amenities", "gpsLat", "gpsLng", "gpsSpeedKmH", "gpsCurrentStop", "gpsNextStop", "gpsEtaMinutes"
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
        ON CONFLICT ("id") DO NOTHING
      `, [
        route.id, route.operatorId, route.operatorName, route.operatorRating, route.busNumber, route.busType,
        route.origin, route.destination, route.departureDate, route.departureTime, route.arrivalTime, route.duration, route.priceStarting,
        route.hasUpperDeck, route.amenities, route.gpsLat, route.gpsLng, route.gpsSpeedKmH, route.gpsCurrentStop,
        route.gpsNextStop, route.gpsEtaMinutes,
      ]);
    }

    // Build and Insert Seats
    for (const route of routes) {
      allSeats.push(...buildSeats(route.id, route.busType, route.hasUpperDeck === 1, route.priceStarting));
    }

    // Insert seats in batches of 500
    const chunkSize = 500;
    for (let i = 0; i < allSeats.length; i += chunkSize) {
      const chunk = allSeats.slice(i, i + chunkSize);
      const seatValues: any[] = [];
      const valueStrings: string[] = [];
      let paramIdx = 1;
      for (const s of chunk) {
        valueStrings.push(`($${paramIdx}, $${paramIdx+1}, $${paramIdx+2}, $${paramIdx+3}, $${paramIdx+4}, $${paramIdx+5}, $${paramIdx+6}, $${paramIdx+7}, $${paramIdx+8}, $${paramIdx+9})`);
        seatValues.push(s.id, s.routeId, s.number, s.deck, s.row, s.col, s.price, s.status, s.isSleeper, s.isFemaleOnly);
        paramIdx += 10;
      }
      await client.query(`
        INSERT INTO seats (
          "id", "routeId", "number", "deck", "row", "col", "price", "status", "isSleeper", "isFemaleOnly"
        ) VALUES ${valueStrings.join(', ')}
        ON CONFLICT ("id") DO NOTHING
      `, seatValues);
    }

    // Insert Boarding Points
    const bpChunkSize = 500;
    for (let i = 0; i < boardingPoints.length; i += bpChunkSize) {
      const chunk = boardingPoints.slice(i, i + bpChunkSize);
      const bpValues: any[] = [];
      const bpStrings: string[] = [];
      let bpIdx = 1;
      for (const bp of chunk) {
        bpStrings.push(`($${bpIdx}, $${bpIdx+1}, $${bpIdx+2}, $${bpIdx+3}, $${bpIdx+4}, $${bpIdx+5}, $${bpIdx+6}, $${bpIdx+7})`);
        bpValues.push(bp.id, bp.routeId, bp.type, bp.name, bp.time, bp.landmark, bp.lat, bp.lng);
        bpIdx += 8;
      }
      await client.query(`
        INSERT INTO boarding_points (
          "id", "routeId", "type", "name", "time", "landmark", "lat", "lng"
        ) VALUES ${bpStrings.join(', ')}
        ON CONFLICT ("id") DO NOTHING
      `, bpValues);
    }

    await client.query('COMMIT');
    return { generatedCount: routes.length };
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('Seeding error:', err);
    throw err;
  } finally {
    client.release();
  }
}

export async function syncRoutesForSingleDate(
  p: Pool,
  timetableId: string,
  dateStr: string
): Promise<{ bookedProtected: boolean; updatedDirections: string[] }> {
  const ttRes = await p.query('SELECT * FROM timetables WHERE id = $1', [timetableId]);
  if (ttRes.rows.length === 0) {
    return { bookedProtected: false, updatedDirections: [] };
  }
  const tt = ttRes.rows[0];
  const pattern = typeof tt.pattern === 'string' ? JSON.parse(tt.pattern) : tt.pattern;
  const ovRes = await p.query(
    'SELECT * FROM timetable_overrides WHERE "timetableId" = $1 AND "date" = $2',
    [timetableId, dateStr]
  );
  const ov = ovRes.rows[0] || null;
  const turn = computeDayTurn(pattern, tt.anchorDate, dateStr, ov);
  const effectivePrice = turn.overridePrice ?? Number(tt.price);
  const effectiveBusType = turn.overrideBusType ?? tt.busType;

  let bookedProtected = false;
  const updatedDirections: string[] = [];

  const client = await p.connect();
  try {
    await client.query('BEGIN');

    for (const dir of ['OUT', 'IN'] as const) {
      const targetTime = dir === 'OUT' ? turn.out : turn.in;
      const routeId = `route-${tt.busNumber}-${dir}-${dateStr}`;

      const [existingRouteRes, bookingRes] = await Promise.all([
        client.query('SELECT "id", "priceStarting", "busType" FROM routes WHERE "id" = $1', [routeId]),
        client.query('SELECT COUNT(*)::int AS cnt FROM bookings WHERE "routeId" = $1 AND "bookingStatus" != \'cancelled\'', [routeId]),
      ]);
      const exists = existingRouteRes.rows.length > 0;
      const hasBookings = (bookingRes.rows[0]?.cnt || 0) > 0;

      if (!targetTime) {
        if (exists) {
          if (hasBookings) {
            bookedProtected = true;
          } else {
            await client.query('DELETE FROM seats WHERE "routeId" = $1', [routeId]);
            await client.query('DELETE FROM boarding_points WHERE "routeId" = $1', [routeId]);
            await client.query('DELETE FROM routes WHERE "id" = $1', [routeId]);
            updatedDirections.push(`${dir}:removed`);
          }
        }
      } else {
        const { route, boardingPoints: bps } = buildRouteEntryForDirection(
          tt, dateStr, dir, targetTime, effectivePrice, effectiveBusType
        );
        if (exists) {
          await client.query(
            `UPDATE routes SET "departureTime" = $1, "arrivalTime" = $2, "priceStarting" = $3, "busType" = $4 WHERE "id" = $5`,
            [targetTime, route.arrivalTime, effectivePrice, effectiveBusType, routeId]
          );
          await client.query(
            `UPDATE boarding_points SET "time" = $1 WHERE "routeId" = $2 AND "type" = 'boarding'`,
            [targetTime, routeId]
          );
          await client.query(
            `UPDATE boarding_points SET "time" = $1 WHERE "routeId" = $2 AND "type" = 'drop'`,
            [route.arrivalTime, routeId]
          );
          if (!hasBookings) {
            await client.query(
              `UPDATE seats SET "price" = $1 WHERE "routeId" = $2 AND "status" = 'available'`,
              [effectivePrice, routeId]
            );
          }
          updatedDirections.push(`${dir}:updated`);
        } else {
          await client.query(`
            INSERT INTO routes (
              "id", "operatorId", "operatorName", "operatorRating", "busNumber", "busType",
              "origin", "destination", "departureDate", "departureTime", "arrivalTime", "duration", "priceStarting",
              "hasUpperDeck", "amenities", "gpsLat", "gpsLng", "gpsSpeedKmH", "gpsCurrentStop", "gpsNextStop", "gpsEtaMinutes"
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
          `, [
            route.id, route.operatorId, route.operatorName, route.operatorRating, route.busNumber, route.busType,
            route.origin, route.destination, route.departureDate, route.departureTime, route.arrivalTime, route.duration, route.priceStarting,
            route.hasUpperDeck, route.amenities, route.gpsLat, route.gpsLng, route.gpsSpeedKmH, route.gpsCurrentStop,
            route.gpsNextStop, route.gpsEtaMinutes,
          ]);

          const seats = buildSeats(route.id, route.busType, false, route.priceStarting);
          if (seats.length > 0) {
            const seatValues: any[] = [];
            const valueStrings: string[] = [];
            let paramIdx = 1;
            for (const s of seats) {
              valueStrings.push(`($${paramIdx}, $${paramIdx+1}, $${paramIdx+2}, $${paramIdx+3}, $${paramIdx+4}, $${paramIdx+5}, $${paramIdx+6}, $${paramIdx+7}, $${paramIdx+8}, $${paramIdx+9})`);
              seatValues.push(s.id, s.routeId, s.number, s.deck, s.row, s.col, s.price, s.status, s.isSleeper, s.isFemaleOnly);
              paramIdx += 10;
            }
            await client.query(`
              INSERT INTO seats (
                "id", "routeId", "number", "deck", "row", "col", "price", "status", "isSleeper", "isFemaleOnly"
              ) VALUES ${valueStrings.join(', ')}
            `, seatValues);
          }

          for (const bp of bps) {
            await client.query(`
              INSERT INTO boarding_points ("id", "routeId", "type", "name", "time", "landmark", "lat", "lng")
              VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            `, [bp.id, bp.routeId, bp.type, bp.name, bp.time, bp.landmark, bp.lat, bp.lng]);
          }
          updatedDirections.push(`${dir}:created`);
        }
      }
    }

    await client.query('COMMIT');
    return { bookedProtected, updatedDirections };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function seedUsers(p: Pool): Promise<void> {
  const countRes = await p.query('SELECT COUNT(*) as c FROM users');
  const count = parseInt(countRes.rows[0].c, 10);
  if (count > 0) return;

  console.log('🌱 Seeding initial demo passenger account...');

  const initialUsers = [
    {
      id: 'usr-passenger-1',
      name: 'Kushan Perera',
      email: 'kushan@example.com',
      password: hashPassword('Passenger@123'),
      role: 'passenger',
      phone: '+94711433520',
      permissions: '[]',
      createdAt: new Date().toISOString(),
    },
  ];

  for (const u of initialUsers) {
    await p.query(`
      INSERT INTO users ("id", "name", "email", "password", "role", "phone", "permissions", "createdAt")
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT ("email") DO NOTHING
    `, [u.id, u.name, u.email.toLowerCase(), u.password, u.role, u.phone, u.permissions, u.createdAt]);
  }
  console.log('✅ Initial demo users seeded successfully.');
}

export async function seedReviews(p: Pool): Promise<void> {
  const countRes = await p.query('SELECT COUNT(*) as c FROM reviews');
  const count = parseInt(countRes.rows[0].c, 10);
  if (count > 0) return;

  console.log('⭐ Seeding initial verified passenger reviews...');
  const initialReviews = [
    {
      id: 'rev-1',
      passengerName: 'Nimal Jayasuriya',
      routeId: 'route-ND-2903-OUT',
      busNumber: 'ND-2903',
      rating: 5,
      comment: 'Super luxury experience! Monaragala idan Colombo walata time ekata aawa. Seats godak comfortable, bus eka clean eke thibba. Highly recommended!',
      tags: JSON.stringify(['On Time ⏰', 'Clean & Hygienic 🧹', 'Comfortable Seats 💺']),
      pnr: 'DW-782194',
    },
    {
      id: 'rev-2',
      passengerName: 'Chathurika Madushani',
      routeId: 'route-ND-3223-IN',
      busNumber: 'ND-3223',
      rating: 5,
      comment: 'Girl kenek widihata travel karanna safe ma bus ekak. Driver and crew godak polite. Online booking eka and QR code scan eka godak lesi una.',
      tags: JSON.stringify(['Safe & Secure 🛡️', 'Polite Staff 😊', 'Smooth Booking 📱']),
      pnr: 'DW-654921',
    },
    {
      id: 'rev-3',
      passengerName: 'Dhanushka Bandara',
      routeId: 'route-ND-2903-OUT',
      busNumber: 'ND-2903',
      rating: 5,
      comment: 'Night ride eka superb. AC temperature eka hariyatama manage karala thibba. Smooth driving, kisima dhawillak na. Dewmina Super Line is the best on Route 98.',
      tags: JSON.stringify(['Smooth AC ❄️', 'Careful Driving 🚌', 'On Time ⏰']),
      pnr: 'DW-918234',
    },
    {
      id: 'rev-4',
      passengerName: 'Kavindu Senarath',
      routeId: 'route-ND-3223-OUT',
      busNumber: 'ND-3223',
      rating: 4,
      comment: 'Godak hodai service eka. Website eken seat eka select karala book karapu nisa standing nathiwa hodata yanna puluwan una. Next trip ekath mekenma thamai.',
      tags: JSON.stringify(['Seat Choice 💺', 'Quick E-Ticket ⚡']),
      pnr: 'DW-338192',
    },
  ];

  for (const r of initialReviews) {
    await p.query(`
      INSERT INTO reviews ("id", "passengerName", "routeId", "busNumber", "rating", "comment", "tags", "pnr", "status")
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'approved')
      ON CONFLICT ("id") DO NOTHING
    `, [r.id, r.passengerName, r.routeId, r.busNumber, r.rating, r.comment, r.tags, r.pnr]);
  }
  console.log('✅ Initial verified reviews seeded successfully.');
}
