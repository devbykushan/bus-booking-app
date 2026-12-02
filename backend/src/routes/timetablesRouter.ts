import { Router, Request, Response } from 'express';
import {
  getPool,
  generateTripsFromTimetables,
  getColomboTodayStr,
  computeDayTurn,
  syncRoutesForSingleDate,
} from '../db/database';

const router = Router();

function getUserIdFromToken(authHeader?: string): string | null {
  if (!authHeader) return null;
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  if (token.startsWith('token-')) {
    const raw = token.slice(6);
    const lastDash = raw.lastIndexOf('-');
    if (lastDash > 0) return raw.slice(0, lastDash);
    return raw;
  }
  return token;
}

async function verifySuperAdminCaller(req: Request): Promise<{ ok: boolean; caller?: any; status?: number; error?: string }> {
  const userId = getUserIdFromToken(req.headers.authorization);
  if (!userId) {
    return { ok: false, status: 401, error: 'Unauthorized. Super Admin authentication token required.' };
  }
  const p = getPool();
  const res = await p.query('SELECT "id", "name", "email", "role" FROM users WHERE "id" = $1', [userId]);
  if (res.rows.length === 0 || res.rows[0].role !== 'super_admin') {
    return { ok: false, status: 403, error: 'Access denied. Only Super Administrator can access yearly timetable management.' };
  }
  return { ok: true, caller: res.rows[0] };
}

// GET all timetables
router.get('/', async (req, res) => {
  try {
    const p = getPool();
    const result = await p.query('SELECT * FROM timetables ORDER BY "busNumber"');
    const parsedRows = result.rows.map(row => ({
      ...row,
      pattern: typeof row.pattern === 'string' ? JSON.parse(row.pattern) : row.pattern
    }));
    res.json(parsedRows);
  } catch (error: any) {
    console.error('Error fetching timetables:', error);
    res.status(500).json({ error: 'Failed to fetch timetables.' });
  }
});

