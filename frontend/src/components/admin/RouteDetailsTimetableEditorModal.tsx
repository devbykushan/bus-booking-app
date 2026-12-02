import React, { useState } from 'react';
import { useBookingStore } from '../../store/bookingStore';
import { routesApi } from '../../services/api';
import type { BusRoute, BoardingPoint } from '../../types/booking';
import { 
  X, Info, Clock, Save, Plus, Trash2, 
  CheckCircle, ShieldCheck, Star, 
  Navigation, AlertCircle, RefreshCw,
  Eye, Edit3, Zap
} from 'lucide-react';

interface RouteDetailsTimetableEditorModalProps {
  route: BusRoute;
  onClose: () => void;
  onSuccess?: () => void;
}

const PRESET_AMENITIES = [
  'AC',
  'Wi-Fi',
  'Charging Ports',
  'Live GPS Tracking',
  'Reclining Seats',
  'Water Bottle',
  'Blanket',
  'Music / Audio',
  'LED TV Screen',
  'Reading Lamp',
  'Emergency First-Aid',
];

export interface BusClassPreset {
  id: string;
  label: string;
  shortName: string;
  seatsCount: number;
  layoutDescription: string;
  defaultPrice: number;
  defaultDuration: string;
  defaultAmenities: string[];
  description: string;
  badge: string;
  badgeColor: string;
  icon: string;
}

export const BUS_CLASS_PRESETS: Record<string, BusClassPreset> = {
  'Super Luxury': {
    id: 'Super Luxury',
    label: '✨ Super Luxury Express',
    shortName: 'Super Luxury Express',
    seatsCount: 49,
    layoutDescription: '49 Seats (2×2 AC Pushback Layout)',
    defaultPrice: 2670,
    defaultDuration: '5h 30m',
    defaultAmenities: [
      'AC',
      'Wi-Fi',
      'Charging Ports',
      'Live GPS Tracking',
      'Reclining Seats',
      'Water Bottle',
      'Blanket',
      'LED TV Screen',
    ],
    description: 'High-speed Expressway coach with 49 comfortable 2×2 pushback seats, air conditioning & VIP passenger amenities.',
    badge: 'Expressway Direct (E01)',
    badgeColor: 'bg-amber-50 text-amber-800 border-amber-300',
    icon: '✨',
  },
  'Normal Service': {
    id: 'Normal Service',
    label: '🇱🇰 Normal Service (Route 98)',
    shortName: 'Normal Service (Route 98)',
    seatsCount: 58,
    layoutDescription: '58 Seats (3×2 Standard Leyland Layout)',
    defaultPrice: 1157,
    defaultDuration: '7h 30m',
    defaultAmenities: [
      'Live GPS Tracking',
      'Music / Audio',
      'Emergency First-Aid',
      'Reading Lamp',
    ],
    description: 'Classic Route 98 A4 highway intercity service with 58 seats in a 3×2 arrangement at standard fare.',
    badge: 'A4 Highway (Route 98)',
    badgeColor: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    icon: '🇱🇰',
  },
  'Super Luxury (49 Seats 2*2)': {
    id: 'Super Luxury',
    label: '✨ Super Luxury Express',
    shortName: 'Super Luxury Express',
    seatsCount: 49,
    layoutDescription: '49 Seats (2×2 AC Pushback Layout)',
    defaultPrice: 2670,
    defaultDuration: '5h 30m',
    defaultAmenities: [
      'AC',
      'Wi-Fi',
      'Charging Ports',
      'Live GPS Tracking',
      'Reclining Seats',
      'Water Bottle',
      'Blanket',
      'LED TV Screen',
    ],
    description: 'High-speed Expressway coach with 49 comfortable 2×2 pushback seats, air conditioning & VIP passenger amenities.',
    badge: 'Expressway Direct (E01)',
    badgeColor: 'bg-amber-50 text-amber-800 border-amber-300',
    icon: '✨',
  },
  'Normal Service (58 Seats 3*2)': {
    id: 'Normal Service',
    label: '🇱🇰 Normal Service (Route 98)',
    shortName: 'Normal Service (Route 98)',
    seatsCount: 58,
    layoutDescription: '58 Seats (3×2 Standard Leyland Layout)',
    defaultPrice: 1157,
    defaultDuration: '7h 30m',
    defaultAmenities: [
      'Live GPS Tracking',
      'Music / Audio',
      'Emergency First-Aid',
      'Reading Lamp',
    ],
    description: 'Classic Route 98 A4 highway intercity service with 58 seats in a 3×2 arrangement at standard fare.',
    badge: 'A4 Highway (Route 98)',
    badgeColor: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    icon: '🇱🇰',
  },
  'Normal Service (54 Seats 3*2)': {
    id: 'Normal Service',
    label: '🇱🇰 Normal Service (Route 98)',
    shortName: 'Normal Service (Route 98)',
    seatsCount: 58,
    layoutDescription: '58 Seats (3×2 Standard Leyland Layout)',
    defaultPrice: 1157,
    defaultDuration: '7h 30m',
    defaultAmenities: [
      'Live GPS Tracking',
      'Music / Audio',
      'Emergency First-Aid',
      'Reading Lamp',
    ],
    description: 'Classic Route 98 A4 highway intercity service with 58 seats in a 3×2 arrangement at standard fare.',
    badge: 'A4 Highway (Route 98)',
    badgeColor: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    icon: '🇱🇰',
  },
};

