const EARTH_RADIUS_KM = 6371;
const AVERAGE_CITY_SPEED_KMH = 25;
const MAX_LOCATION_AGE_MS = 2 * 60 * 1000;

function validCoordinate(value, minimum, maximum) {
  return Number.isFinite(value) && value >= minimum && value <= maximum;
}

export function calculateDistanceKm(latitude, longitude, destinationLatitude, destinationLongitude) {
  const coordinatesAreValid =
    validCoordinate(latitude, -90, 90) &&
    validCoordinate(longitude, -180, 180) &&
    validCoordinate(destinationLatitude, -90, 90) &&
    validCoordinate(destinationLongitude, -180, 180);
  if (!coordinatesAreValid) return null;

  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDelta = toRadians(destinationLatitude - latitude);
  const longitudeDelta = toRadians(destinationLongitude - longitude);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(latitude)) *
      Math.cos(toRadians(destinationLatitude)) *
      Math.sin(longitudeDelta / 2) ** 2;
  return Math.round(2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a)) * 10) / 10;
}

export function calculateArrivalMinutes(distanceKm) {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return null;
  return Math.max(1, Math.ceil((distanceKm / AVERAGE_CITY_SPEED_KMH) * 60));
}

export function calculateApprovalWaitMinutes(approvals, now = new Date()) {
  const totalMs = approvals.reduce((total, approval) => {
    const start = new Date(approval.requestedAt).getTime();
    const end = approval.decidedAt ? new Date(approval.decidedAt).getTime() : now.getTime();
    return total + Math.max(0, end - start);
  }, 0);
  return Math.ceil(totalMs / 60000);
}

export function calculateDeliveryEta({
  latitude,
  longitude,
  destinationLatitude,
  destinationLongitude,
  locationUpdatedAt,
  approvals = [],
  now = new Date()
}) {
  const approvalWaitMinutes = calculateApprovalWaitMinutes(approvals, now);
  const lastLocationAt = locationUpdatedAt ? new Date(locationUpdatedAt).getTime() : 0;
  const locationIsFresh = lastLocationAt > 0 && now.getTime() - lastLocationAt <= MAX_LOCATION_AGE_MS;
  const distanceKm = calculateDistanceKm(latitude, longitude, destinationLatitude, destinationLongitude);
  if (!locationIsFresh || distanceKm === null) {
    return { distanceKm: null, arrivalAt: null, remainingMinutes: null, approvalWaitMinutes };
  }

  const remainingMinutes = calculateArrivalMinutes(distanceKm);

  return {
    distanceKm,
    arrivalAt: new Date(now.getTime() + remainingMinutes * 60000),
    remainingMinutes,
    approvalWaitMinutes
  };
}