// GET full-year timetable view for a specific bus & year (Super Admin only)
router.get('/:id/year/:year', async (req: Request, res: Response) => {
  try {
    const auth = await verifySuperAdminCaller(req);
    if (!auth.ok) {
      return res.status(auth.status || 403).json({ error: auth.error });
    }

    const { id, year: yearParam } = req.params;
    const year = parseInt(yearParam, 10);
    if (isNaN(year) || year < 2024 || year > 2035) {
      return res.status(400).json({ error: 'Please select a valid year between 2024 and 2035.' });
    }

    const p = getPool();
    const ttRes = await p.query('SELECT * FROM timetables WHERE id = $1', [id]);
    if (ttRes.rows.length === 0) {
      return res.status(404).json({ error: 'Timetable not found.' });
    }

    const tt = ttRes.rows[0];
    const pattern = typeof tt.pattern === 'string' ? JSON.parse(tt.pattern) : tt.pattern;

    const yearStart = `${year}-01-01`;
    const yearEnd = `${year}-12-31`;

    const [overridesRes, routesRes, bookingsRes] = await Promise.all([
      p.query(
        'SELECT * FROM timetable_overrides WHERE "timetableId" = $1 AND "date" >= $2 AND "date" <= $3',
        [id, yearStart, yearEnd]
      ),
      p.query(
        'SELECT "id", "departureDate", "departureTime", "priceStarting", "busType" FROM routes WHERE "busNumber" = $1 AND "departureDate" >= $2 AND "departureDate" <= $3',
        [tt.busNumber, yearStart, yearEnd]
      ),
      p.query(
        `SELECT "routeId", "departureDate", "seatIds"
         FROM bookings
         WHERE "busNumber" = $1 AND "departureDate" >= $2 AND "departureDate" <= $3 AND "bookingStatus" != 'cancelled'`,
        [tt.busNumber, yearStart, yearEnd]
      ),
    ]);

    const overrideMap = new Map<string, any>();
    for (const ov of overridesRes.rows) {
      overrideMap.set(ov.date, ov);
    }

    const liveRouteMap = new Map<string, any>();
    for (const r of routesRes.rows) {
      liveRouteMap.set(r.id, r);
    }

    const bookedSeatsByRoute = new Map<string, number>();
    for (const b of bookingsRes.rows) {
      const seatArr = typeof b.seatIds === 'string' ? JSON.parse(b.seatIds || '[]') : (b.seatIds || []);
      bookedSeatsByRoute.set(b.routeId, (bookedSeatsByRoute.get(b.routeId) || 0) + seatArr.length);
    }

    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const totalDaysInYear = isLeap ? 366 : 365;
    const startUtc = Date.UTC(year, 0, 1);

    const days: any[] = [];
    let operatingDays = 0;
    let fullTurnDays = 0;
    let singleTurnDays = 0;
    let offDays = 0;
    let overriddenDays = 0;
    let totalOutTrips = 0;
    let totalInTrips = 0;
    let bookedTripsCount = 0;

    for (let i = 0; i < totalDaysInYear; i++) {
      const d = new Date(startUtc + i * 86400000);
      const dateStr = d.toISOString().split('T')[0];
      const ov = overrideMap.get(dateStr);
      const turn = computeDayTurn(pattern, tt.anchorDate, dateStr, ov);

      const outRouteId = `route-${tt.busNumber}-OUT-${dateStr}`;
      const inRouteId = `route-${tt.busNumber}-IN-${dateStr}`;
      const bookedOutSeats = bookedSeatsByRoute.get(outRouteId) || 0;
      const bookedInSeats = bookedSeatsByRoute.get(inRouteId) || 0;
      const hasBookings = bookedOutSeats > 0 || bookedInSeats > 0;

      if (turn.out && turn.in) fullTurnDays++;
      else if (turn.out || turn.in) singleTurnDays++;
      else offDays++;

      if (turn.out || turn.in) operatingDays++;
      if (turn.out) totalOutTrips++;
      if (turn.in) totalInTrips++;
      if (turn.isOverridden) overriddenDays++;
      if (hasBookings) bookedTripsCount++;

      days.push({
        date: dateStr,
        month: d.getUTCMonth() + 1,
        dayOfMonth: d.getUTCDate(),
        dayOfWeek: d.getUTCDay(),
        cycleDay: turn.cycleDay,
        out: turn.out,
        in: turn.in,
        masterOut: turn.masterOut,
        masterIn: turn.masterIn,
        isOverridden: turn.isOverridden,
        isOff: turn.isOff,
        price: turn.overridePrice ?? Number(tt.price),
        busType: turn.overrideBusType ?? tt.busType,
        note: turn.note,
        updatedBy: turn.updatedBy,
        updatedAt: turn.updatedAt,
        bookedOutSeats,
        bookedInSeats,
        hasBookings,
        hasLiveOut: liveRouteMap.has(outRouteId),
        hasLiveIn: liveRouteMap.has(inRouteId),
      });
    }

    return res.json({
      success: true,
      timetable: { ...tt, pattern },
      year,
      stats: {
        totalDays: totalDaysInYear,
        operatingDays,
        fullTurnDays,
        singleTurnDays,
        offDays,
        overriddenDays,
        totalOutTrips,
        totalInTrips,
        bookedTripsCount,
      },
      days,
    });
  } catch (error: any) {
    console.error('Error fetching yearly timetable:', error);
    return res.status(500).json({ error: 'Failed to load yearly timetable.' });
  }
});

