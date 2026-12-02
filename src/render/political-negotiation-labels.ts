import { tr } from "../app/i18n";
import type { NationId } from "../worldgen/nation";
import type { RegionalNegotiation } from "../sim/regional-negotiations";

export function regionalNegotiationLabel(talks: RegionalNegotiation): string {
  const word = (kind: RegionalNegotiation["requested"] | undefined) => (kind === "autonomous" ? tr("ntLocalControl") : tr("ntProtection"));
  const demand = word(talks.requested);
  const offer = word(talks.offer);
  switch (talks.status) {
    case "demand": return tr("ntDemand", demand);
    case "deferred": return tr("ntDeferred", demand);
    case "offer": return tr("ntOffer", demand, offer);
    case "agreed": return tr("ntAgreed", offer);
    case "rejected": return tr("ntRejected", demand);
    case "withdrawn": return tr("ntWithdrawn", demand);
    case "violated": return tr("ntViolated", offer);
  }
}

/** Observation line for accepted foreign diplomatic support of a demand. */
export function foreignBackingLabel(talks: RegionalNegotiation, nameOf: (id: NationId) => string): string | undefined {
  const backing = talks.foreign;
  if (!backing) return undefined;
  const strength = Math.round(backing.strength * 100);
  return tr("ttForeignSupport", nameOf(backing.sponsorId), strength) + (backing.backlash >= 0.6 ? tr("ttContested") : "");
}