const BUS_CLASSES = [
  { id: 'Super Luxury', label: '✨ Super Luxury Express' },
  { id: 'Normal Service', label: '🇱🇰 Normal Service (Route 98)' },
];

export const RouteDetailsTimetableEditorModal: React.FC<RouteDetailsTimetableEditorModalProps> = ({
  route,
  onClose,
  onSuccess,
}) => {
  const { loadRoutes } = useBookingStore();

  const [activeTab, setActiveTab] = useState<'details' | 'timetable' | 'preview'>('details');

  // ─── Details State ───
  const [operatorName, setOperatorName] = useState(route.operatorName || 'Dewmina Super Line');
  const [operatorRating, setOperatorRating] = useState<number>(route.operatorRating || 4.9);
  const [busNumber, setBusNumber] = useState(route.busNumber || '');
  const [busType, setBusType] = useState<string>(route.busType || 'Super Luxury');
  const [origin, setOrigin] = useState(route.origin || '');
  const [destination, setDestination] = useState(route.destination || '');
  const [priceStarting, setPriceStarting] = useState<number | string>(route.priceStarting || 2670);
  const [capacity, setCapacity] = useState<number | string>(route.totalSeatsCount || route.seats?.length || 49);
  const [amenities, setAmenities] = useState<string[]>(
    route.amenities && route.amenities.length > 0
      ? route.amenities
      : ['AC', 'Wi-Fi', 'Charging Ports', 'Live GPS Tracking', 'Reclining Seats']
  );
  const [customAmenityInput, setCustomAmenityInput] = useState('');
  const [classUpdateNotice, setClassUpdateNotice] = useState<string | null>(null);

  // ─── Timetable State ───
  const [departureTime, setDepartureTime] = useState(route.departureTime || '06:30 AM');
  const [arrivalTime, setArrivalTime] = useState(route.arrivalTime || '12:30 PM');
  const [duration, setDuration] = useState(route.duration || '6h 00m');

  const [boardingPoints, setBoardingPoints] = useState<BoardingPoint[]>(
    route.boardingPoints && route.boardingPoints.length > 0
      ? route.boardingPoints.map((bp) => ({ ...bp }))
      : [
          { id: `bp-1`, name: `${route.origin} Main Terminal`, time: route.departureTime || '06:30 AM', landmark: 'Main Platform 1', lat: 6.8722, lng: 81.3507 },
          { id: `bp-2`, name: 'Wellawaya Junction', time: '07:15 AM', landmark: 'Clock Tower Interchange', lat: 6.7410, lng: 81.1020 },
        ]
  );

  const [dropPoints, setDropPoints] = useState<BoardingPoint[]>(
    route.dropPoints && route.dropPoints.length > 0
      ? route.dropPoints.map((dp) => ({ ...dp }))
      : [
          { id: `dp-1`, name: 'Kottawa Highway Exit', time: '12:00 PM', landmark: 'Makumbura Multimodal Hub', lat: 6.8416, lng: 79.9974 },
          { id: `dp-2`, name: `${route.destination} Fort Station`, time: route.arrivalTime || '12:30 PM', landmark: 'Main Passenger Drop Bay', lat: 6.9344, lng: 79.8510 },
        ]
  );

  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Sri Lanka Bus License Plate format validation helper
  const isValidBusRegNumber = (val: string): boolean => {
    const trimmed = val.trim();
    if (trimmed.length < 4) return false;
    const digitsMatch = trimmed.match(/\d+/g);
    if (!digitsMatch) return false;
    const lastDigits = digitsMatch[digitsMatch.length - 1];
    if (lastDigits && lastDigits.length > 4) return false;
    return true;
  };

  // Time format helper (12-hour or 24-hour, supporting both : and .)
  const isValidTimeFormat = (val: string): boolean => {
    const trimmed = val.trim();
    if (!trimmed) return false;
    const TwelveHourRegex = /^(0?[1-9]|1[0-2])[:.][0-5][0-9]\s*(AM|PM)$/i;
    const TwentyFourHourRegex = /^([0-1]?[0-9]|2[0-3])[:.][0-5][0-9]$/;
    return TwelveHourRegex.test(trimmed) || TwentyFourHourRegex.test(trimmed);
  };

  // Journey Duration format helper (e.g. 5h 30m, 6h, 45m, 5.5h)
  const isValidDurationFormat = (val: string): boolean => {
    const trimmed = val.trim();
    if (!trimmed) return false;
    const durationPattern = /^(\d+(\.\d+)?\s*(h|hr|hrs|hours?))?\s*(\d+\s*(m|min|mins|minutes?))?$/i;
    return durationPattern.test(trimmed) && /\d/.test(trimmed);
  };

  // Bus Class Preset Auto-Update Handler
  const applyClassDefaults = (type: string, silent: boolean = false) => {
    const preset = BUS_CLASS_PRESETS[type];
    if (preset) {
      setBusType(type);
      setPriceStarting(preset.defaultPrice);
      setCapacity(preset.seatsCount);
      setAmenities([...preset.defaultAmenities]);
      setDuration(preset.defaultDuration);
      if (!silent) {
        setClassUpdateNotice(
          `Auto-configured ${preset.shortName}: LKR ${preset.defaultPrice.toLocaleString()} base fare, ${preset.seatsCount} seats (${preset.layoutDescription}) & ${preset.defaultAmenities.length} default amenities.`
        );
        setTimeout(() => setClassUpdateNotice(null), 6000);
      }
    } else {
      setBusType(type);
    }
  };

  const handleBusTypeChange = (newType: string) => {
    applyClassDefaults(newType);
  };

  // Amenities handlers
  const toggleAmenity = (item: string) => {
    if (amenities.includes(item)) {
      setAmenities(amenities.filter((a) => a !== item));
    } else {
      setAmenities([...amenities, item]);
    }
  };

  const handleAddCustomAmenity = () => {
    const trimmed = customAmenityInput.trim();
    if (trimmed && !amenities.includes(trimmed)) {
      setAmenities([...amenities, trimmed]);
      setCustomAmenityInput('');
    }
  };

  // Boarding Point Handlers
  const handleAddBoardingPoint = () => {
    const newBp: BoardingPoint = {
      id: `bp-${Date.now()}`,
      name: 'New Pickup Stop',
      time: departureTime,
      landmark: 'Main Junction Gate',
      lat: 6.8722,
      lng: 81.3507,
    };
    setBoardingPoints([...boardingPoints, newBp]);
  };

  const handleUpdateBoardingPoint = (index: number, field: keyof BoardingPoint, value: any) => {
    const updated = [...boardingPoints];
    updated[index] = { ...updated[index], [field]: value };
    setBoardingPoints(updated);
  };

  const handleRemoveBoardingPoint = (index: number) => {
    if (boardingPoints.length <= 1) {
      alert('At least one boarding stop is required.');
      return;
    }
    setBoardingPoints(boardingPoints.filter((_, i) => i !== index));
  };

  // Drop Point Handlers
  const handleAddDropPoint = () => {
    const newDp: BoardingPoint = {
      id: `dp-${Date.now()}`,
      name: 'New Drop-off Stop',
      time: arrivalTime,
      landmark: 'Main Drop Bay',
      lat: 6.9344,
      lng: 79.8510,
    };
    setDropPoints([...dropPoints, newDp]);
  };

  const handleUpdateDropPoint = (index: number, field: keyof BoardingPoint, value: any) => {
    const updated = [...dropPoints];
    updated[index] = { ...updated[index], [field]: value };
    setDropPoints(updated);
  };

  const handleRemoveDropPoint = (index: number) => {
    if (dropPoints.length <= 1) {
      alert('At least one dropping stop is required.');
      return;
    }
    setDropPoints(dropPoints.filter((_, i) => i !== index));
  };

  // Save handler
  const handleSave = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);

    // Basic Validations
    if (!operatorName.trim()) {
      setErrorMessage('Operator name cannot be empty.');
      return;
    }
    if (!busNumber.trim()) {
      setErrorMessage('Bus registration number is required (e.g., ND-8899).');
      return;
    }
    if (!isValidBusRegNumber(busNumber)) {
      setErrorMessage('Invalid bus registration number format. Max 4 digits allowed (e.g., ND-8899).');
      return;
    }
    if (!origin.trim() || !destination.trim()) {
      setErrorMessage('Origin and destination cities are required.');
      return;
    }
    if (origin.trim().toLowerCase() === destination.trim().toLowerCase()) {
      setErrorMessage('Origin and destination cannot be identical.');
      return;
    }
    if (!departureTime.trim()) {
      setErrorMessage('Departure time is required.');
      return;
    }
    if (!isValidTimeFormat(departureTime)) {
      setErrorMessage('Invalid departure time format. Use format like 10:00 AM or 14:30.');
      return;
    }
    if (!arrivalTime.trim()) {
      setErrorMessage('Arrival time is required.');
      return;
    }
    if (!isValidTimeFormat(arrivalTime)) {
      setErrorMessage('Invalid arrival time format. Use format like 03:30 PM or 17:45.');
      return;
    }
    if (departureTime.trim().toLowerCase() === arrivalTime.trim().toLowerCase()) {
      setErrorMessage('Arrival time cannot be identical to departure time.');
      return;
    }
    if (!duration.trim()) {
      setErrorMessage('Journey duration is required.');
      return;
    }
    if (!isValidDurationFormat(duration)) {
      setErrorMessage('Invalid journey duration format. Use format like 5h 30m, 6h, or 45m.');
      return;
    }
    const numPrice = Number(priceStarting);
    if (isNaN(numPrice) || numPrice < 500) {
      setErrorMessage('Starting fare must be at least LKR 500.');
      return;
    }
    const numCap = Number(capacity);
    if (capacity === '' || isNaN(numCap) || numCap < 10 || numCap > 100 || !Number.isInteger(numCap)) {
      setErrorMessage('Bus capacity (seats) must be a whole number between 10 and 100.');
      return;
    }
    if (boardingPoints.length === 0) {
      setErrorMessage('At least one boarding stop is required.');
      return;
    }
    if (dropPoints.length === 0) {
      setErrorMessage('At least one drop-off stop is required.');
      return;
    }

    setIsSaving(true);
    try {
      await routesApi.update(route.id, {
        operatorName: operatorName.trim(),
        operatorRating: Number(operatorRating) || 4.9,
        busNumber: busNumber.trim(),
        busType: busType.trim(),
        origin: origin.trim(),
        destination: destination.trim(),
        departureTime: departureTime.trim(),
        arrivalTime: arrivalTime.trim(),
        duration: duration.trim(),
        priceStarting: numPrice,
        totalSeatsCount: numCap,
        availableSeatsCount: numCap,
        hasUpperDeck: busType.includes('Double') || busType.includes('Sleeper'),
        amenities,
        boardingPoints,
        dropPoints,
      });

      await loadRoutes();
      setSuccessMessage('Bus Route Details & Timetable updated successfully!');
      setTimeout(() => {
        if (onSuccess) onSuccess();
        onClose();
      }, 1200);
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to update route. Please check backend connection.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in-up">
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-4xl w-full border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden max-h-[90vh] my-auto animate-pop-in">
        
        {/* Header */}
        <div className="p-5 sm:p-6 bg-gradient-to-r from-slate-900 via-indigo-950 to-blue-950 text-white flex items-center justify-between relative overflow-hidden flex-shrink-0">
          <div className="relative z-10">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30 text-xs font-bold flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-blue-400" /> Admin Command Center
              </span>
              <span className="text-xs text-slate-300 font-mono">
                Route ID: {route.id}
              </span>
            </div>
            <h3 className="text-xl font-black mt-2 tracking-tight flex items-center gap-2">
              <Edit3 className="w-5 h-5 text-blue-400" /> Edit Route Details & Timetable
            </h3>
            <p className="text-xs text-blue-200 mt-0.5 font-medium">
              Update fleet configuration, luxury amenities, pick-up points & journey schedule.
            </p>
          </div>

          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors relative z-10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-850 px-6 pt-3 gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('details')}
            className={`px-4 py-2.5 rounded-t-xl font-bold text-xs flex items-center gap-2 transition-all border-b-2 cursor-pointer ${
              activeTab === 'details'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 border-blue-600 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border-transparent'
            }`}
          >
            <Info className="w-4 h-4" />
            <span>Route Details & Amenities</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('timetable')}
            className={`px-4 py-2.5 rounded-t-xl font-bold text-xs flex items-center gap-2 transition-all border-b-2 cursor-pointer ${
              activeTab === 'timetable'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 border-indigo-600 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border-transparent'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>Timetable & Stops ({boardingPoints.length + dropPoints.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('preview')}
            className={`px-4 py-2.5 rounded-t-xl font-bold text-xs flex items-center gap-2 transition-all border-b-2 cursor-pointer ${
              activeTab === 'preview'
                ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 border-emerald-600 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border-transparent'
            }`}
          >
            <Eye className="w-4 h-4" />
            <span>Passenger Live Preview</span>
          </button>
        </div>

        {/* Alerts / Error & Success */}
        {errorMessage && (
          <div className="mx-6 mt-4 p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2 animate-shake">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}
        {successMessage && (
          <div className="mx-6 mt-4 p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
            <CheckCircle className="w-4 h-4 flex-shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Content Body */}
        <div className="p-6 overflow-y-auto flex-1 min-h-0 space-y-6">

          {/* ══════════════════════════════════════════════════════════
              TAB 1: DETAILS & AMENITIES
          ══════════════════════════════════════════════════════════ */}
          {activeTab === 'details' && (
            <div className="space-y-6">
              
              {/* Primary Bus Specs Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                
                {/* Operator Name */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Operator Fleet Name</label>
                  <input
                    type="text"
                    value={operatorName}
                    onChange={(e) => setOperatorName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                    placeholder="Dewmina Super Line"
                  />
                </div>

                {/* Bus Number */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span>Bus Reg. Number</span>
                    <span className="text-[10px] text-slate-400">Max 4 digits (SL Plate)</span>
                  </label>
                  <input
                    type="text"
                    value={busNumber}
                    onChange={(e) => setBusNumber(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-mono font-bold focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                    placeholder="ND-7788"
                  />
                </div>

                {/* Operator Rating */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Operator Rating (1.0 - 5.0)</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.1"
                      min="1.0"
                      max="5.0"
                      value={operatorRating}
                      onChange={(e) => setOperatorRating(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-bold font-mono focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                    />
                    <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800 text-xs font-bold flex items-center gap-1 flex-shrink-0">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> {operatorRating.toFixed(1)}
                    </div>
                  </div>
                </div>

                {/* Starting Price */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Base Ticket Fare (LKR)</label>
                  <input
                    type="number"
                    step="any"
                    min="500"
                    max="50000"
                    value={priceStarting}
                    onChange={(e) => setPriceStarting(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono font-bold text-blue-700 dark:text-blue-400 focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                    placeholder="2670"
                  />
                </div>

                {/* Origin */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Origin City</label>
                  <input
                    type="text"
                    value={origin}
                    onChange={(e) => setOrigin(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                    placeholder="Monaragala"
                  />
                </div>

                {/* Destination */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Destination City</label>
                  <input
                    type="text"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                    placeholder="Colombo"
                  />
                </div>

                {/* Journey Duration */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Estimated Duration</label>
                  <input
                    type="text"
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                    placeholder="6h 00m"
                  />
                </div>

                {/* Bus Capacity */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Bus Capacity (Seats)</label>
                  <input
                    type="number"
                    min="10"
                    max="100"
                    step="1"
                    value={capacity}
                    onChange={(e) => setCapacity(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono font-bold text-slate-800 dark:text-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                    placeholder="49"
                  />
                </div>

                {/* Bus Class */}
                <div className="space-y-2 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Bus Class & Service Profile</label>
                    <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">Auto-syncs price, layout & amenities</span>
                  </div>
                  <select
                    value={busType}
                    onChange={(e) => handleBusTypeChange(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs cursor-pointer"
                  >
                    {BUS_CLASSES.map((bc) => (
                      <option key={bc.id} value={bc.id} className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white">
                        {bc.label}
                      </option>
                    ))}
                  </select>

                  {/* Auto-update Notice Banner */}
                  {classUpdateNotice && (
                    <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-300 text-xs font-semibold flex items-center gap-2 animate-fade-in">
                      <Zap className="w-4 h-4 text-blue-600 dark:text-blue-400 flex-shrink-0 animate-pulse" />
                      <span>{classUpdateNotice}</span>
                    </div>
                  )}

                  {/* Selected Bus Class Profile Card */}
                  {BUS_CLASS_PRESETS[busType] && (
                    <div className="p-3.5 rounded-2xl bg-gradient-to-r from-slate-50 to-blue-50/50 dark:from-slate-850 dark:to-slate-800 border border-slate-200 dark:border-slate-700 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-base">{BUS_CLASS_PRESETS[busType].icon}</span>
                          <span className="text-xs font-bold text-slate-800 dark:text-white">{BUS_CLASS_PRESETS[busType].shortName}</span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${BUS_CLASS_PRESETS[busType].badgeColor}`}>
                            {BUS_CLASS_PRESETS[busType].badge}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => applyClassDefaults(busType)}
                          className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-400 text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 text-[11px] font-bold flex items-center gap-1 shadow-xs transition-all cursor-pointer"
                          title="Reset price, duration, and amenities to this class's defaults"
                        >
                          <RefreshCw className="w-3 h-3" /> Re-apply Defaults
                        </button>
                      </div>

                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                        {BUS_CLASS_PRESETS[busType].description}
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                        <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700">
                          <span className="text-[10px] text-slate-400 font-medium block">Capacity</span>
                          <span className="text-xs font-bold text-slate-800 dark:text-white font-mono">{capacity || BUS_CLASS_PRESETS[busType]?.seatsCount || 49} Seats</span>
                        </div>
                        <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700">
                          <span className="text-[10px] text-slate-400 font-medium block">Default Fare</span>
                          <span className="text-xs font-bold text-blue-600 dark:text-blue-400 font-mono">LKR {BUS_CLASS_PRESETS[busType].defaultPrice}</span>
                        </div>
                        <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700">
                          <span className="text-[10px] text-slate-400 font-medium block">Duration</span>
                          <span className="text-xs font-bold text-slate-800 dark:text-white font-mono">{BUS_CLASS_PRESETS[busType].defaultDuration}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

              </div>

              {/* Luxury Amenities Management */}
              <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                    <Zap className="w-4 h-4 text-amber-500" /> Premium Onboard Amenities ({amenities.length})
                  </h4>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Click to toggle amenities for passengers</span>
                </div>

                {/* Preset Chips */}
                <div className="flex flex-wrap gap-2">
                  {PRESET_AMENITIES.map((item) => {
                    const isSelected = amenities.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleAmenity(item)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-blue-600 text-white shadow-sm ring-2 ring-blue-300 dark:ring-blue-900'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        <CheckCircle className={`w-3.5 h-3.5 ${isSelected ? 'text-white' : 'text-slate-300 dark:text-slate-600'}`} />
                        <span>{item}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Add Custom Amenity Tag */}
                <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                  <input
                    type="text"
                    value={customAmenityInput}
                    onChange={(e) => setCustomAmenityInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomAmenity();
                      }
                    }}
                    placeholder="Add custom amenity (e.g. Refreshment Box, USB-C 65W)..."
                    className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomAmenity}
                    className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 dark:hover:bg-slate-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Tag
                  </button>
                </div>
              </div>

            </div>
          )}

          {/* ══════════════════════════════════════════════════════════
              TAB 2: TIMETABLE & STOPS (BOARDING & DROPPING)
          ══════════════════════════════════════════════════════════ */}
          {activeTab === 'timetable' && (
            <div className="space-y-6">
              
              {/* Departure & Arrival Time Overview */}
              <div className="p-4 rounded-2xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-indigo-950 dark:text-indigo-300 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" /> Main Departure Time
                  </label>
                  <input
                    type="text"
                    value={departureTime}
                    onChange={(e) => setDepartureTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 text-xs font-mono font-bold bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                    placeholder="06:30 AM"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-indigo-950 dark:text-indigo-300 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" /> Estimated Arrival Time
                  </label>
                  <input
                    type="text"
                    value={arrivalTime}
                    onChange={(e) => setArrivalTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 text-xs font-mono font-bold bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                    placeholder="12:30 PM"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-indigo-950 dark:text-indigo-300 flex items-center gap-1">
                    <Navigation className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" /> Trip Duration
                  </label>
                  <input
                    type="text"
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 text-xs font-bold bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                    placeholder="6h 00m"
                  />
                </div>
              </div>

              {/* 1. Boarding Stops List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Boarding Stops / Pick-up Points ({boardingPoints.length})
                  </h4>
                  <button
                    type="button"
                    onClick={handleAddBoardingPoint}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm transition-all cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Boarding Stop
                  </button>
                </div>

                <div className="space-y-3">
                  {boardingPoints.map((bp, idx) => (
                    <div key={bp.id || idx} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 hover:border-emerald-300 dark:hover:border-emerald-500/50 transition-colors space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 text-[11px] font-bold flex items-center justify-center">
                            {idx + 1}
                          </span>
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Pickup Location #{idx + 1}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveBoardingPoint(idx)}
                          className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-700 dark:hover:text-rose-400 transition-colors cursor-pointer"
                          title="Remove stop"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-5 space-y-1">
                          <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Stop Name</label>
                          <input
                            type="text"
                            value={bp.name}
                            onChange={(e) => handleUpdateBoardingPoint(idx, 'name', e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                            placeholder="Monaragala Main Station"
                          />
                        </div>

                        <div className="sm:col-span-3 space-y-1">
                          <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Pickup Time</label>
                          <input
                            type="text"
                            value={bp.time}
                            onChange={(e) => handleUpdateBoardingPoint(idx, 'time', e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-mono font-bold focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                            placeholder="06:30 AM"
                          />
                        </div>

                        <div className="sm:col-span-4 space-y-1">
                          <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Landmark / Station Gate</label>
                          <input
                            type="text"
                            value={bp.landmark}
                            onChange={(e) => handleUpdateBoardingPoint(idx, 'landmark', e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                            placeholder="Platform 1 Gate"
                          />
                        </div>

                        <div className="sm:col-span-6 space-y-1">
                          <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Latitude (GPS)</label>
                          <input
                            type="number"
                            step="0.0001"
                            value={bp.lat || 0}
                            onChange={(e) => handleUpdateBoardingPoint(idx, 'lat', Number(e.target.value))}
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-mono focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                            placeholder="6.8722"
                          />
                        </div>

                        <div className="sm:col-span-6 space-y-1">
                          <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Longitude (GPS)</label>
                          <input
                            type="number"
                            step="0.0001"
                            value={bp.lng || 0}
                            onChange={(e) => handleUpdateBoardingPoint(idx, 'lng', Number(e.target.value))}
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-mono focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                            placeholder="81.3507"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 2. Dropping Stops List */}
              <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-700">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> Dropping Stops / Drop-off Points ({dropPoints.length})
                  </h4>
                  <button
                    type="button"
                    onClick={handleAddDropPoint}
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm transition-all cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Dropping Stop
                  </button>
                </div>

                <div className="space-y-3">
                  {dropPoints.map((dp, idx) => (
                    <div key={dp.id || idx} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-500/50 transition-colors space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-indigo-100 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-400 text-[11px] font-bold flex items-center justify-center">
                            {idx + 1}
                          </span>
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Drop-off Location #{idx + 1}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveDropPoint(idx)}
                          className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-700 dark:hover:text-rose-400 transition-colors cursor-pointer"
                          title="Remove stop"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-5 space-y-1">
                          <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Stop Name</label>
                          <input
                            type="text"
                            value={dp.name}
                            onChange={(e) => handleUpdateDropPoint(idx, 'name', e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                            placeholder="Colombo Fort Terminal"
                          />
                        </div>

                        <div className="sm:col-span-3 space-y-1">
                          <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Drop-off Time</label>
                          <input
                            type="text"
                            value={dp.time}
                            onChange={(e) => handleUpdateDropPoint(idx, 'time', e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-mono font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                            placeholder="12:30 PM"
                          />
                        </div>

                        <div className="sm:col-span-4 space-y-1">
                          <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Landmark / Drop Bay</label>
                          <input
                            type="text"
                            value={dp.landmark}
                            onChange={(e) => handleUpdateDropPoint(idx, 'landmark', e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                            placeholder="Main Passenger Gate"
                          />
                        </div>

                        <div className="sm:col-span-6 space-y-1">
                          <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Latitude (GPS)</label>
                          <input
                            type="number"
                            step="0.0001"
                            value={dp.lat || 0}
                            onChange={(e) => handleUpdateDropPoint(idx, 'lat', Number(e.target.value))}
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                            placeholder="6.9344"
                          />
                        </div>

                        <div className="sm:col-span-6 space-y-1">
                          <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Longitude (GPS)</label>
                          <input
                            type="number"
                            step="0.0001"
                            value={dp.lng || 0}
                            onChange={(e) => handleUpdateDropPoint(idx, 'lng', Number(e.target.value))}
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                            placeholder="79.8510"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

            </div>
          )}

          {/* ══════════════════════════════════════════════════════════
              TAB 3: LIVE PASSENGER PREVIEW
          ══════════════════════════════════════════════════════════ */}
          {activeTab === 'preview' && (
            <div className="space-y-6">
              
              {/* Header preview */}
              <div className="p-5 rounded-2xl bg-gradient-to-r from-slate-900 to-indigo-950 text-white">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-bold">
                      Passenger View
                    </span>
                    <h3 className="text-xl font-black mt-2">{origin} → {destination}</h3>
                    <p className="text-xs text-blue-200 mt-0.5">{operatorName} • {busNumber} • {busType}</p>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-slate-400">Starting From</span>
                    <p className="text-xl font-black text-amber-400 font-mono">LKR {Number(priceStarting).toLocaleString()}</p>
                  </div>
                </div>
              </div>

              {/* Amenities Grid Preview */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 space-y-3">
                <h5 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                  <Zap className="w-4 h-4 text-amber-500" /> Active Amenities
                </h5>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {amenities.map((item, idx) => (
                    <div key={idx} className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-2 shadow-xs">
                      <CheckCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                      <span className="truncate">{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Timetable Stops Preview */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/40 space-y-3">
                  <h5 className="text-xs font-bold text-emerald-900 dark:text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Pick-up Stops ({boardingPoints.length})
                  </h5>
                  <div className="space-y-2">
                    {boardingPoints.map((bp, idx) => (
                      <div key={idx} className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 text-xs flex items-center justify-between">
                        <div>
                          <p className="font-bold text-slate-800 dark:text-slate-100">{bp.name}</p>
                          <p className="text-[10px] text-slate-400">{bp.landmark}</p>
                        </div>
                        <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded">
                          {bp.time}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/40 space-y-3">
                  <h5 className="text-xs font-bold text-indigo-950 dark:text-indigo-300 uppercase tracking-wider flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> Drop-off Stops ({dropPoints.length})
                  </h5>
                  <div className="space-y-2">
                    {dropPoints.map((dp, idx) => (
                      <div key={idx} className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-900/60 text-xs flex items-center justify-between">
                        <div>
                          <p className="font-bold text-slate-800 dark:text-slate-100">{dp.name}</p>
                          <p className="text-[10px] text-slate-400">{dp.landmark}</p>
                        </div>
                        <span className="font-mono font-bold text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/50 px-2 py-0.5 rounded">
                          {dp.time}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

            </div>
          )}

        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-850 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {boardingPoints.length} Boarding Stops • {dropPoints.length} Drop Stops • {amenities.length} Amenities
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md transition-all hover:scale-105 flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {isSaving ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" /> Saving Changes...
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" /> Save Route & Timetable
                </>
              )}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