// PUT single-day override for a bus timetable (Super Admin only)
router.put('/:id/override', async (req: Request, res: Response) => {
  try {
    const auth = await verifySuperAdminCaller(req);
    if (!auth.ok) {
      return res.status(auth.status || 403).json({ error: auth.error });
    }

    const { id } = req.params;
    const { date, outTime, inTime, isOff, price, busType, note } = req.body || {};

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
      return res.status(400).json({ error: 'Valid date (YYYY-MM-DD) is required.' });
    }

    const p = getPool();
    const ttRes = await p.query('SELECT * FROM timetables WHERE id = $1', [id]);
    if (ttRes.rows.length === 0) {
      return res.status(404).json({ error: 'Timetable not found.' });
    }
    const tt = ttRes.rows[0];

    const overrideId = `ov-${id}-${date}`;
    const cleanOut = isOff ? null : (outTime && String(outTime).trim() ? String(outTime).trim() : null);
    const cleanIn = isOff ? null : (inTime && String(inTime).trim() ? String(inTime).trim() : null);
    const cleanPrice = price !== undefined && price !== null && price !== '' ? Number(price) : null;
    const cleanBusType = busType && String(busType).trim() ? String(busType).trim() : null;
    const cleanNote = note ? String(note).trim() : null;
    const updatedAt = new Date().toISOString();
    const updatedBy = auth.caller?.name || auth.caller?.email || 'Super Admin';

    await p.query(
      `INSERT INTO timetable_overrides (
        "id", "timetableId", "busNumber", "date", "outTime", "inTime", "isOff", "price", "busType", "note", "updatedBy", "updatedAt"
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      ON CONFLICT ("timetableId", "date") DO UPDATE SET
        "outTime" = EXCLUDED."outTime",
        "inTime" = EXCLUDED."inTime",
        "isOff" = EXCLUDED."isOff",
        "price" = EXCLUDED."price",
        "busType" = EXCLUDED."busType",
        "note" = EXCLUDED."note",
        "updatedBy" = EXCLUDED."updatedBy",
        "updatedAt" = EXCLUDED."updatedAt"`,
      [
        overrideId,
        id,
        tt.busNumber,
        date,
        cleanOut,
        cleanIn,
        Boolean(isOff) || (!cleanOut && !cleanIn),
        cleanPrice,
        cleanBusType,
        cleanNote,
        updatedBy,
        updatedAt,
      ]
    );

    const syncResult = await syncRoutesForSingleDate(p, id, date);

    return res.json({
      success: true,
      message: syncResult.bookedProtected
        ? 'Override saved. Note: Trips with active bookings were preserved.'
        : `Schedule updated for ${date} and synced to live bookings.`,
      syncResult,
    });
  } catch (error: any) {
    console.error('Error saving timetable override:', error);
    return res.status(500).json({ error: 'Failed to save day override.' });
  }
});

// DELETE single-day override (revert date back to 21-day master pattern — Super Admin only)
router.delete('/:id/override/:date', async (req: Request, res: Response) => {
  try {
    const auth = await verifySuperAdminCaller(req);
    if (!auth.ok) {
      return res.status(auth.status || 403).json({ error: auth.error });
    }

    const { id, date } = req.params;
    const p = getPool();
    await p.query('DELETE FROM timetable_overrides WHERE "timetableId" = $1 AND "date" = $2', [id, date]);
    const syncResult = await syncRoutesForSingleDate(p, id, date);

    return res.json({
      success: true,
      message: `Reverted ${date} to the 21-day master pattern.`,
      syncResult,
    });
  } catch (error: any) {
    console.error('Error deleting timetable override:', error);
    return res.status(500).json({ error: 'Failed to revert day override.' });
  }
});

// POST new timetable
router.post('/', async (req, res) => {
  const { busNumber, operatorId, operatorName, busType, price, anchorDate, pattern } = req.body;
  if (!busNumber || !pattern) {
    return res.status(400).json({ error: 'busNumber and pattern are required.' });
  }

  try {
    const p = getPool();
    const id = `tt-${Date.now()}`;
    await p.query(`
      INSERT INTO timetables ("id", "busNumber", "operatorId", "operatorName", "busType", "price", "anchorDate", "pattern")
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `, [id, busNumber, operatorId || 'op-default', operatorName || 'Dewmina Super Line', busType || 'Normal Service (58 Seats 3*2)', Number(price) || 1157, anchorDate || new Date().toISOString(), JSON.stringify(pattern)]);
    
    const result = await p.query('SELECT * FROM timetables WHERE id = $1', [id]);
    const saved = result.rows[0];
    saved.pattern = typeof saved.pattern === 'string' ? JSON.parse(saved.pattern) : saved.pattern;
    res.status(201).json(saved);
  } catch (error: any) {
    console.error('Error creating timetable:', error);
    res.status(500).json({ error: 'Failed to create timetable.' });
  }
});

