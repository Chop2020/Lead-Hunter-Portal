export function sendToAppraisal(vehicle: {
  vin?:              string | null;
  year?:             number | string | null;
  make?:             string | null;
  model?:            string | null;
  trim?:             string | null;
  mileage?:          number | null;
  askingPrice?:      number | null;
  title?:            string | null;
  listingUrl?:       string | null;
  mileageEstimated?: boolean | number | null;
}) {
  try {
    sessionStorage.removeItem("appraisal_state");
    sessionStorage.removeItem("lead_listing_photos");
  } catch {}

  const params = new URLSearchParams();

  if (vehicle.vin)          params.set("vin",          vehicle.vin);
  if (vehicle.year)         params.set("year",         String(vehicle.year));
  if (vehicle.make)         params.set("make",         vehicle.make);
  if (vehicle.model)        params.set("model",        vehicle.model);
  if (vehicle.trim)         params.set("trim",         vehicle.trim);
  if (vehicle.mileage)      params.set("mileage",      String(vehicle.mileage));
  if (vehicle.askingPrice)  params.set("askingPrice",  String(vehicle.askingPrice));
  if (vehicle.title)        params.set("title",        vehicle.title);
  if (vehicle.listingUrl)   params.set("listingUrl",   vehicle.listingUrl);
  if (vehicle.mileageEstimated) params.set("mileageEstimated", "1");

  params.set("autoTrigger", "1");

  window.location.href = `/appraisal?${params.toString()}`;
}