// PUT update master timetable (Super Admin only) & refresh unbooked future routes
router.put('/:id', async (req: Request, res: Response) => {
  const auth = await verifySuperAdminCaller(req);
  if (!auth.ok) {
    return res.status(auth.status || 403).json({ error: auth.error });
  }

  const { id } = req.params;
  const { busNumber, operatorId, operatorName, busType, price, anchorDate, pattern } = req.body;
  
  try {
    const p = getPool();
    const existingRes = await p.query('SELECT * FROM timetables WHERE id = $1', [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Timetable not found.' });
    }
    const current = existingRes.rows[0];

    const nextBusNumber = busNumber || current.busNumber;
    const nextOperatorId = operatorId || current.operatorId;
    const nextOperatorName = operatorName || current.operatorName;
    const nextBusType = busType || current.busType;
    const nextPrice = price !== undefined ? Number(price) : Number(current.price);
    const nextAnchorDate = anchorDate || current.anchorDate;
    const nextPatternStr = pattern ? JSON.stringify(pattern) : current.pattern;

    await p.query(`
      UPDATE timetables 
      SET "busNumber" = $1, "operatorId" = $2, "operatorName" = $3, "busType" = $4, "price" = $5, "anchorDate" = $6, "pattern" = $7
      WHERE id = $8
    `, [nextBusNumber, nextOperatorId, nextOperatorName, nextBusType, nextPrice, nextAnchorDate, nextPatternStr, id]);

    const todayStr = getColomboTodayStr();
    // Clean up unbooked future routes for this bus so updated rotation applies immediately
    await p.query(`
      DELETE FROM routes
      WHERE "busNumber" = $1
        AND "departureDate" >= $2
        AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b."routeId" = routes."id")
    `, [nextBusNumber, todayStr]);

    await generateTripsFromTimetables(p, { startDate: todayStr, days: 60, timetableId: id });
    
    const result = await p.query('SELECT * FROM timetables WHERE id = $1', [id]);
    const updated = result.rows[0];
    updated.pattern = typeof updated.pattern === 'string' ? JSON.parse(updated.pattern) : updated.pattern;
    res.json(updated);
  } catch (error: any) {
    console.error('Error updating timetable:', error);
    res.status(500).json({ error: 'Failed to update timetable.' });
  }
});

// DELETE timetable
router.delete('/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const p = getPool();
    await p.query('DELETE FROM timetables WHERE id = $1', [id]);
    res.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting timetable:', error);
    res.status(500).json({ error: 'Failed to delete timetable.' });
  }
});

// POST generate trips (rolling 60 days from today in Sri Lanka)
router.post('/generate', async (req, res) => {
  try {
    const p = getPool();
    const todayStr = getColomboTodayStr();
    
    console.log(`🔄 Cleaning up unbooked routes from ${todayStr} onwards to regenerate rolling timetable calendar...`);
    await p.query(`
      DELETE FROM seats 
      WHERE "routeId" IN (
        SELECT "id" FROM routes 
        WHERE "departureDate" >= $1 
        AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b."routeId" = routes."id")
      )
    `, [todayStr]);
    
    await p.query(`
      DELETE FROM boarding_points 
      WHERE "routeId" IN (
        SELECT "id" FROM routes 
        WHERE "departureDate" >= $1 
        AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b."routeId" = routes."id")
      )
    `, [todayStr]);
    
    await p.query(`
      DELETE FROM routes 
      WHERE "departureDate" >= $1 
      AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b."routeId" = routes."id")
    `, [todayStr]);

    const result = await generateTripsFromTimetables(p, { startDate: todayStr, days: 60 });
    
    res.json({
      success: true,
      generatedCount: result.generatedCount,
      message: `Trips successfully synchronized for the next 60 days starting ${todayStr} (${result.generatedCount} trips active).`,
    });
  } catch (error: any) {
    console.error('Error generating trips:', error);
    res.status(500).json({ error: 'Failed to generate trips.' });
  }
});

export default router;
